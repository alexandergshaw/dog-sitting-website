import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/api/owner-alerts/route";
import { alertSettingsFromForm, alertSettingsPath, sendDueOwnerAlerts } from "./owner-alerts";
import { type BookingRequest, beginOwnerAlertSend, claimBookingChange, claimOwnerAlert, finishOwnerAlert } from "./booking-requests";

const documents = vi.hoisted(() => new Map<string, { data: unknown; revision: string }>());
vi.mock("./admin-store", () => ({
  readAdminDocument: async (path: string, fallback: unknown) =>
    structuredClone(documents.get(path) ?? { data: fallback, revision: "" }),
  writeAdminDocument: async (path: string, data: unknown, revision: string) => {
    const saved = documents.get(path);
    if ((saved?.revision ?? "") !== revision) return false;
    documents.set(path, { data: structuredClone(data), revision: String(Number(revision) + 1) });
    return true;
  },
}));

const path = "calendar/booking-requests-v1.json";
const settings = { email: true, text: true, emailTo: "notice@example.invalid", phone: "+14025550100", leadMinutes: 60 };
const request: BookingRequest = {
  id: "fixture", service: "daycare", status: "approved", first: "2027-01-02", last: "2027-01-02",
  dogs: 1, email: "visitor@example.invalid", createdAt: 0,
  details: { dogName: "Basil", weight: 12, crateTrained: true, dropoff: "2027-01-02T09:00", pickup: "2027-01-02T17:00" },
};

beforeEach(() => {
  documents.clear();
  documents.set(alertSettingsPath, { data: settings, revision: "1" });
  documents.set(path, { data: { requests: [request] }, revision: "1" });
  vi.stubEnv("RESEND_API_KEY", "resend-fixture");
  vi.stubEnv("DOG_DEN_BOOKING_FROM", "owner@example.invalid");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "twilio-fixture");
  vi.stubEnv("TWILIO_ACCOUNT_SID", "AC" + "1".repeat(32));
  vi.stubEnv("TWILIO_MESSAGING_SERVICE_SID", "MG" + "2".repeat(32));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("owner booking reminders", () => {
  it("uses the upcoming daycare visit time and deduplicates independently for each date", async () => {
    const send = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => Response.json({ id: "fixture" }));
    vi.stubGlobal("fetch", send);
    documents.set(alertSettingsPath, { data: { ...settings, text: false }, revision: "2" });
    documents.set(path, { data: { requests: [{
      ...request, last: "2027-01-09", visits: ["2027-01-02", "2027-01-09"],
    }] }, revision: "2" });
    const first = Date.parse("2027-01-02T14:00Z");
    const second = Date.parse("2027-01-09T14:00Z");
    expect((await sendDueOwnerAlerts(first)).sent).toBe(1);
    expect((await sendDueOwnerAlerts(second)).sent).toBe(1);
    expect((await sendDueOwnerAlerts(second + 60_000)).sent).toBe(0);
    expect(JSON.parse(String(send.mock.calls[1][1].body)).text).toContain("Jan 9");
  });

  it("honors Omaha time, both selected channels, and one send per channel", async () => {
    const send = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => Response.json({ id: "fixture" }));
    vi.stubGlobal("fetch", send);
    expect(await sendDueOwnerAlerts(Date.parse("2027-01-02T13:59:00Z"))).toMatchObject({ sent: 0 });
    const now = Date.parse("2027-01-02T14:00:00Z");
    expect(await sendDueOwnerAlerts(now)).toEqual({ sent: 2, unconfirmed: 0, configured: 2 });
    expect(await sendDueOwnerAlerts(now + 60_000)).toMatchObject({ sent: 0 });
    expect(send.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(["api.resend.com", "api.twilio.com"]);
    const sms = send.mock.calls[1][1].body as URLSearchParams;
    expect(sms.get("To")).toBe(settings.phone);
    expect(sms.get("Body")).toContain("Basil");
  });

  it("discards old reminder times after a reschedule and suppresses cancelled requests", async () => {
    const send = vi.fn(async () => Response.json({ id: "fixture" }));
    vi.stubGlobal("fetch", send);
    const changed = { ...request, details: { ...request.details, dropoff: "2027-01-02T11:00" } };
    documents.set(path, { data: { requests: [changed, { ...request, id: "cancelled", status: "cancelled" }] }, revision: "1" });
    expect(await sendDueOwnerAlerts(Date.parse("2027-01-02T14:00:00Z"))).toMatchObject({ sent: 0 });
    documents.set(alertSettingsPath, { data: { ...settings, text: false }, revision: "2" });
    expect(await sendDueOwnerAlerts(Date.parse("2027-01-02T16:00:00Z"))).toEqual({ sent: 1, unconfirmed: 0, configured: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("accepts neither channel and protects the scheduled endpoint before sending", async () => {
    const form = new FormData();
    form.set("leadMinutes", "60");
    expect(alertSettingsFromForm(form)).toMatchObject({ email: false, text: false, leadMinutes: 60 });
    form.set("textAlerts", "on");
    form.set("phone", "555");
    expect(alertSettingsFromForm(form)).toBeNull();
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    vi.stubEnv("DOG_DEN_ALERT_JOB_SECRET", "a".repeat(32));
    const response = await GET(new Request("https://example.invalid/api/owner-alerts", {
      headers: { Authorization: "Bearer " + "b".repeat(32) },
    }));
    expect(response.status).toBe(401);
    expect(send).not.toHaveBeenCalled();
  });

  it("fences a cancellation during a send, retries an uncertain email, and never retries uncertain SMS", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2027-01-02T14:00:00Z");
    vi.setSystemTime(now);
    const dropoff = request.details!.dropoff;
    for (const channel of ["email", "text"]) {
      const key = channel + ":" + dropoff;
      const claim = await claimOwnerAlert(request.id, dropoff, key);
      expect(claim).toBeTruthy();
      expect(await beginOwnerAlertSend(request.id, dropoff, claim!.attempt)).toBe(true);
      expect(await claimBookingChange(request.id, "bookings@example.com", null)).toMatchObject({ status: "busy" });
      await finishOwnerAlert(request.id, claim!.attempt, "unconfirmed");
    }
    vi.setSystemTime(now + 61_000);
    const send = vi.fn(async () => Response.json({ id: "fixture" }));
    vi.stubGlobal("fetch", send);
    expect(await sendDueOwnerAlerts(now + 61_000)).toMatchObject({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("https://api.resend.com/emails", expect.anything());
    expect(await claimBookingChange(request.id, "bookings@example.com", null)).toMatchObject({ status: "claimed" });
  });
});
