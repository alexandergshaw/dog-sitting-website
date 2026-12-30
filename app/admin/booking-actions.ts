"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import type { VisitChoices } from "@/lib/visit-decisions";
import { adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured, writeAdminDocument } from "@/lib/admin-store";
import { advanceBookingDate, bookingHasFuture, isCalendarDay, omahaToday, publicSlots, weeklyVisitDates } from "@/lib/availability";
import { daycareVisitDetails, omahaTimestamp, ongoingHandoffTimeAllowed, retimedDetails, type BookingDetails } from "@/lib/booking-details";
import { bookingPhone } from "@/lib/booking-phone";
import { parsePaymentTotal } from "@/lib/booking-payment";
import { sendGmailPilot } from "@/lib/gmail-booking-pilot";
import { notifyGuestOfApproval } from "@/lib/booking-notification";
import { alertSettingsFromForm, alertSettingsPath, readAlertSettings } from "@/lib/owner-alerts";
import {
  beginCalendarEdit, claimApproval, decideWithoutReservation, declineRequest, finishApproval, finishCalendarEdit,
  hasCapacity, ongoingCapacityBeyond, readBookingRequests, stillCalendarEditing,
  replyVersionFor, reopenVisitReview, abandonOngoingVisitChange, claimBookingChange, claimOngoingVisitChange, finishBookingChange, prepareOngoingVisitChange,
  renewBookingApproval, renewBookingChange, updateBookingPhone,
} from "@/lib/booking-requests";
import {
  findGoogleVisitInstances, googleBookingState, googleBookings, googleBookingsTag, googleServiceEmail,
  googleSettingsPath, readGoogleSettings, removeGoogleBooking, syncGoogleVisit, writeGoogleBooking, writeGoogleHandoffs,
} from "@/lib/google-calendar";
import { ongoingVisitOn, type VisitTimes } from "@/lib/booking-visit";
import { readCalendarCapacity } from "@/lib/site-content";
import { scheduleDate } from "@/lib/schedule-obligations";

function value(form: FormData, name: string) {
  const input = form.get(name);
  return typeof input === "string" ? input.trim() : "";
}

function result(section: "bookings" | "alerts", status: string): never {
  redirect("/admin?" + new URLSearchParams({ section, status }));
}

async function verifyOwner() {
  if (!await adminSignedIn()) redirect("/admin?status=signin");
  if (!storageConfigured()) redirect("/admin?status=storage");
}

export async function saveBookingPhone(form: FormData) {
  await verifyOwner();
  const id = value(form, "id");
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) result("bookings", "missing");
  const number = bookingPhone(form.get("customerPhone"));
  const previous = form.get("previousPhone");
  const status = number === null || typeof previous !== "string" || !form.has("customerPhone") ? "phone-invalid" :
    await updateBookingPhone(id, previous, number).catch(() => "phone-error");
  redirect("/admin?" + new URLSearchParams({ section: "bookings", request: id, status }) + "#customer-text");
}

export async function sendGmailPreviewSample(form: FormData) {
  await verifyOwner();
  const destination = value(form, "destination");
  if (destination !== "inbox" && destination !== "google") result("alerts", "gmail-unavailable");
  const status = await sendGmailPilot(destination, value(form, "previewRendered") === "on").catch(() => "gmail-delivery-unconfirmed");
  result("alerts", status);
}

export async function saveOwnerAlerts(form: FormData) {
  await verifyOwner();
  const next = alertSettingsFromForm(form);
  if (!next) result("alerts", "invalid-alerts");
  let status = "storage";
  try {
    const current = await readAlertSettings();
    status = current.revision === value(form, "revision") &&
      await writeAdminDocument(alertSettingsPath, next, current.revision) ? "saved" : "conflict";
  } catch {
    // Leave the prior alert settings in place if the private store is unavailable.
  }
  result("alerts", status);
}

