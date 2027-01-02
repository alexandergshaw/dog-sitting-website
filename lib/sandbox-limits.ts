import { getVercelOidcToken } from "@vercel/oidc";
import { primary, team, type DogDenProject } from "./dog-den-projects";

const maxAge = 30 * 60_000;
type Session = { id: string; startedAt: number };
type Page = { sandboxes: { currentSessionId: string; status: string }[]; pagination: { next: string | null } };

function validTime(time: unknown): time is number {
  return typeof time === "number" && Number.isSafeInteger(time) && time > 0;
}

function byStart(a: Session, b: Session) {
  return a.startedAt - b.startedAt || a.id.localeCompare(b.id);
}

export function plan(sessions: Session[], now: number) {
  const sorted = [...sessions].sort(byStart);
  const oldest = sorted.find(s => now - s.startedAt < maxAge);
  return { oldest, stop: sorted.filter(s => s !== oldest) };
}

// Only send the deployment's OIDC token to the Vercel API. Stop exact
// session IDs, so resuming a named sandbox cannot kill its next session.
async function inventory(project: DogDenProject) {
  const token = await getVercelOidcToken();
  if (!token) throw Error("oidc");
  async function call(path: string, method = "GET") {
    const url = new URL("https://api.vercel.com/v2/sandboxes" + path);
    url.searchParams.set("teamId", team);
    const response = await fetch(url, {
      method, headers: { Authorization: "Bearer " + token }, redirect: "error",
      cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok && !(path.startsWith("/sessions/") && response.status === 404))
      throw Error("sandbox-api-" + response.status);
    return response;
  }
  const ids = new Set<string>();
  const cursors = new Set<string>();
  let cursor = "";
  do {
    const params = new URLSearchParams({ project: project.id, status: "running", limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page: Page = await (await call("?" + params)).json();
    for (const box of page.sandboxes) {
      if (box.status !== "running") continue;
      if (!/^sbx_[A-Za-z0-9_-]+$/.test(box.currentSessionId)) throw Error("bad-id");
      ids.add(box.currentSessionId);
    }
    cursor = page.pagination.next ?? "";
    if (cursors.has(cursor)) throw Error("repeated-cursor");
    cursors.add(cursor);
  } while (cursor);

  async function read(id: string): Promise<Session | null> {
    const response = await call("/sessions/" + id);
    if (response.status === 404) return null;
    const { session } = await response.json();
    if (session.id !== id || session.projectId !== project.id) throw Error("wrong-project");
    if (session.status !== "running") return null;
    if (!validTime(session.startedAt)) throw Error("bad-start");
    return { id, startedAt: session.startedAt };
  }

  const sessions: Session[] = [];
  const list = [...ids];
  for (let i = 0; i < list.length; i += 6) {
    const batch = await Promise.all(list.slice(i, i + 6).map(read));
    for (const session of batch) if (session) sessions.push(session);
  }
  return {
    sessions,
    async stop(session: Session) {
      if (!sessions.includes(session)) throw Error("unknown-session");
      const response = await call("/sessions/" + session.id + "/stop", "POST");
      return response.ok;
    },
  };
}

// The peer can only read a timestamp. It never supplies stop targets,
// project selectors, API credentials, or instructions to the other site.
export async function oldestLocal(project: DogDenProject) {
  const { sessions } = await inventory(project);
  return plan(sessions, Date.now()).oldest?.startedAt ?? null;
}

async function peerStart(project: DogDenProject, secret: string): Promise<number | null> {
  const response = await fetch(project.origin + "/api/sandbox-limits/oldest", {
    headers: { Authorization: "Bearer " + secret }, redirect: "error",
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("peer-" + response.status);
  const data = await response.json();
  if (data.project !== project.peer || !(data.startedAt === null || validTime(data.startedAt)))
    throw Error("invalid-peer");
  return data.startedAt;
}

export async function sweep(project: DogDenProject, secret: string) {
  const { sessions, stop } = await inventory(project);
  const { oldest, stop: targets } = plan(sessions, Date.now());
  // Local cleanup still works if the other deployment is unavailable.
  const results = await Promise.allSettled(targets.map(stop));
  let stopped = results.filter(r => r.status === "fulfilled" && r.value).length;
  if (oldest) {
    const other = await peerStart(project, secret);
    const now = Date.now();
    // Both sides make the same decision, with the primary winning exact ties.
    const peerWins = other !== null && now - other < maxAge &&
      (other < oldest.startedAt || (other === oldest.startedAt && project.id !== primary));
    if ((peerWins || now - oldest.startedAt >= maxAge) && await stop(oldest)) stopped++;
  }
  if (results.some(r => r.status === "rejected")) throw Error("stop-failed");
  return { runningBefore: sessions.length, stopped };
}
