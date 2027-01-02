import { bookingDogNames, bookingDogs, confirmationHandoff, confirmationWindow, describeLocalTime, handoffWindow, omahaTimeZone } from "./booking-details";
import { bookingDateText, bookingDateWithYear, omahaToday, recurringWeekdayNames } from "./availability";
import { availabilityCopy, bookingAvailability, type BookingAvailability } from "./booking-availability";
import { bookingCalendarFile, bookingCalendarUrl } from "./booking-calendar-file";
import { bookingEmail, type EmailBlock } from "./booking-email-template";
import { replyUrl } from "./offer-replies";
import { visitDecisionBlocks, type VisitReview } from "./visit-decisions";
import { paymentBlock } from "./booking-payment";
import { guestConfirmationHtml } from "./guest-confirmation-html";
import { bookingChannelLabel, bookingReference } from "./booking-channels";
import { siteAvailability } from "./site-content";
import {
  type BookingRequest, canNotifyOwnerOfRequest, canSendGuestConfirmation, claimGuestConfirmation,
  claimRequestEmail, markGuestConfirmed, markOwnerNotified, readBookingRequests,
} from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { contactEmail, siteUrl } from "./site";

export async function retryPendingRequestEmails() {
  if (!process.env.RESEND_API_KEY || !process.env.DOG_DEN_BOOKING_FROM) return;
  const { data: { requests } } = await readBookingRequests();
  const unsent = requests.filter(request => canNotifyOwnerOfRequest(request))
    .sort((a, b) => (a.requestEmail?.lastAttempt ?? 0) - (b.requestEmail?.lastAttempt ?? 0) || a.createdAt - b.createdAt)
    .slice(0, 3);
  await Promise.allSettled(unsent.map(candidate => notifyOwnerOfRequest(candidate)));
}

export async function notifyOwnerOfRequest(candidate: BookingRequest, snapshot?: BookingAvailability) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  if (!key || !from || !canNotifyOwnerOfRequest(candidate)) return;
  if (!candidate.requestEmail && snapshot === undefined) {
    const today = omahaToday();
    const current = await siteAvailability(today, true, candidate).catch(() => null);
    snapshot = current?.canRequest ? bookingAvailability(candidate, today, current.slots, Date.now()) : null;
  }
  const request = await claimRequestEmail(candidate.id, snapshot);
  if (!request?.details) return;

  const { details } = request;
  const reference = bookingReference(request.id);
  const channel = bookingChannelLabel[request.channel ?? "website"];
  const text = [
    "A booking request is ready for your review.",
    ...(request.channel ? ["Reference: " + reference + " · Requested by " + channel] : []),
    "",
    "Service: " + serviceLabel[request.service],
    ...(request.includeDateYear ? ["Dates: " + bookingDateSummary(request)] : []),
    ...(request.ongoing ? ["Availability checked for the first eight weeks. Review the ongoing schedule before approval."] :
      request.visits ? ["Weekly daycare dates: " + request.visits.map(bookingDateFormat(request)).join("; "),
      "The same handoff times apply to each listed date."] : []),
    ...bookingDogs(details).flatMap(dog => [
      "Dog: " + dog.dogName,
      ...(dog.age ? ["Age: " + dog.age] : []),
      ...(dog.breed ? ["Breed: " + dog.breed] : []),
      "Weight: " + dog.weight + " lb",
      "Crate-trained: " + (dog.crateTrained ? "Yes" : "No"),
    ]),
    "Drop-off: " + describeLocalTime(details.dropoff) + " Omaha time",
    "Pickup: " + describeLocalTime(details.pickup) + " Omaha time",
    "Reply email: " + request.email,
    "",
    "https://omahadogden.com/admin?section=bookings",
  ].join("\n");


  const availability = request.requestEmail?.availability;
  const calendar = availability === undefined ? null : availabilityCopy(availability, request.dogs, request.includeDateYear);
  const updated = calendar ? bookingEmail({
    title: "Booking Request for " + bookingDogNames(details),
    preview: serviceLabel[request.service] + " · " + bookingDateSummary(request),
    blocks: [
      { heading: request.channel ? "Request " + reference : "Requested Handoffs",
        lines: request.channel ? ["Requested by " + channel, ...handoffLines(request, details)] : handoffLines(request, details) },
      { heading: "Availability for " + request.dogs + (request.dogs === 1 ? " Dog" : " Dogs"),
        lines: [calendar.caption, ...calendar.rows.map(row => row.dates + " · " + row.spots + " · " + row.fit)] },
      { heading: "Dog Details", lines: bookingDogs(details).map(dog => dog.dogName + " · " + dog.weight + " lb · " +
        (dog.crateTrained ? "Crate-trained" : "Crate training: No") +
        (dog.age ? " · Age: " + dog.age : "") + (dog.breed ? " · Breed: " + dog.breed : "")) },
    ],
    action: { label: "Review Request and Live Availability", url: siteUrl + "/admin?section=bookings&request=" + request.id },
    note: "Reply to this email to reach the customer at " + request.email + ".",
  }) : { text };
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "omaha-booking-request/" + request.id,
    },
    body: JSON.stringify({
      from, to: [process.env.DOG_DEN_BOOKING_TO || contactEmail],
      reply_to: request.email, subject: calendar ? "New Booking Request · " + bookingDateSummary(request) :
        "New Omaha Dog Den booking request", ...updated,
    }),
    signal: AbortSignal.timeout(4500),
    redirect: "error",
  });
  if (response.ok) await markOwnerNotified(request.id);
}

