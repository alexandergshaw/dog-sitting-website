import { afterEach, describe, expect, it, vi } from "vitest";
import { googleBookings, googleServiceEmail, recentGoogleBookings, removeGoogleBooking, writeGoogleBooking, writeGoogleHandoffs, type CalendarBooking } from "./google-calendar";
import type { GoogleEvent, GoogleSettings } from "./google-bookings";

const mocks = vi.hoisted(() => ({
  oidcToken: vi.fn(async () => "vercel-identity"),
  identityPool: vi.fn(),
  jwt: vi.fn(),
  cached: vi.fn(),
}));

vi.mock("@vercel/oidc", () => ({ getVercelOidcToken: mocks.oidcToken }));
vi.mock("google-auth-library", () => ({
  IdentityPoolClient: class {
    constructor(options: unknown) { mocks.identityPool(options); }
    async getAccessToken() { return { token: "calendar-access-token" }; }
  },
  JWT: class {
    constructor(options: unknown) { mocks.jwt(options); }
  },
}));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => (...args: unknown[]) =>
    (mocks.cached.getMockImplementation() ?? fn)(...args),
}));
vi.mock("./admin-store", () => ({ readAdminDocument: vi.fn() }));

const email = "website@dog-calendar.iam.gserviceaccount.com";
const audience = "//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/vercel/providers/website";
const scope = "https://www.googleapis.com/auth/calendar.events";
const settings: GoogleSettings = {
  bookingCalendarId: "bookings@example.com",
  roverCalendarId: "",
  boardingText: "boarding",
  daycareText: "daycare",
  confirmedText: "",
  oneDogPerBooking: false,
};

