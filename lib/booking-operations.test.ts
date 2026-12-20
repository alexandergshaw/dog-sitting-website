import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingExceptions, briefingIsDue, sendOwnerBriefing } from "./booking-operations";
import { claimOwnerTest, readOperations, recordAlertHeartbeat } from "./booking-operations-store";
import { ownerDeliveryStatus } from "./owner-delivery";
import type { ScheduleDay } from "./admin-schedule";

const { documents, readSchedule } = vi.hoisted(() => ({
  documents: new Map<string, { data: unknown; revision: number }>(), readSchedule: vi.fn(),
}));
vi.mock("./admin-store", () => ({
  readAdminDocument: async (path: string, fallback: unknown) => {
    const result = documents.get(path);
    return { data: structuredClone(result?.data ?? fallback), revision: String(result?.revision ?? "") };
  },
  writeAdminDocument: async (path: string, data: unknown, revision: string) => {
    const previous = documents.get(path);
    if (String(previous?.revision ?? "") !== revision) return false;
    documents.set(path, { data: structuredClone(data), revision: (previous?.revision ?? 0) + 1 });
    return true;
  },
}));
vi.mock("./admin-schedule-data", () => ({ readAdminSchedule: readSchedule }));
vi.mock("./site-content", () => ({ readCalendarCapacity: async () => ({ plans: {}, dailyDefault: null }) }));

const now = Date.parse("2027-01-04T13:05:00Z");
const day = "2027-01-04";
const stay = { id: "one", name: "Maple", dogs: 2, service: "daycare", source: "Website" } as const;
const agenda: ScheduleDay = { date: day, stays: [stay], handoffs: [{ id: "move", stay, kind: "dropoff" }] };

beforeEach(() => {
  documents.clear();
  readSchedule.mockReset();
  readSchedule.mockResolvedValue({ website: true, rover: {}, skippedRover: 0, requests: [], days: [agenda] });
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("DOG_DEN_BOOKING_FROM", "owner@example.invalid");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("booking operations", () => {
  it("uses the same Omaha morning in winter and summer", () => {
    expect(briefingIsDue(new Date("2027-01-04T12:30:00Z"))).toBe(false);
    expect(briefingIsDue(new Date("2027-01-04T13:59:00Z"))).toBe(true);
    expect(briefingIsDue(new Date("2027-07-04T12:30:00Z"))).toBe(true);
    expect(briefingIsDue(new Date("2027-07-04T13:00:00Z"))).toBe(false);
  });
  it("sends a single daily owner briefing when independent invocations overlap", async () => {
    const send = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => Response.json({ id: "accepted-fixture" }));
    vi.stubGlobal("fetch", send);
    const results = await Promise.all([sendOwnerBriefing(now), sendOwnerBriefing(now), sendOwnerBriefing(now)]);
    expect(results.sort()).toEqual(["already-handled", "already-handled", "sent"]);
    expect(send).toHaveBeenCalledTimes(1);
    const [, request] = send.mock.calls[0];
    expect(new Headers(request.headers).get("Idempotency-Key")).toBe("omaha-daily-briefing/" + day);
    expect(JSON.parse(String(request.body)).text).toContain("Maple");
    expect((await readOperations()).data.briefing).toMatchObject({ outcome: "sent", providerId: "accepted-fixture" });
  });
  it("skips a quiet day, pauses on request, and treats uncertain messages as uncertain", async () => {
    const send = vi.fn(async () => { throw new Error("response unavailable"); });
    vi.stubGlobal("fetch", send);
    readSchedule.mockResolvedValue({ website: true, rover: {}, skippedRover: 0, requests: [], days: [] });
    expect(await sendOwnerBriefing(now)).toBe("quiet-day");
    expect(send).not.toHaveBeenCalled();
    documents.clear();
    readSchedule.mockResolvedValue({ website: true, rover: {}, skippedRover: 0, requests: [], days: [agenda] });
    documents.set("calendar/alert-settings-v1.json", { data: { briefing: false }, revision: 1 });
    expect(await sendOwnerBriefing(now)).toBe("already-handled");
    expect(send).not.toHaveBeenCalled();
    documents.clear();
    expect(await sendOwnerBriefing(now)).toBe("unconfirmed");
    expect(await sendOwnerBriefing(now + 120_000)).toBe("already-handled");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("retains the last successful scheduler run and fences repeated tests", async () => {
    await recordAlertHeartbeat(true, now);
    await recordAlertHeartbeat(false, now + 1);
    await recordAlertHeartbeat(true, now - 1);
    expect((await readOperations()).data.heartbeat).toEqual({ at: now + 1, ok: false, lastSuccessAt: now });
    await recordAlertHeartbeat(false, now + 500_000);
    await recordAlertHeartbeat(true, now + 350_000);
    expect((await readOperations()).data.heartbeat).toEqual({ at: now + 500_000, ok: false, lastSuccessAt: now + 350_000 });
    const attempts = await Promise.all([claimOwnerTest("email", now), claimOwnerTest("email", now), claimOwnerTest("text", now)]);
    expect(attempts.filter(Boolean)).toHaveLength(2);
  });
  it("distinguishes a known conflict, an incomplete handoff, and a provider outage", () => {
    const result = bookingExceptions([], [agenda], { website: false, rover: true, roverUnread: 0, drives: false, capacity: false },
      { plans: {}, dailyDefault: { mode: "shared", shared: { capacity: 1, booked: 0 } } }, day, now);
    expect(result.map(issue => issue.id)).toEqual(["rover", day + "-handoffs", day + "-over"]);
  });
  it("reports provider acceptance until a delivery event can be read", async () => {
    vi.stubEnv("DOG_DEN_RESEND_STATUS_KEY", "");
    const lookup = vi.fn(async () => Response.json({ last_event: "delivered" }));
    vi.stubGlobal("fetch", lookup);
    const record = { outcome: "sent" as const, providerId: "accepted-fixture" };
    expect(await ownerDeliveryStatus("email", record)).toBe("Accepted by provider");
    expect(lookup).not.toHaveBeenCalled();
    vi.stubEnv("DOG_DEN_RESEND_STATUS_KEY", "status-fixture");
    expect(await ownerDeliveryStatus("email", record)).toBe("Delivered");
  });
});
