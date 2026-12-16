import { afterEach, describe, expect, it, vi } from "vitest";
import { googleBookings, googleServiceEmail } from "./google-calendar";
import type { GoogleSettings } from "./google-bookings";

const mocks = vi.hoisted(() => ({
  oidcToken: vi.fn(async () => "vercel-identity"),
  identityPool: vi.fn(),
  jwt: vi.fn(),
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
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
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
  vi.clearAllMocks();
});

describe("Google Calendar credentials", () => {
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