export async function saveGoogleCalendar(form: FormData) {
  await verifyOwner();
  const date = value(form, "date");
  const params = new URLSearchParams({ section: "calendar", edit: "sources" });
  if (isCalendarDay(date)) params.set("date", date);
  function calendarResult(status: string): never {
    params.set("status", status);
    redirect("/admin?" + params + "#calendar-sources");
  }
  const bookingCalendarId = value(form, "bookingCalendarId");
  const roverCalendarId = value(form, "roverCalendarId");
  const boardingText = value(form, "boardingText");
  const daycareText = value(form, "daycareText");
  const confirmedText = value(form, "confirmedText");
  const oneDogPerBooking = form.get("oneDogPerBooking") === "on";
  const validId = (id: string) => /^[-+a-zA-Z0-9_.%#@]{3,255}$/.test(id) && id.includes("@");
  if (!googleServiceEmail() || !validId(bookingCalendarId) ||
      (roverCalendarId && !validId(roverCalendarId)) ||
      [boardingText, daycareText, confirmedText].some((entry) => entry.length > 80)) calendarResult("invalid-google");

  let status = "google-error";
  let edit: string | null = null;
  try {
    edit = await beginCalendarEdit();
    const settings = { bookingCalendarId, roverCalendarId, boardingText, daycareText, confirmedText, oneDogPerBooking };
    const current = await readGoogleSettings();
    const today = omahaToday();
    if (!edit) {
      status = "calendar-busy";
    } else if (current.revision !== value(form, "revision")) {
      status = "conflict";
    } else if (current.data.bookingCalendarId && current.data.bookingCalendarId !== bookingCalendarId &&
        (await readBookingRequests()).data.requests.some((request) => request.status === "approved" && bookingHasFuture(request, today))) {
      status = "calendar-has-bookings";
    } else {
      await googleBookings(settings, today);
      status = await stillCalendarEditing(edit)
        ? (await writeAdminDocument(googleSettingsPath, settings, current.revision) ? "google-saved" : "conflict")
        : "calendar-busy";
    }
  } catch {
    // Keep the last verified settings if Google cannot read the selected calendars.
  } finally {
    if (edit) await finishCalendarEdit(edit).catch(() => undefined);
  }
  if (status === "google-saved") {
    updateTag(googleBookingsTag);
    revalidatePath("/");
  }
  calendarResult(status);
}

export async function latestReplyVersion() {
  await verifyOwner();
  return replyVersionFor((await readBookingRequests()).data.requests);
}

export async function decideVisits(_previous: string, form: FormData): Promise<string> {
  await verifyOwner();
  const id = value(form, "id");
  const note = value(form, "confirmationNote");
  const retry = value(form, "intent") === "retry";
  if (!/^[a-f0-9-]{36}$/.test(id) || form.getAll("id").length !== 1 ||
      note.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note)) return "Check the request and note.";
  let status = "booking-error";
  try {
    if (retry) {
      status = await approveBooking(id, false, "", undefined, "retry");
    } else {
      if (form.getAll("choices").length !== 1) return "Check your date choices.";
      let choices: VisitChoices;
      try { choices = JSON.parse(value(form, "choices")); } catch { return "Check your date choices."; }
      if (!choices || typeof choices !== "object" || Array.isArray(choices)) return "Check your date choices.";
      const actions = Object.values(choices);
      const replyVersion = value(form, "replyVersion");
      if (actions.includes("accept") && value(form, "agreed") !== "yes") return "Confirm the customer agreed to the new dates.";
      if (actions.some(action => action === "approve" || action === "accept" || action === "recorded")) {
        const total = parsePaymentTotal(value(form, "paymentTotal"));
        if (total === null) return "Check the booking total.";
        status = await approveBooking(id, false, note, total, choices, replyVersion);
      } else {
        status = await decideWithoutReservation(id, choices, note, replyVersion);
      }
    }
  } catch {
    // A lost write response must be resolved using the frozen selection.
  }
  if (status === "approved" || status === "reviewed") {
    if (status === "approved") updateTag(googleBookingsTag);
    revalidatePath("/");
    await notifyGuestOfApproval(id).catch(() => undefined);
    redirect("/admin?section=calendar&review=" + id + "&status=visits-saved#visit-review");
  }
  if (status === "invalid-visits") return "Check the dates. Use different future dates outside this request and its other visits.";
  if (status === "no-capacity") return "An approved date has too few open spots. Change that decision or update capacity. Nothing was booked.";
  if (status === "elapsed-dropoff") return "A drop-off has passed. Decline it or choose a different date.";
  if (status === "google-error" || status === "connect-google") return "Check the Google Calendar connection and try again. The request is still pending.";
  if (status === "approving") return "Another change is in progress. Refresh before retrying.";
  if (status === "missing") return "This request changed. Refresh the Care Calendar before continuing.";
  redirect("/admin?section=calendar&review=" + id + "&status=" + status + "#visit-review");
}