function bookingDateFormat(request: BookingRequest) {
  return request.includeDateYear ? bookingDateWithYear : bookingDateText;
}

function bookingDateSummary(request: BookingRequest) {
  const dateText = bookingDateFormat(request);
  if (request.ongoing) return recurringWeekdayNames(request.ongoing) + " weekly · Starts " + dateText(request.first) + " · Never Ends";
  if (request.visits) return request.visits.length + " weekly visits · " +
    dateText(request.first) + " – " + dateText(request.last);
  return dateText(request.first) + (request.first === request.last ? "" : " – " + dateText(request.last));
}

function handoffLines(request: BookingRequest, details: NonNullable<BookingRequest["details"]>) {
  if (request.confirmationEmail?.photoLayout) {
    const lines = (label: string, time: string) => {
      const { date, scheduled, window } = confirmationHandoff(time);
      const day = !request.visits && request.first !== request.last ? bookingDateWithYear(date) + " · " : "";
      const appointment = label + (request.visits ? " each visit" : "") + " · " + day + scheduled;
      return request.confirmationEmail?.photoLayout === true
        ? [appointment, label + " window: " + window] : [appointment];
    };
    return [
      request.ongoing ? bookingDateSummary(request) : request.visits ? "Visits · " + request.visits.map(bookingDateWithYear).join(" · ") :
        "Dates: " + bookingDateSummary({ ...request, includeDateYear: true }),
      ...lines("Drop-off", details.dropoff), ...lines("Pickup", details.pickup),
    ];
  }
  if (request.visits) {
    const times = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", minute: "2-digit" });
    const window = (value: string) => {
      const { start, end } = handoffWindow(value);
      return times.formatRange(new Date(start), new Date(end));
    };
    return [
      request.ongoing ? bookingDateSummary(request) : "Visits · " + request.visits.map(bookingDateFormat(request)).join(" · "),
      "Drop-off each visit · " + window(details.dropoff),
      "Pickup each visit · " + window(details.pickup),
      "All times are Omaha time.",
    ];
  }
  return [
    ...(request.includeDateYear && !request.visits ? ["Dates: " + bookingDateSummary(request)] : []),
    "Drop-off window: " + confirmationWindow(details.dropoff),
    "Pickup window: " + confirmationWindow(details.pickup),
    "All times are Omaha time.",
  ];
}

function decisionSections(review: VisitReview, details: NonNullable<BookingRequest["details"]>): EmailBlock[] {
  const blocks: EmailBlock[] = visitDecisionBlocks(review);
  const index = blocks.findIndex(block => block.heading === "Suggested Dates");
  if (index < 0 || !review.proposals) return blocks;
  const suggestions = Object.entries(review.offers).map(([original, date], i): EmailBlock => {
    const proposal = review.proposals?.[original];
    const lines = [bookingDateWithYear(original) + " → " + bookingDateWithYear(date),
      "Drop-off " + confirmationHandoff(details.dropoff).scheduled + " · Pickup " + confirmationHandoff(details.pickup).scheduled];
    const accept = proposal && replyUrl(proposal, "accept");
    const decline = proposal && replyUrl(proposal, "decline");
    const heading = i === 0 ? "Suggested Dates" : "Another Suggested Date";
    if (proposal?.reply) return { heading, lines: [...lines, proposal.reply === "accepted" ?
      "You accepted this date. We’ll confirm it separately." : "You declined this date."] };
    if (!accept || !decline) return { heading, lines: [...lines, "Reply by email to let us know if this works."] };
    return { heading, lines, replies: { accept, decline, date: bookingDateWithYear(date) } };
  });
  blocks.splice(index, 1, ...suggestions, { lines: [
    "Review your choice and send your reply on the next page. Only a booking confirmation reserves a spot.",
  ] });
  return blocks;
}

