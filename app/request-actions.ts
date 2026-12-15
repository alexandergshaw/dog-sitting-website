"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { omahaToday } from "@/lib/availability";
import { hasCapacity, queueRequest, requestFromForm } from "@/lib/booking-requests";
import { getSiteContent } from "@/lib/site-content";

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
    const { today, slots, canRequest } = await getSiteContent();
    if (today !== day || !canRequest || !hasCapacity(booking, today, slots)) return "no-capacity";
    return await queueRequest(booking, today, fingerprint);
  } catch {
    return "unavailable";
  }
}