function configure(audienceValue?: string, emailValue?: string, legacy?: string) {
  vi.stubEnv("DOG_DEN_GOOGLE_WORKLOAD_AUDIENCE", audienceValue);
  vi.stubEnv("DOG_DEN_GOOGLE_SERVICE_EMAIL", emailValue);
  vi.stubEnv("DOG_DEN_GOOGLE_SERVICE_ACCOUNT", legacy);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  mocks.cached.mockReset();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("public Google Calendar recovery", () => {
  const today = "2026-12-16";
  const now = Date.parse("2026-12-16T12:00:00Z");
  const recoveryEmail = "recovery@dog-calendar.iam.gserviceaccount.com";

  it("serves a verified snapshot within its freshness limit without querying Google again", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    vi.spyOn(Date, "now").mockReturnValue(now);
    const byDate = { "2026-12-16": { boarding: 2, daycare: 0 } };
    mocks.cached.mockResolvedValue({ verifiedAt: now - 180_000, byDate });
    await expect(recentGoogleBookings(settings, today)).resolves.toBe(byDate);
    expect(request).not.toHaveBeenCalled();
  });

  it.each(["expired", "old cached failure"])("reads Google in the same request for an %s", async kind => {
    configure(audience, recoveryEmail);
    vi.spyOn(Date, "now").mockReturnValue(now);
    mocks.cached.mockResolvedValue(kind === "expired" ? {
      verifiedAt: now - 180_001, byDate: { "2026-12-16": { boarding: 2, daycare: 0 } },
    } : null);
    const request = vi.fn(async () => Response.json({ accessRole: "writer", items: [] }));
    vi.stubGlobal("fetch", request);
    await expect(recentGoogleBookings(settings, today)).resolves.toEqual({});
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("discards an unverified snapshot on failure and can recover on the next request", async () => {
    configure(audience, recoveryEmail);
    vi.spyOn(Date, "now").mockReturnValue(now);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.cached.mockResolvedValue({ verifiedAt: now - 180_001, byDate: { "2026-12-16": { boarding: 2, daycare: 0 } } });
    const request = vi.fn()
      .mockResolvedValueOnce(new Response("private upstream detail", { status: 503 }))
      .mockResolvedValueOnce(Response.json({ accessRole: "writer", items: [] }));
    vi.stubGlobal("fetch", request);
    await expect(recentGoogleBookings(settings, today)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith("[booking availability]", "Google HTTP 503");
    await expect(recentGoogleBookings(settings, today)).resolves.toEqual({});
  });

  it("lets a cache miss throw before the framework could persist a failed result", async () => {
    configure(audience, recoveryEmail);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const request = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ accessRole: "writer", items: [] }));
    vi.stubGlobal("fetch", request);
    await expect(recentGoogleBookings(settings, today)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    await expect(recentGoogleBookings(settings, today)).resolves.toEqual({});
  });
});

describe("Google Calendar credentials", () => {
  it("queries bounded Google dates around a far-future stay and counts confirmed Rover occupancy", async () => {
    configure(audience, "future-calendar@example.iam.gserviceaccount.com");
    const request = vi.fn(async (input: string) => Response.json({ accessRole: "writer", items:
      input.includes("rover%40") ? [{ id: "future-dog", status: "confirmed", summary: "Poppy: 1 dog boarding",
        start: { date: "2040-02-28" }, end: { date: "2040-03-02" } }] : [] }));
    vi.stubGlobal("fetch", request);
    const calendars = { ...settings, roverCalendarId: "rover@example.com", oneDogPerBooking: true };
    const result = await googleBookings(calendars, "2040-02-29", "2040-03-01");
    expect(result.byDate["2040-02-29"]).toEqual([{ service: "boarding", dogs: 1 }]);
    const ranges = request.mock.calls.map(([url]) => new URL(url).searchParams);
    expect(ranges).toHaveLength(2);
    expect(ranges.every(params => params.get("timeMin")! >= "2039-10" && params.get("timeMax")! <= "2040-07")).toBe(true);
    await expect(googleBookings(calendars, "2026-12-16", "2040-03-01")).rejects.toThrow("Invalid Calendar availability range");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("uses the Vercel OIDC supplier and a Calendar-scoped service account token", async () => {
    configure(audience, email);
    const request = vi.fn(async () => Response.json({ accessRole: "writer", items: [] }));
    vi.stubGlobal("fetch", request);

    expect(googleServiceEmail()).toBe(email);
    const [options] = mocks.identityPool.mock.calls[0];
    expect(options).toMatchObject({
      audience,
      token_url: "https://sts.googleapis.com/v1/token",
      service_account_impersonation_url:
        "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" +
        encodeURIComponent(email) + ":generateAccessToken",
      scopes: [scope],
    });
    expect(mocks.oidcToken).not.toHaveBeenCalled();
    await expect(options.subject_token_supplier.getSubjectToken()).resolves.toBe("vercel-identity");
    expect(mocks.oidcToken).toHaveBeenCalledWith({ audience: "https:" + audience });
    await expect(googleBookings(settings, "2026-12-16")).resolves.toMatchObject({ byDate: {} });
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining("https://www.googleapis.com/calendar/v3/calendars/bookings%40example.com/events?"),
      expect.objectContaining({ headers: { Authorization: "Bearer calendar-access-token" } }),
    );
  });

  it("fails closed for incomplete or invalid federation settings and retains standalone JSON support", () => {
    const legacy = JSON.stringify({ type: "service_account", client_email: email, private_key: "fixture" });
    configure(audience, undefined, legacy);
    expect(googleServiceEmail()).toBeUndefined();
    configure("//other.example/projects/123/providers/vercel", email, legacy);
    expect(googleServiceEmail()).toBeUndefined();
    expect(mocks.jwt).not.toHaveBeenCalled();

    configure(undefined, undefined, legacy);
    expect(googleServiceEmail()).toBe(email);
    expect(mocks.jwt).toHaveBeenCalledWith({ email, key: "fixture", scopes: [scope] });
  });
});

describe("Google Calendar handoffs", () => {
  it.each(["daycare", "boarding", "weekly", "ongoing"] as const)("writes and updates two one-hour %s windows", async kind => {
    const service = kind === "boarding" ? "boarding" : "daycare";
    configure(audience, email);
    const events = new Map<string, GoogleEvent>();
    const writes = vi.fn();
    vi.stubGlobal("fetch", async (input: string, request: RequestInit) => {
      const url = new URL(input);
      const id = url.pathname.split("/").at(-1)!;
      if (request.method === "POST") {
        const event = JSON.parse(String(request.body)) as GoogleEvent;
        writes(event);
        expect(url.searchParams.get("sendUpdates")).toBe("none");
        events.set(event.id!, { ...event, etag: "fixture" });
        return Response.json(event);
      }
      if (request.method === "PATCH" || request.method === "DELETE") {
        expect(request.headers).toMatchObject({ "If-Match": "fixture" });
        expect(url.searchParams.get("sendUpdates")).toBe("none");
        if (request.method === "DELETE") {
          events.delete(id);
          return new Response(null, { status: 204 });
        }
        const changed = { ...events.get(id), ...JSON.parse(String(request.body)) } as GoogleEvent;
        events.set(id, changed);
        return Response.json(changed);
      }
      if (url.searchParams.has("timeMin")) return Response.json({ accessRole: "writer", items: [...events.values()] });
      if (url.searchParams.get("fields") === "accessRole") return Response.json({ accessRole: "writer" });
      const event = events.get(id);
      return event ? Response.json(event) : new Response(null, { status: 404 });
    });
    const booking = { id: "1234", service, first: "2026-12-16", last: kind === "weekly" ? "2027-01-06" : "2026-12-16",
      ...((kind === "weekly" || kind === "ongoing") && { visits: ["2026-12-16", "2026-12-23", "2027-01-06"] }),
      ...(kind === "ongoing" && { ongoing: [3] }), dogs: 1, details: {
      dogName: "Basil", weight: 12.5, crateTrained: false,
      dropoff: "2026-12-16T00:15", pickup: "2026-12-16T23:45",
    } } satisfies CalendarBooking;
    await writeGoogleHandoffs(settings.bookingCalendarId, booking);
    await writeGoogleHandoffs(settings.bookingCalendarId, booking);
    expect(writes).toHaveBeenCalledTimes(2);
    expect(events.get("dogden1234d")).toMatchObject({
      start: { dateTime: "2026-12-16T05:45:00Z", timeZone: "America/Chicago" },
      end: { dateTime: "2026-12-16T06:45:00Z", timeZone: "America/Chicago" },
    });
    expect(events.get("dogden1234p")).toMatchObject({
      start: { dateTime: "2026-12-17T05:15:00Z", timeZone: "America/Chicago" },
      end: { dateTime: "2026-12-17T06:15:00Z", timeZone: "America/Chicago" },
    });
    if (kind === "weekly") {
      expect(events.get("dogden1234d")?.recurrence).toEqual(["RDATE:20261223T054500Z,20270106T054500Z"]);
      expect(events.get("dogden1234p")?.recurrence).toEqual(["RDATE:20261224T051500Z,20270107T051500Z"]);
    }
    if (kind === "ongoing") {
      expect(events.get("dogden1234d")?.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=TU"]);
      expect(events.get("dogden1234p")?.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=WE"]);
      const saved = events.get("dogden1234p")!;
      events.set("dogden1234p", { ...saved, start: { ...saved.start, timeZone: "UTC" }, end: { ...saved.end, timeZone: "UTC" } });
      await expect(writeGoogleHandoffs(settings.bookingCalendarId, booking)).rejects.toThrow("no longer matches");
      events.set("dogden1234p", saved);
    }
    await expect(googleBookings(settings, "2026-12-16")).resolves.toMatchObject({ byDate: {} });
    const rescheduled = { ...booking, details: { ...booking.details, dropoff: "2026-12-16T01:00" } };
    await writeGoogleHandoffs(settings.bookingCalendarId, rescheduled, true);
    expect(events.get("dogden1234d")?.start?.dateTime).toBe("2026-12-16T06:30:00Z");
    await writeGoogleBooking(settings.bookingCalendarId, rescheduled);
    if (kind === "weekly") {
      expect(events.get("dogden1234")).toMatchObject({
        recurrence: ["RDATE;VALUE=DATE:20261223,20270106"],
        start: { timeZone: "America/Chicago" }, end: { date: "2026-12-17", timeZone: "America/Chicago" },
      });
      expect(events.get("dogden1234d")?.recurrence).toEqual(["RDATE:20261223T063000Z,20270106T063000Z"]);
    }
    if (kind === "ongoing") {
      expect(events.get("dogden1234")).toMatchObject({
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=WE"],
        start: { date: "2026-12-16", timeZone: "America/Chicago" },
        end: { date: "2026-12-17", timeZone: "America/Chicago" },
      });
      expect(events.get("dogden1234d")?.recurrence).toEqual(["RRULE:FREQ=WEEKLY;BYDAY=WE"]);
    }
    expect(events.size).toBe(3);
    await removeGoogleBooking(settings.bookingCalendarId, rescheduled);
    await removeGoogleBooking(settings.bookingCalendarId, rescheduled);
    expect(events.size).toBe(0);
  });
});
