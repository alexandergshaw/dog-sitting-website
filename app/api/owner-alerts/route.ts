import { scheduledJobAuthorized } from "../../../lib/scheduled-job-auth";
import { recordAlertHeartbeat } from "../../../lib/booking-operations-store";
import { sendOwnerBriefing } from "../../../lib/booking-operations";
import { sendDueOwnerAlerts } from "../../../lib/owner-alerts";
import { retryGuestConfirmations, retryPendingRequestEmails } from "../../../lib/booking-notification";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.DOG_DEN_ALERT_JOB_SECRET;
  if (!secret || secret.length < 32) return Response.json({ error: "Alerts are unavailable." }, { status: 503 });
  if (!scheduledJobAuthorized(request, secret)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  const at = Date.now();
  try {
    const [alerts] = await Promise.all([sendDueOwnerAlerts(), retryPendingRequestEmails(), retryGuestConfirmations()]);
    await recordAlertHeartbeat(true, at).catch(() => undefined);
    await sendOwnerBriefing().catch(() => undefined);
    return Response.json(alerts, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await recordAlertHeartbeat(false, at).catch(() => undefined);
    return Response.json({ error: "Could not process owner alerts." }, { status: 503 });
  }
}
