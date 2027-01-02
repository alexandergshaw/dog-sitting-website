import { dogDenProject } from "../../../lib/dog-den-projects";
import { scheduledJobAuthorized } from "../../../lib/scheduled-job-auth";
import { sweep } from "../../../lib/sandbox-limits";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function GET(request: Request) {
  const project = dogDenProject();
  if (!project) return new Response(null, { status: 404 });
  if (!scheduledJobAuthorized(request, process.env.CRON_SECRET)) return new Response(null, { status: 401 });
  const peer = process.env.ODD_SANDBOX_PEER_SECRET;
  if (!peer || peer.length < 32 || peer === process.env.CRON_SECRET) return new Response(null, { status: 503 });
  try {
    const result = await sweep(project, peer);
    if (result.runningBefore) console.info("Dog Den sandbox check", result);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof Error && /^(?:sandbox-api-|peer-)\d{3}$/.test(error.message) ? error.message : "check-failed";
    console.error("Dog Den sandbox check", code);
    return new Response(null, { status: 503 });
  }
}
