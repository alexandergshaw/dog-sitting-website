import { afterEach, describe, expect, it, vi } from "vitest";
import nodemailer from "nodemailer";
import { ampPreviewUrl, ampResponseHeaders, bookingAmpEmail, fictionalBookingAvailability, pilotSender, ampPreviewIssuedAt } from "./booking-amp";

afterEach(() => vi.unstubAllEnvs());

describe("Gmail calendar pilot", () => {
  it("limits the signed URL to its request and rejects an expired URL", () => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    const now = Date.parse("2027-01-09T18:00:00Z");
    const url = new URL(ampPreviewUrl("sample", now)!);
    expect(ampPreviewIssuedAt("sample", url, now)).toBe(now);
    expect(ampPreviewIssuedAt("3c7d3f34-b826-4ea3-b7d3-6256ba76158e", url, now)).toBeNull();
    expect(ampPreviewIssuedAt("sample", url, now + 31 * 86_400_000)).toBeNull();
  });

  it("permits the real sender using supported AMP CORS requests", () => {
    const sender = pilotSender("Omaha Dog Den <booking@example.org>")!;
    const url = "https://omahadogden.com/api/booking-inbox-availability/sample";
    const request = new Request(url, { headers: { "AMP-Email-Sender": sender } });
    expect(ampResponseHeaders(request, sender)?.get("AMP-Email-Allow-Sender")).toBe(sender);
    expect(ampResponseHeaders(new Request(url, { headers: { "AMP-Email-Sender": "stranger@example.org" } }), sender)).toBeNull();
    expect(ampResponseHeaders(new Request(url), sender)).toBeNull();
    const old = new Request(url + "?__amp_source_origin=" + sender, { headers: { Origin: "https://mail.google.com" } });
    expect(ampResponseHeaders(old, sender)?.get("Access-Control-Allow-Origin")).toBe("https://mail.google.com");
  });

  it("keeps fictional dates stable while the preview refreshes and changes no bookings", () => {
    const sent = Date.parse("2027-01-09T18:00:00Z");
    const earlier = fictionalBookingAvailability(sent);
    const later = fictionalBookingAvailability(sent + 86_400_000, sent);
    expect(later?.groups).toEqual(earlier?.groups);
    expect(later?.checkedAt).toBeGreaterThan(earlier!.checkedAt);
  });

  it("generates real AMP MIME between plain text and HTML", async () => {
    const amp = bookingAmpEmail("Booking for <Milo>", "Daycare", "https://omahadogden.com/test?a=1&b=2",
      "https://omahadogden.com/admin");
    expect(amp).toContain("Booking for &lt;Milo&gt;");
    expect(amp).toContain("test?a=1&amp;b=2");
    expect(amp).toContain("background:#fcf6ec;color:#3e291d");
    expect(amp).toContain("background:#96471f;color:#fffaf2");
    expect(amp).toMatch(/h1\{[^}]*overflow-wrap:anywhere;word-break:break-word/);
    const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
    const info = await transport.sendMail({ from: "booking@example.org", to: "owner@example.org", subject: "Booking", amp,
      text: "Snapshot", html: "<p>Snapshot</p>" });
    const message = info.message.toString();
    expect(message).toContain("multipart/alternative");
    const plainIndex = message.indexOf("Content-Type: text/plain");
    const ampIndex = message.indexOf("Content-Type: text/x-amp-html");
    const htmlIndex = message.indexOf("Content-Type: text/html");
    expect(plainIndex).toBeGreaterThanOrEqual(0);
    expect(ampIndex).toBeGreaterThan(plainIndex);
    expect(htmlIndex).toBeGreaterThan(ampIndex);
  });
});