export async function decideBooking(form: FormData) {
  await verifyOwner();
  const id = value(form, "id");
  if (!/^[a-f0-9-]{36}$/.test(id)) result("bookings", "missing");
  const intent = value(form, "intent");
  if (intent !== "decline" && intent !== "approve" && intent !== "cancel") result("bookings", "missing");

  const note = value(form, "confirmationNote");
  const total = intent === "approve" ? parsePaymentTotal(value(form, "paymentTotal")) : undefined;
  if (total === null) result("bookings", "invalid-payment-total");
  if (intent !== "cancel" && (note.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note))) {
    result("bookings", "invalid-confirmation-note");
  }

  let status = "booking-error";
  try {
    if (intent === "decline") {
      status = await declineRequest(id, note);
    } else {
      status = await approveBooking(id, intent === "cancel", note, total);
    }
  } catch {
    // An ambiguous Google write stays reserved for a safe retry with the same event ID.
  }
  if (status === "approved" || status === "calendar-cancelled") {
    updateTag(googleBookingsTag);
    revalidatePath("/");
  }
  const decided = status === "approved" || status === "declined" || status === "calendar-cancelled";
  if (decided) await notifyGuestOfApproval(id).catch(() => undefined);
  // Keep the affected dates and contact options in view after an unsuccessful calendar check.
  if (decided || ["no-capacity", "google-error", "connect-google", "calendar-access", "elapsed-dropoff"].includes(status)) {
    redirect("/admin?" + new URLSearchParams({ section: "bookings", request: id, status }));
  }
  result("bookings", status);
}

export async function changeApprovedBooking(form: FormData) {
  await verifyOwner();
  const id = value(form, "id");
  const intent = value(form, "intent");
  const date = scheduleDate(value(form, "scheduleDate"), omahaToday());
  function finish(status: string): never {
    if (date) redirect("/admin?" + new URLSearchParams({ section: "calendar", date, status, focus: "day" }) + "#schedule-" + date);
    result("bookings", status);
  }
  if (!/^[a-f0-9-]{36}$/.test(id) || !["reschedule", "cancel-booking", "retry-change"].includes(intent)) {
    finish("missing");
  }

  let status = "booking-change-error";
  try {
    status = await updateApprovedBooking(id, intent, form);
  } catch {
    // Retain the intended change in the private queue for a safe retry after the lease.
  }
  if (status === "booking-rescheduled" || status === "booking-cancelled") {
    updateTag(googleBookingsTag);
    revalidatePath("/");
  }
  if (status === "booking-rescheduled" || status === "booking-cancelled") {
    await notifyGuestOfApproval(id).catch(() => undefined);
  }
  finish(status);
}

async function updateApprovedBooking(id: string, intent: string, form: FormData) {
  const [{ data: settings }, { data: queue }] = await Promise.all([readGoogleSettings(), readBookingRequests()]);
  const calendarId = settings.bookingCalendarId;
  if (!calendarId || !googleServiceEmail()) return "connect-google";
  const booking = queue.requests.find(item => item.id === id && item.status === "approved");
  if (!booking || (!bookingHasFuture(booking, omahaToday()) && queue.change?.id !== id)) return "missing";

  let next: BookingDetails | null = null;
  if (intent === "retry-change") {
    if (queue.change?.id !== id) return "missing";
    next = queue.change.details;
  } else if (intent === "reschedule") {
    if (Object.keys(booking.visitExceptions ?? {}).length) return "visit-series-times";
    if (!booking.details) return "invalid-handoff";
    next = retimedDetails(form, booking.details, booking.first, booking.visits ? booking.first : booking.last);
    if (!next || booking.visits?.some(date => !daycareVisitDetails(next!, date)) ||
        !ongoingHandoffTimeAllowed(booking.ongoing, next.dropoff.slice(-5)) ||
        !ongoingHandoffTimeAllowed(booking.ongoing, next.pickup.slice(-5))) return "invalid-handoff";
  }

  const claim = await claimBookingChange(id, calendarId, next);
  if (claim.status !== "claimed") return claim.status === "busy" ? "calendar-busy" :
    claim.status === "different" ? "booking-change-error" : "missing";
  if (!await renewBookingChange(claim.attempt)) return "calendar-busy";
  if (next) {
    const status = await googleBookingState(claim.calendarId, claim.booking);
    if (status !== "matching") return "calendar-changed";
    if (!await renewBookingChange(claim.attempt)) return "calendar-busy";
    await writeGoogleHandoffs(claim.calendarId, { ...claim.booking, details: next }, true);
  } else {
    await removeGoogleBooking(claim.calendarId, claim.booking);
  }
  return await finishBookingChange(claim.attempt) ? (next ? "booking-rescheduled" : "booking-cancelled") :
    "booking-change-error";
}

