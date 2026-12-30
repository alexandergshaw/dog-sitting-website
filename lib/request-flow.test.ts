import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "../app/request-actions";
import { getSiteContent, calendarDefaultPath, calendarPath } from "./site-content";
import { readBookingRequests } from "./booking-requests";
import { bookingReference } from "./booking-channels";

const fixture = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  reads: new Set<string>(),
  after: [] as Array<() => Promise<void>>,
  notify: vi.fn(),
  google: vi.fn(),
  canSave: true,
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => fixture.after.push(task) }));
vi.mock("./booking-notification", () => ({ notifyOwnerOfRequest: fixture.notify }));
vi.mock("./google-calendar", () => ({ readGoogleSettings: fixture.google }));
vi.mock("./admin-store", () => ({
  storageConfigured: () => true,
  readAdminDocument: async (path: string, fallback: unknown) => {
    fixture.reads.add(path);
    return { data: structuredClone(fixture.store.get(path) ?? fallback), revision: "test" };
  },
  writeAdminDocument: async (path: string, data: unknown) => {
    if (fixture.canSave) fixture.store.set(path, structuredClone(data));
    return fixture.canSave;
  },
}));

function request() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    first: "2035-05-01", duration: "1", service: "daycare", channel: "text",
    email: "guest@example.invalid", dogName: "June", dogWeight: "12", crateTrained: "yes",
    dropoffTime: "08:30", pickupTime: "17:15",
  })) form.set(key, value);
  return form;
}

describe("request before private review", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2035-04-01T12:00:00Z"));
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "local-test-only");
    vi.stubEnv("VERCEL", "0");
    fixture.google.mockRejectedValue(new Error("Calendar offline"));
    fixture.notify.mockRejectedValue(new Error("Email offline"));
    fixture.canSave = true;
    fixture.store.clear();
    fixture.store.set(calendarDefaultPath, { mode: "shared", shared: { capacity: 0, booked: 0 } });
    fixture.reads.clear();
    fixture.after.length = 0;
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("serves only guest content and publishes no calendar lookup action", async () => {
    expect(Object.keys(await getSiteContent()).sort()).toEqual(["hours", "photos", "rates", "reviews", "today"]);
    expect(Object.keys(actions)).toEqual(["requestBooking"]);
    expect(fixture.reads.has(calendarPath) || fixture.reads.has(calendarDefaultPath)).toBe(false);
    expect(fixture.google).not.toHaveBeenCalled();
  });

  it("saves before owner notification, keeps the receipt through outages and deduplicates retries", async () => {
    const result = await actions.requestBooking("", request());
    const { data } = await readBookingRequests();
    expect(data.requests).toHaveLength(1);
    const saved = data.requests[0];
    expect(saved).toMatchObject({ status: "pending", first: "2035-05-01", channel: "text" });
    const reference = bookingReference(saved.id);
    expect(result).toEqual({ status: "requested", reference });
    expect(fixture.google).not.toHaveBeenCalled();
    expect(fixture.reads.has(calendarPath) || fixture.reads.has(calendarDefaultPath)).toBe(false);
    expect(fixture.notify).not.toHaveBeenCalled();
    expect(fixture.after).toHaveLength(1);
    await fixture.after[0]();
    expect(fixture.notify).toHaveBeenCalledWith(saved);
    expect(await actions.requestBooking("", request())).toEqual({ status: "already-requested", reference });
    expect((await readBookingRequests()).data.requests).toEqual([saved]);
  });

  it("preserves input and booking-hour validation without consulting availability", async () => {
    const form = request();
    form.set("dropoffTime", "06:15");
    expect(await actions.requestBooking("", form)).toEqual({ status: "hours-changed" });
    form.set("email", "");
    expect(await actions.requestBooking("", form)).toEqual({ status: "invalid" });
    expect(fixture.after).toHaveLength(0);
    expect(fixture.google).not.toHaveBeenCalled();
    expect((await readBookingRequests()).data.requests).toHaveLength(0);
  });

  it("never issues a receipt or notifies the owner if storage fails", async () => {
    fixture.canSave = false;
    expect(await actions.requestBooking("", request())).toEqual({ status: "unavailable" });
    expect(fixture.after).toHaveLength(0);
    expect((await readBookingRequests()).data.requests).toHaveLength(0);
  });
});
