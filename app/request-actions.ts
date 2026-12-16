"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { omahaToday } from "@/lib/availability";
import { findExistingRequest, hasCapacity, queueRequest, requestFromForm } from "@/lib/booking-requests";
import { notifyOwnerOfRequest } from "@/lib/booking-notification";
import { siteAvailability } from "@/lib/site-content";

export async function requestBooking(_previous: string, form: FormData): Promise<string> {
  if (form.get("website")) return "requested";
  const day = omahaToday();
  const booking = requestFromForm(form, day);
  if (!booking) return "invalid";
  const ingress = await headers();
  const source = process.env.VERCEL === "1" ? ingress.get("x-vercel-forwarded-for")?.split(",")[0].trim() : "127.0.0.1";
  const key = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  if (!source || !isIP(source) || !key) return "unavailable";
  const fingerprint = createHmac("sha256", key).update("booking-request:" + day + ":" + source).digest("base64url");
  try {
    const existing = await findExistingRequest(booking);
    if (existing) {
      await notifyOwnerOfRequest(existing).catch(() => undefined);
      return "requested";
    }
    const { slots, canRequest } = await siteAvailability(day, true);
    if (omahaToday() !== day || !canRequest || !hasCapacity(booking, day, slots)) return "no-capacity";
    const result = await queueRequest(booking, day, fingerprint);
    if (result.status === "requested") {
      // The private admin queue remains the receipt if the email provider is unavailable.
      await notifyOwnerOfRequest(result.request).catch(() => undefined);
    }
    return result.status;
  } catch {
    return "unavailable";
  }
}
