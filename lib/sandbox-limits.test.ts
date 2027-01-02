import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as cron } from "../app/api/sandbox-limits/route";
import { GET as peer } from "../app/api/sandbox-limits/oldest/route";
import { GET as briefing } from "../app/api/owner-briefing/[window]/route";
import { primary, secondary, team } from "./dog-den-projects";
import { plan } from "./sandbox-limits";
import config from "../vercel.json";

const send = vi.hoisted(() => vi.fn());
vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: async () => "local-oidc" }));
vi.mock("./booking-operations", () => ({ sendOwnerBriefing: send }));
const now = 1800000000000;
const minute = 60000;
const secret = "s".repeat(48);
const shared = "p".repeat(48);
const request = (key = secret) => new Request("https://example.test", { headers: { authorization: "Bearer " + key } });
const session = (id: string, minutes: number, projectId = primary) =>
  ({ id: "sbx_" + id, startedAt: now - minutes * minute, projectId, status: "running" });
const stop: string[] = [];
let local: ReturnType<typeof session>[];
let remote: number | null;
let peerFailure = false;
let listed = 0;
let peerReads = 0;
const fakeFetch = vi.fn(async (input: URL | string, options: RequestInit) => {
  const url = new URL(input);
  const auth = new Headers(options.headers).get("authorization");
  expect(options.redirect).toBe("error");
  expect(options.cache).toBe("no-store");
  if (url.origin !== "https://api.vercel.com") {
    peerReads++;
    const isPrimary = process.env.VERCEL_PROJECT_ID === primary;
    expect(url.origin).toBe(isPrimary ? "https://dog-sitting-website-nine.vercel.app" : "https://omahadogden.com");
    expect(url.pathname).toBe("/api/sandbox-limits/oldest");
    expect(auth).toBe("Bearer " + shared);
    if (peerFailure) return new Response(null, { status: 503 });
    return Response.json({ project: isPrimary ? secondary : primary, startedAt: remote });
  }
  expect(auth).toBe("Bearer local-oidc");
  expect(url.searchParams.get("teamId")).toBe(team);
  if (url.pathname === "/v2/sandboxes") {
    listed++;
    expect(url.searchParams.get("project")).toBe(process.env.VERCEL_PROJECT_ID);
    expect(url.searchParams.get("status")).toBe("running");
    const index = Number(url.searchParams.get("cursor") ?? 0);
    const sandboxes = local.slice(index, index + 1).map(s => ({currentSessionId:s.id, status:"running"}));
    return Response.json({ sandboxes, pagination: {next:index + 1 < local.length ? String(index + 1) : null} });
  }
  const match = /^(?:\/v2\/sandboxes\/sessions\/)(sbx_\w+)(\/stop)?$/.exec(url.pathname);
  if (!match) throw Error("unknown URL");
  if (match[2]) {
    expect(options.method).toBe("POST");
    stop.push(match[1]);
    return new Response(null, {status:204});
  }
  const item = local.find(s => s.id === match[1]);
  return item?.status === "gone" ? new Response(null,{status:404}) : Response.json({session:item});
});

