import { bookingDogNames, bookingDogs, describeLocalTime, handoffWindow, omahaTimeZone } from "./booking-details";
import { bookingDateText } from "./availability";
import {
  type BookingRequest, canNotifyOwnerOfRequest, canSendGuestConfirmation, claimGuestConfirmation,
  claimRequestEmail, markGuestConfirmed, markOwnerNotified, readBookingRequests,
} from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { contactEmail } from "./site";

export async function retryPendingRequestEmails() {
  if (!process.env.RESEND_API_KEY || !process.env.DOG_DEN_BOOKING_FROM) return;
  const { data: { requests } } = await readBookingRequests();
  const unsent = requests.filter(request => canNotifyOwnerOfRequest(request))
    .sort((a, b) => (a.requestEmail?.lastAttempt ?? 0) - (b.requestEmail?.lastAttempt ?? 0) || a.createdAt - b.createdAt)
    .slice(0, 3);
  await Promise.allSettled(unsent.map(notifyOwnerOfRequest));
}

export async function notifyOwnerOfRequest(candidate: BookingRequest) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  if (!key || !from || !canNotifyOwnerOfRequest(candidate)) return;
  const request = await claimRequestEmail(candidate.id);
  if (!request?.details) return;

  const { details } = request;
  const text = [
    "A booking request is ready for your review.",
    "",
    "Service: " + serviceLabel[request.service],
    ...(request.visits ? ["Weekly daycare dates: " + request.visits.map(bookingDateText).join("; "),
      "The same handoff times apply to each listed date."] : []),
    ...bookingDogs(details).flatMap(dog => [
      "Dog: " + dog.dogName,
      "Weight: " + dog.weight + " lb",
      "Crate-trained: " + (dog.crateTrained ? "Yes" : "No"),
    ]),
    "Drop-off: " + describeLocalTime(details.dropoff) + " Omaha time",
    "Pickup: " + describeLocalTime(details.pickup) + " Omaha time",
    "Reply email: " + request.email,
    "",
    "https://omahadogden.com/admin?section=bookings",
  ].join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "omaha-booking-request/" + request.id,
    },
    body: JSON.stringify({
      from, to: [process.env.DOG_DEN_BOOKING_TO || contactEmail],
      reply_to: request.email, subject: "New Omaha Dog Den booking request", text,
    }),
    signal: AbortSignal.timeout(4500),
    redirect: "error",
  });
  if (response.ok) await markOwnerNotified(request.id);
}

const confirmationWindowFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function confirmationWindow(time: string) {
  const window = handoffWindow(time);
  return confirmationWindowFormat.formatRange(new Date(window.start), new Date(window.end));
}

export async function notifyGuestOfApproval(id: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  if (!key || !from) return;
  const request = await claimGuestConfirmation(id);
  const details = request?.confirmationEmail?.details;
  if (!request || !details) return;
  const version = request.confirmationEmail?.version ?? 0;

  const text = [
    "Your booking for " + bookingDogNames(details) + " is confirmed.",
    "",
    serviceLabel[request.service],
    ...(request.visits ? ["Weekly daycare dates: " + request.visits.map(bookingDateText).join("; "),
      "The same handoff windows apply to each listed date."] : []),
    "Drop-off window: " + confirmationWindow(details.dropoff),
    "Pickup window: " + confirmationWindow(details.pickup),
    "All times are Omaha time.",
    "",
    "Alex and Sarah will follow up by email with the final total and payment arrangements.",
    "Reply to this email if you need to change your plans.",
    "Alex and Sarah · Omaha Dog Den",
  ].join("\n");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "omaha-guest-confirmation/" + request.id + (version ? "/" + version : ""),
    },
    body: JSON.stringify({ from, to: [request.email], reply_to: contactEmail,
      subject: "Your Omaha Dog Den booking is confirmed", text }),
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
