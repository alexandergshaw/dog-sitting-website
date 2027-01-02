import { sendOwnerBriefing } from "../../../../lib/booking-operations";
import { secondary } from "../../../../lib/dog-den-projects";
import { scheduledJobAuthorized } from "../../../../lib/scheduled-job-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET(request: Request, { params }: { params: Promise<{ window: string }> }) {
  // The second deployment has a cron secret for sandbox cleanup only.
  if (process.env.VERCEL_PROJECT_ID === secondary) return new Response(null, { status: 204 });
  const { window } = await params;
  if (window !== "daylight" && window !== "standard") return new Response(null, { status: 404 });
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return new Response(null, { status: 503 });
  if (!scheduledJobAuthorized(request, secret)) return new Response(null, { status: 401 });
  try {
    const result = await sendOwnerBriefing();
    return Response.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "The briefing could not be prepared." }, { status: 503 });
  }
}