export async function notifyGuestOfApproval(id: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  if (!key || !from) return;
  const request = await claimGuestConfirmation(id);
  const details = request?.confirmationEmail?.details;
  if (!request || !details) return;
  const version = request.confirmationEmail?.version ?? 0;

  const approvedText = [
    "Your booking for " + bookingDogNames(details) + " is confirmed.",
    "",
    serviceLabel[request.service],
    ...(request.ongoing ? [bookingDateSummary(request), "The same handoff windows apply to each visit."] :
      request.visits ? ["Weekly daycare dates: " + request.visits.map(bookingDateFormat(request)).join("; "),
      "The same handoff windows apply to each listed date."] : []),
    "Drop-off window: " + confirmationWindow(details.dropoff),
    "Pickup window: " + confirmationWindow(details.pickup),
    "All times are Omaha time.",
    "",
    request.ongoing ? "Alex and Sarah will follow up by email with your rate and payment arrangements." :
      "Alex and Sarah will follow up by email with the final total and payment arrangements.",
    "Reply to this email if you need to change your plans.",
    "Alex and Sarah · Omaha Dog Den",
  ].join("\n");
  const email = request.confirmationEmail;
  const cancelled = email?.change === "cancelled";
  const declined = email?.change === "declined";
  const hasCalendar = email?.branded && !cancelled && !declined;
  const payment = request.status === "approved" && !declined && !cancelled
    ? paymentBlock(email?.totalCents, Boolean(request.ongoing), email?.change === "updated") : undefined;
  const calendarUrl = hasCalendar ? bookingCalendarUrl(request.id) : null;
  const calendarAction: EmailBlock["action"] = calendarUrl ? {
    label: request.ongoing ? "Add Weekly Schedule to Calendar" : request.visits ? "Add All Visits to Calendar" : "Add to Calendar",
    url: calendarUrl,
    icon: "google-calendar",
  } : undefined;
  const calendar = hasCalendar ? bookingCalendarFile({ ...request, details }) : null;
  const decision = (!email?.change || declined) ? request.review : undefined;
  const subject = decision ? decision.approved.length ? "Daycare Visits Confirmed" :
    Object.keys(decision.offers).length ? "Suggested Daycare Dates" : "Daycare Request Update" :
    declined ? "Booking Request Declined" : cancelled ? "Booking Cancelled" :
    email?.change === "updated" ? "Booking Updated" : "Booking Confirmed";
  const formatted = decision ? bookingEmail({
    title: subject + " for " + bookingDogNames(details),
    preview: "Omaha Dog Den · " + bookingReference(request.id),
    blocks: [
      { heading: "Request " + bookingReference(request.id), lines: [] },
      ...decisionSections(decision, details),
      ...(decision.approved.length ? [{ heading: "Drop-off and Pickup",
        lines: handoffLines(request, details).slice(1), action: calendarAction }] : []),
      ...(email?.note ? [{ heading: "A Note From Alex and Sarah", lines: [email.note] }] : []),
      ...(payment ? [payment] : []),
    ],
    note: "Reply to this email with any questions or changes.",
  }) : email?.branded ? bookingEmail({
    title: subject + " for " + bookingDogNames(details),
    preview: serviceLabel[request.service] + " · " + bookingDateSummary(request),
    blocks: [
      ...(request.channel || declined ? [{ heading: "Request " + bookingReference(request.id), lines: declined ?
        ["We couldn’t accept this request for " + bookingDateSummary(request) + "."] : [] }] : []),
      ...(declined ? [] : cancelled ? [{ heading: "Calendar Update", lines: ["If you added the handoffs to your calendar, remove those events."] }] :
        [{ heading: email.photoLayout === "exact-times" || email.photoLayout === "milo" ? "Drop-off and Pickup" : "Your Handoff Windows",
          lines: handoffLines(request, details), action: calendarAction }]),
      ...(email.note ? [{ heading: "A Note From Alex and Sarah", lines: [email.note] }] : []),
      ...(payment ? [payment] : []),
    ],
    action: declined ? { label: "Check Other Dates", url: siteUrl + "/#availability" } : undefined,
    note: cancelled || declined ? "Reply if you’d like to arrange different dates." : email.change === "updated" ?
      "If you already saved the previous handoff times, replace them with the updated times here." :
      payment ? "Reply to this email if you have questions or need to change your plans." :
      request.ongoing ? "We’ll follow up by email with your rate and payment arrangements. Reply if you need to change your plans." :
        "We’ll follow up by email with your final total and payment arrangements. Reply if you need to change your plans.",
  }) : { text: approvedText };
  if (!decision && hasCalendar && email?.photoLayout && "html" in formatted) {
    formatted.html = guestConfirmationHtml({
      request, details, calendarAction, payment, dates: bookingDateSummary({ ...request, includeDateYear: true }),
    });
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "omaha-guest-confirmation/" + request.id + (version ? "/" + version : ""),
    },
    body: JSON.stringify({ from, to: [request.email], reply_to: contactEmail,
      subject: decision ? subject + " · " + bookingReference(request.id) : email?.branded ? subject + " · " + bookingDateSummary(request) : "Your Omaha Dog Den booking is confirmed",
      ...formatted, ...(calendar && { attachments: [{ filename: "Omaha-Dog-Den-Booking.ics",
        content_type: "text/calendar", content: Buffer.from(calendar).toString("base64") }] }) }),
    signal: AbortSignal.timeout(4500),
    redirect: "error",
  });
  if (response.ok) await markGuestConfirmed(id, version);
}

export async function retryGuestConfirmations() {
  if (!process.env.RESEND_API_KEY || !process.env.DOG_DEN_BOOKING_FROM) return;
  const { data: { requests } } = await readBookingRequests();
  const pending = requests.filter(request => canSendGuestConfirmation(request))
    .sort((a, b) => (a.confirmationEmail?.nextAttempt ?? 0) - (b.confirmationEmail?.nextAttempt ?? 0))
    .slice(0, 3);
  await Promise.allSettled(pending.map(request => notifyGuestOfApproval(request.id)));
}
