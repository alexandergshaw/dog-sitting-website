"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { advanceBookingDate, bookingDays, monthAvailabilityRange, nextOpenStay, omahaToday, stayDogLimit, stayLength, unavailableBookingDays, type BookingConflict, type BookingStay, type DailySlots } from "@/lib/availability";
import { findExistingRequest, hasCapacity, queueRequest, requestFromForm } from "@/lib/booking-requests";
import { bookingAvailability } from "@/lib/booking-availability";
import { bookingReference } from "@/lib/booking-channels";
import { notifyOwnerOfRequest } from "@/lib/booking-notification";
import { readBookingHours, siteAvailability } from "@/lib/site-content";
import { withinBookingHours } from "@/lib/booking-hours";

export type StayCheck =
  | { status: "available"; dogLimit: number; openings: Record<string, DailySlots> }
  | { status: "invalid" | "unavailable" }
  | { status: "blocked"; conflicts: BookingConflict[]; next: BookingStay | null; openings: Record<string, DailySlots> };

export async function loadBookingMonth(month: string) {
  const today = omahaToday();
  const range = typeof month === "string" && monthAvailabilityRange(month, today);
  if (!range) return { canRequest: false, slots: {} };
  try {
    return await siteAvailability(today, false, range);
  } catch {
    return { canRequest: false, slots: {} };
  }
}

export async function checkBookingStay(stay: BookingStay): Promise<StayCheck> {
  const today = omahaToday();
  if (!stay || (stay.service !== "daycare" && stay.service !== "boarding") ||
    typeof stay.first !== "string" || typeof stay.last !== "string" || !stayLength(stay, today)) {
    return { status: "invalid" };
  }
  try {
    const { slots, canRequest } = await siteAvailability(today, true, stay);
    if (!canRequest || omahaToday() !== today) return { status: "unavailable" };
    // A missing day in a completed check is closed. Explicitly replace any
    // earlier opening for that date when the guest goes back to the calendar.
    const openings = Object.fromEntries(bookingDays(stay, today).map(date => [date, slots[date] ?? {}]));
    const conflicts = unavailableBookingDays(stay, today, slots);
    if (!conflicts.length) return { status: "available", dogLimit: stayDogLimit(stay, today, slots), openings };
    const alternatives = !stay.visits ? await siteAvailability(today, true, {
      first: advanceBookingDate(stay.first, 1), last: advanceBookingDate(stay.last, 31),
    }).catch(() => null) : null;
    const next = alternatives?.canRequest && omahaToday() === today ? nextOpenStay(stay, today, alternatives.slots) : null;
    return { status: "blocked", conflicts, next, openings };
  } catch {
    return { status: "unavailable" };
  }
}

type BookingSubmission = { status: "requested" | "already-requested"; reference?: string } |
  { status: "invalid" | "unavailable" | "no-capacity" | "queue-full" | "hours-changed" };

export async function requestBooking(_previous: string, form: FormData): Promise<BookingSubmission> {
  if (form.get("website")) return { status: "requested" };
  const day = omahaToday();
  const booking = requestFromForm(form, day);
  if (!booking?.details) return { status: "invalid" };
  const ingress = await headers();
  const source = process.env.VERCEL === "1" ? ingress.get("x-vercel-forwarded-for")?.split(",")[0].trim() : "127.0.0.1";
  const key = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  if (!source || !isIP(source) || !key) return { status: "unavailable" };
  const fingerprint = createHmac("sha256", key).update("booking-request:" + day + ":" + source).digest("base64url");
  try {
    const existing = await findExistingRequest(booking);
    if (existing) {
      await notifyOwnerOfRequest(existing).catch(() => undefined);
      return { status: "already-requested", reference: bookingReference(existing.id) };
    }
    const { data: hours } = await readBookingHours();
    if (!withinBookingHours(hours, "dropoffTime", booking.details.dropoff.slice(-5)) ||
        !withinBookingHours(hours, "pickupTime", booking.details.pickup.slice(-5))) return { status: "hours-changed" };
    const { slots, canRequest } = await siteAvailability(day, true, booking);
    if (omahaToday() !== day || !canRequest || !hasCapacity(booking, day, slots)) return { status: "no-capacity" };
    const result = await queueRequest(booking, day, fingerprint);
    if (result.status === "requested") {
      // The private admin queue remains the receipt if the email provider is unavailable.
      await notifyOwnerOfRequest(result.request, bookingAvailability(result.request, day, slots, Date.now())).catch(() => undefined);
    }
    if (result.status === "queue-full") return { status: "queue-full" };
    return { status: result.request.id === booking.id ? "requested" : "already-requested",
      reference: bookingReference(result.request.id) };
  } catch {
    return { status: "unavailable" };
  }
}