export async function changeOngoingVisit(form: FormData) {
  await verifyOwner();
  const today = omahaToday();
  const shown = scheduleDate(value(form, "scheduleDate"), today) ?? today;
  const id = value(form, "id");
  const original = value(form, "original");
  const intent = value(form, "intent");
  const date = value(form, "visitDate");
  function finish(status: string, target = shown): never {
    redirect("/admin?" + new URLSearchParams({ section: "calendar", date: target, status, focus: "day" }) + "#schedule-" + target);
  }
  if (!/^[a-f0-9-]{36}$/.test(id) || !isCalendarDay(original) || !["skip", "move", "retry-visit"].includes(intent)) finish("missing");
  let times: VisitTimes | null = null;
  if (intent === "move") {
    const dropoff = value(form, "dropoffTime");
    const pickup = value(form, "pickupTime");
    const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!scheduleDate(date, today) || date < today || !clock.test(dropoff) || !clock.test(pickup)) finish("invalid-handoff");
    times = { dropoff: date + "T" + dropoff, pickup: date + "T" + pickup };
    let valid = false;
    try {
      const start = omahaTimestamp(times.dropoff);
      valid = start >= Date.now() && start < omahaTimestamp(times.pickup);
    } catch { /* The requested Omaha local time is invalid or ambiguous. */ }
    if (!valid) finish("invalid-handoff");
  }
  let status = "visit-sync-error";
  let target = shown;
  try {
    const result = await syncOngoingVisit(id, original, intent === "retry-visit" ? null : { expected: value(form, "expected"), times });
    status = result.status;
    target = result.day ?? shown;
  } catch {
    // Retain the exact in-progress visit so a retry can resume the same three instances.
  }
  if (status === "visit-moved" || status === "visit-skipped") {
    updateTag(googleBookingsTag);
    revalidatePath("/");
  }
  finish(status, target);
}

async function syncOngoingVisit(id: string, original: string, next: { expected: string; times: VisitTimes | null } | null) {
  const { data: settings } = await readGoogleSettings();
  if (!settings.bookingCalendarId || !googleServiceEmail()) return { status: "connect-google" };
  const claim = await claimOngoingVisitChange(id, settings.bookingCalendarId, original, next);
  if (claim.status === "overlap") return { status: "visit-overlap" };
  if (claim.status !== "claimed" || !claim.visit) return { status: claim.status === "busy" ? "calendar-busy" : "visit-changed" };
  const visit = claim.visit;
  const oldDate = visit.from.dropoff.slice(0, 10);
  const newDate = visit.to?.dropoff.slice(0, 10);
  let instances = visit.instances;
  try {
    if (!visit.prepared) {
      const today = omahaToday();
      const invalid = omahaTimestamp(visit.from.dropoff) < Date.now() || (visit.to && omahaTimestamp(visit.to.dropoff) < Date.now());
      if (invalid || (visit.to?.dropoff === visit.from.dropoff && visit.to.pickup === visit.from.pickup)) {
        await abandonOngoingVisitChange(claim.attempt);
        return { status: invalid ? "visit-elapsed" : "visit-unchanged" };
      }
      if (newDate && newDate !== oldDate) {
        if (ongoingVisitOn(claim.booking, newDate)) {
          await abandonOngoingVisitChange(claim.attempt);
          return { status: "visit-overlap" };
        }
        const [{ plans, dailyDefault }, { byDate }] = await Promise.all([
          readCalendarCapacity(), googleBookings(settings, newDate, newDate),
        ]);
        const moved = { ...claim.booking, first: newDate, last: newDate, visits: [newDate], ongoing: undefined };
        if (!hasCapacity(moved, today, publicSlots(plans, today, byDate, dailyDefault, moved))) {
          await abandonOngoingVisitChange(claim.attempt);
          return { status: "no-capacity" };
        }
      }
      instances ??= await findGoogleVisitInstances(claim.calendarId, claim.booking, visit.original);
    }
    if (!instances || !await renewBookingChange(claim.attempt)) return { status: "calendar-busy" };
    const saved = instances;
    await syncGoogleVisit(claim.calendarId, claim.booking, saved, visit.from, visit.to,
      () => visit.prepared ? renewBookingChange(claim.attempt) : prepareOngoingVisitChange(claim.attempt, saved));
    if (!await finishBookingChange(claim.attempt)) return { status: "visit-sync-error" };
    return { status: visit.to ? "visit-moved" : "visit-skipped", day: newDate ?? oldDate };
  } catch {
    await abandonOngoingVisitChange(claim.attempt);
    return { status: "visit-sync-error" };
  }
}

