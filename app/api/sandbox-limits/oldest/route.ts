import { dogDenProject } from "../../../../lib/dog-den-projects";
import { scheduledJobAuthorized } from "../../../../lib/scheduled-job-auth";
import { oldestLocal } from "../../../../lib/sandbox-limits";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  const project = dogDenProject();
  if (!project) return new Response(null, { status: 404 });
  if (!scheduledJobAuthorized(request, process.env.ODD_SANDBOX_PEER_SECRET))
    return new Response(null, { status: 401 });
  try {
    return Response.json({ project: project.id, startedAt: await oldestLocal(project) },
      { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
