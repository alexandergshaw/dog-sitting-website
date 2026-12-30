"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { after } from "next/server";
import { omahaToday } from "../lib/availability";
import { findExistingRequest, queueRequest, requestFromForm, type BookingRequest } from "../lib/booking-requests";
import { bookingReference } from "../lib/booking-channels";
import { notifyOwnerOfRequest } from "../lib/booking-notification";
import { readBookingHours } from "../lib/site-content";
import { withinBookingHours } from "../lib/booking-hours";

// Only the owner's notification needs a calendar snapshot. Deliver it after
// the response so the guest never depends on Google or the mail provider.
function notifyAfterSave(request: BookingRequest) {
  after(async () => {
    // The private queue is durable. The reminder worker retries unsent mail.
    await notifyOwnerOfRequest(request).catch(() => undefined);
  });
}

type BookingSubmission = { status: "requested" | "already-requested"; reference?: string } |
  { status: "invalid" | "unavailable" | "queue-full" | "hours-changed" };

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
      notifyAfterSave(existing);
      return { status: "already-requested", reference: bookingReference(existing.id) };
    }
    const { data: hours } = await readBookingHours();
    if (!withinBookingHours(hours, "dropoffTime", booking.details.dropoff.slice(-5)) ||
        !withinBookingHours(hours, "pickupTime", booking.details.pickup.slice(-5))) return { status: "hours-changed" };
    if (omahaToday() !== day) return { status: "invalid" };
    const result = await queueRequest(booking, day, fingerprint);
    if (result.status === "requested") notifyAfterSave(result.request);
    if (result.status === "queue-full") return { status: "queue-full" };
    return { status: result.request.id === booking.id ? "requested" : "already-requested",
      reference: bookingReference(result.request.id) };
  } catch {
    return { status: "unavailable" };
  }
}
