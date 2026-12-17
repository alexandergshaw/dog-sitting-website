import { timingSafeEqual } from "node:crypto";
import { sendDueOwnerAlerts } from "../../../lib/owner-alerts";
import { retryGuestConfirmations, retryPendingRequestEmails } from "../../../lib/booking-notification";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.DOG_DEN_ALERT_JOB_SECRET;
  if (!secret || secret.length < 32) return Response.json({ error: "Alerts are unavailable." }, { status: 503 });
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(request.headers.get("Authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    const [alerts] = await Promise.all([sendDueOwnerAlerts(), retryPendingRequestEmails(), retryGuestConfirmations()]);
    return Response.json(alerts, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not process owner alerts." }, { status: 503 });
  }
}
