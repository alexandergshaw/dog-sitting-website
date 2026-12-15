import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type BookingRequest, beginCalendarEdit, claimApproval, declineRequest, finishApproval,
  finishCalendarEdit, queueRequest, stillApproving, stillCalendarEditing,
} from "./booking-requests";

const store = vi.hoisted(() => ({ value: undefined as unknown, revision: 0 }));
vi.mock("./admin-store", () => ({
  readAdminDocument: async (_path: string, fallback: unknown) => ({
    data: structuredClone(store.value ?? fallback), revision: String(store.revision),
  }),
  writeAdminDocument: async (_path: string, data: unknown, revision: string) => {
    if (revision !== String(store.revision)) return false;
    store.value = structuredClone(data);
    store.revision++;
    return true;
  },
}));

const day = "2026-12-15";
const calendarId = "website@example.com";
const booking = (number: number): BookingRequest => ({
  id: String(number), status: "pending", service: "daycare", email: `request${number}@example.com`,
  first: day, last: day, dogs: 1, createdAt: Date.now(),
});

beforeEach(() => {
  store.value = undefined;
  store.revision = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(day + "T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("private booking request queue", () => {
  it("keeps approval and daily quota while rejecting a different request", async () => {
    for (const number of [1, 2, 3, 4, 5]) expect(await queueRequest(booking(number), day, "test-source")).toBe("requested");
    const a = await claimApproval("1", calendarId);
    if (a.status !== "claimed") throw new Error("Expected request to be claimed");
    expect(await declineRequest("2")).toBe("declined");
    expect(await queueRequest(booking(6), day, "test-source")).toBe("queue-full");
    expect(await claimApproval("3", calendarId)).toEqual({ status: "approving" });
    expect(await finishApproval(a.attempt, "approved")).toBe(true);
    expect(await claimApproval("1", calendarId)).toEqual({ status: "already-approved" });
  });

  it("excludes calendar edits from approvals and recovers an expired attempt only for the original request", async () => {
    await queueRequest(booking(1), day, "source-a");
    await queueRequest(booking(2), day, "source-b");
    const edit = await beginCalendarEdit();
    if (!edit) throw new Error("Expected calendar edit lock");
    expect(await stillCalendarEditing(edit)).toBe(true);
    expect(await claimApproval("1", calendarId)).toEqual({ status: "approving" });
    expect(await finishCalendarEdit(edit)).toBe(true);
    const first = await claimApproval("1", calendarId);
    if (first.status !== "claimed") throw new Error("Expected booking approval lock");
    expect(await beginCalendarEdit()).toBeNull();
    vi.setSystemTime(Date.now() + 61_000);
    expect(await stillApproving(first.attempt)).toBe(false);
    expect(await claimApproval("2", calendarId)).toEqual({ status: "approving" });
    const retry = await claimApproval("1", "different@example.com");
    if (retry.status !== "claimed") throw new Error("Expected recovery");
    expect(retry.calendarId).toBe(calendarId);
    expect(await finishApproval(first.attempt, "approved")).toBe(false);
    expect(await finishApproval(retry.attempt, "approved")).toBe(true);
  });
});