beforeEach(() => {
  local = [];
  stop.length = 0;
  remote = null;
  peerFailure = false;
  listed = 0;
  peerReads = 0;
  vi.spyOn(Date, "now").mockReturnValue(now);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubEnv("VERCEL_PROJECT_ID", primary);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("CRON_SECRET", secret);
  vi.stubEnv("ODD_SANDBOX_PEER_SECRET", shared);
  vi.stubGlobal("fetch", fakeFetch);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("schedules one sweep per minute and retains both owner jobs", () => {
  expect(config.crons).toHaveLength(3);
  expect(config.crons.filter(x=>x.path==="/api/sandbox-limits")).toEqual([{path:"/api/sandbox-limits",schedule:"* * * * *"}]);
  expect(config.crons.filter(x=>x.path.startsWith("/api/owner-briefing/"))).toHaveLength(2);
});
it("does nothing outside Dog Den and production", async () => {
  vi.stubEnv("VERCEL_PROJECT_ID","prj_unrelated");
  expect((await cron(request())).status).toBe(404);
  expect((await peer(request(shared))).status).toBe(404);
  vi.stubEnv("VERCEL_PROJECT_ID",primary);
  vi.stubEnv("VERCEL_ENV","preview");
  expect((await cron(request())).status).toBe(404);
  expect(fakeFetch).not.toHaveBeenCalled();
});
it("keeps the cron and peer credentials separate and fails closed",async()=>{
  expect((await cron(request(shared))).status).toBe(401);
  expect((await peer(request())).status).toBe(401);
  vi.stubEnv("CRON_SECRET",undefined);
  expect((await cron(request())).status).toBe(401);
  expect(fakeFetch).not.toHaveBeenCalled();
});
it("does not contact the other project when idle",async()=>{
  expect((await cron(request())).status).toBe(200);
  expect(listed).toBe(1);
  expect(peerReads).toBe(0);
});
it("uses elapsed runtime at exactly 30 minutes despite extensions",async()=>{
  local=[session("expired",30),session("recent",3),session("old",45)];
  expect((await cron(request())).status).toBe(200);
  expect(listed).toBe(3);
  expect(stop.sort()).toEqual(["sbx_expired","sbx_old"]);
});
it("uses deterministic local tie breaking and ignores expired contenders",()=>{
  const data=[session("b",1),session("a",1),session("c",40)];
  expect(plan(data,now).oldest?.id).toBe("sbx_a");
  expect(plan(data.reverse(),now).oldest?.id).toBe("sbx_a");
});
it("stops every local duplicate if the peer started first",async()=>{
  local=[session("new",2),session("oldest",7)];
  remote=now-10*minute;
  expect((await cron(request())).status).toBe(200);
  expect(stop.sort()).toEqual(["sbx_new","sbx_oldest"]);
});
it("keeps the primary on an exact tie and stops the secondary",async()=>{
  remote=now-minute;
  for(const id of [primary, secondary]){
    vi.stubEnv("VERCEL_PROJECT_ID",id);
    local=[session(id===primary?"main":"other",1,id)];
    expect((await cron(request())).status).toBe(200);
  }
  expect(stop).toEqual(["sbx_other"]);
});
it("does not stop the survivor because of an expired peer",async()=>{
  local=[session("active",1)];
  remote=now-31*minute;
  expect((await cron(request())).status).toBe(200);
  expect(stop).toEqual([]);
});
it("keeps the peer read-only and only shares the oldest eligible start",async()=>{
  local=[session("old",35),session("eligible",4),session("recent",1)];
  expect(await (await peer(request(shared))).json()).toEqual({project:primary,startedAt:now-4*minute});
  expect(peerReads).toBe(0);
  expect(stop).toEqual([]);
});
it("handles a session stopping or disappearing between list and read",async()=>{
  local=[{...session("first",37),status:"gone"},{...session("second",39),status:"stopped"}];
  expect((await cron(request())).status).toBe(200);
  expect(stop).toEqual([]);
});
it("refuses a session with a foreign project ID",async()=>{
  local=[session("foreign",35,"prj_unknown")];
  expect((await cron(request())).status).toBe(503);
  expect(stop).toEqual([]);
});
it("cleans up local duplicates and timeouts even if the peer is down",async()=>{
  local=[session("keep",4),session("younger",2),session("old",30)];
  peerFailure=true;
  expect((await cron(request())).status).toBe(503);
  expect(stop.sort()).toEqual(["sbx_old","sbx_younger"]);
});
it("does not send an additional briefing from the secondary deployment",async()=>{
  vi.stubEnv("VERCEL_PROJECT_ID",secondary);
  const params=Promise.resolve({window:"standard"});
  expect((await briefing(request(),{params})).status).toBe(204);
  expect(send).not.toHaveBeenCalled();
  vi.stubEnv("VERCEL_PROJECT_ID",primary);
  expect((await briefing(request(),{params})).status).toBe(200);
  expect(send).toHaveBeenCalledOnce();
});