async function approveBooking(id: string, cancel: boolean, note: string, totalCents?: number, choices?: VisitChoices | "retry", replyVersion?: string) {
  const { data: initialSettings } = await readGoogleSettings();
  if (!initialSettings.bookingCalendarId || !googleServiceEmail()) return "connect-google";
  const claim = await claimApproval(id, initialSettings.bookingCalendarId, note, totalCents, choices, replyVersion);
  if (claim.status !== "claimed") return claim.status === "already-approved" ? "approved" : claim.status;
  const { data: settings } = await readGoogleSettings();
  if (claim.calendarId !== settings.bookingCalendarId) {
    await finishApproval(claim.attempt, "pending");
    return "calendar-busy";
  }
  const existing = await googleBookingState(claim.calendarId, claim.booking).catch(() => null);
  if (existing === null) return "calendar-access";
  if (existing === "different") return "calendar-changed";
  if (cancel && existing === "matching") return "calendar-event-remains";
  if (existing === "cancelled" && claim.booking.review) {
    if (!await renewBookingApproval(claim.attempt)) return "booking-error";
    await removeGoogleBooking(claim.calendarId, claim.booking);
    if (!await reopenVisitReview(claim.attempt)) return "booking-error";
    updateTag(googleBookingsTag);
    return "visits-reopened";
  }
  if (existing === "cancelled" || (existing === "missing" && cancel)) {
    if (claim.booking.details) {
      if (!await renewBookingApproval(claim.attempt)) return "booking-error";
      await removeGoogleBooking(claim.calendarId, claim.booking);
    }
    return await finishApproval(claim.attempt, "declined") ? "calendar-cancelled" : "booking-error";
  }
  if (existing === "missing") {
    if (claim.booking.details && omahaTimestamp(claim.booking.details.dropoff) < Date.now()) {
      await finishApproval(claim.attempt, "pending");
      return "elapsed-dropoff";
    }
    const today = omahaToday();
    try {
      const ongoing = claim.booking.ongoing;
      const last = ongoing ? advanceBookingDate(claim.booking.first, 364) : claim.booking.last;
      const range = { first: claim.booking.first, last };
      const capacityStay = ongoing ? { ...claim.booking, ...range, visits: weeklyVisitDates(range.first, last, ongoing) } : claim.booking;
      const [{ plans, dailyDefault }, { byDate }, queue] = await Promise.all([
        readCalendarCapacity(), googleBookings(settings, range.first, last), ongoing ? readBookingRequests() : null,
      ]);
      if (!hasCapacity(capacityStay, today, publicSlots(plans, today, byDate, dailyDefault, range)) ||
          (queue && !ongoingCapacityBeyond(claim.booking, last, plans, dailyDefault, queue.data.requests))) {
        await finishApproval(claim.attempt, "pending");
        return "no-capacity";
      }
    } catch {
      // A successful lookup established there is no event yet, so this approval can be retried.
      await finishApproval(claim.attempt, "pending");
      return "google-error";
    }
    if (!await renewBookingApproval(claim.attempt)) return "booking-error";
    if (claim.booking.details && omahaTimestamp(claim.booking.details.dropoff) < Date.now()) {
      await finishApproval(claim.attempt, "pending");
      return "elapsed-dropoff";
    }
    await writeGoogleBooking(claim.calendarId, claim.booking);
  }
  if (!await renewBookingApproval(claim.attempt)) return "booking-error";
  await writeGoogleHandoffs(claim.calendarId, claim.booking);
  if (!await finishApproval(claim.attempt, "approved")) return "booking-error";
  return "approved";
}
