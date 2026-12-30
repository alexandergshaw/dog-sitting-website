import { emailColors as colors } from "./booking-email-colors";
import { createHmac, timingSafeEqual } from "node:crypto";
import { omahaToday } from "./availability";
import { bookingAvailability, type BookingAvailability } from "./booking-availability";
import { shiftDay } from "./google-bookings";
import { siteUrl } from "./site";

const sampleId = "sample";
const tokenLifetime = 31 * 24 * 60 * 60;
const mimeSender = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

export function productionGmailPilot() {
  return process.env.VERCEL_ENV === "production";
}

export function pilotSender(from = process.env.DOG_DEN_BOOKING_FROM ?? "") {
  const address = (from.match(/<([^<>]+)>\s*$/)?.[1] ?? from).trim().toLowerCase();
  return mimeSender.test(address) ? address : null;
}

function signature(id: string, expires: number) {
  const key = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update("booking-gmail-preview/v1:" + id + ":" + expires).digest("base64url");
}

export function ampPreviewUrl(id: string, now = Date.now()) {
  const expires = Math.floor(now / 1000) + tokenLifetime;
  const token = signature(id, expires);
  return token ? siteUrl + "/api/booking-inbox-availability/" + id + "?expires=" + expires + "&key=" + token : null;
}

export function ampPreviewIssuedAt(id: string, url: URL, now = Date.now()) {
  if (id !== sampleId) return null;
  const expiration = url.searchParams.get("expires") ?? "";
  const token = url.searchParams.get("key") ?? "";
  if (!/^\d{10}$/.test(expiration) || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const expires = Number(expiration);
  if (expires <= Math.floor(now / 1000)) return null;
  const expected = signature(id, expires);
  if (!expected || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return null;
  return (expires - tokenLifetime) * 1000;
}

export function ampResponseHeaders(request: Request, sender: string) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow" });
  const emailSender = request.headers.get("AMP-Email-Sender");
  if (emailSender !== null) {
    if (emailSender !== sender) return null;
    headers.set("AMP-Email-Allow-Sender", sender);
    headers.set("Vary", "AMP-Email-Sender");
    return headers;
  }
  if (request.headers.get("Origin") !== "https://mail.google.com" ||
    new URL(request.url).searchParams.get("__amp_source_origin") !== sender) return null;
  headers.set("Access-Control-Allow-Origin", "https://mail.google.com");
  headers.set("AMP-Access-Control-Allow-Source-Origin", sender);
  headers.set("Access-Control-Expose-Headers", "AMP-Access-Control-Allow-Source-Origin");
  headers.set("Vary", "Origin, AMP-Email-Sender");
  return headers;
}

export function fictionalBookingAvailability(now = Date.now(), createdAt = now): BookingAvailability {
  const today = omahaToday(new Date(now));
  const created = omahaToday(new Date(createdAt));
  const nextFriday = (5 - new Date(created + "T12:00:00Z").getUTCDay() + 7) % 7;
  const [first, second, last] = [35, 42, 49].map(days => shiftDay(created, days + nextFriday));
  return bookingAvailability({ first, last, visits: [first, second, last], dogs: 2, service: "daycare" },
    today, { [first]: { daycare: 3 }, [second]: { daycare: 1 }, [last]: { daycare: 2 } }, now);
}

export function bookingAmpEmail(title: string, preview: string, url: string, reviewUrl: string) {
  return `<!doctype html>
<html amp4email data-css-strict lang="en">
<head>
<meta charset="utf-8">
<script async src="https://cdn.ampproject.org/v0.js"></script>
<script async custom-element="amp-list" src="https://cdn.ampproject.org/v0/amp-list-0.1.js"></script>
<script async custom-template="amp-mustache" src="https://cdn.ampproject.org/v0/amp-mustache-0.2.js"></script>
<style amp4email-boilerplate>body{visibility:hidden}</style>
<style amp-custom>
body{margin:0;background:${colors.paper};color:${colors.ink};font-family:Arial,sans-serif}
main{margin:16px auto;padding:22px;max-width:550px;background:${colors.card}}
h1{font-family:Georgia,serif;font-size:28px;margin:18px 0 10px;overflow-wrap:anywhere;word-break:break-word}
h2{font-size:18px}
p,li{font-size:16px;line-height:1.5}
ul{padding-left:20px}
a{display:inline-block;background:${colors.accent};color:${colors.onAccent};padding:12px 18px;font-weight:bold}
</style>
</head>
<body><main>
<strong>Omaha Dog Den</strong>
<h1>${escapeAmp(title)}</h1>
<p>${escapeAmp(preview)}</p>
<h2>Current Availability</h2>
<amp-list width="auto" height="180" layout="fixed-height" src="${escapeAmp(url)}">
  <template type="amp-mustache"><p>{{caption}}</p><ul>{{#rows}}<li><strong>{{dates}}</strong> · {{spots}} · {{fit}}</li>{{/rows}}</ul></template>
  <div placeholder>Checking current availability…</div>
  <div fallback>Live availability couldn’t be loaded. Open Admin to check the full request.</div>
</amp-list>
<a href="${escapeAmp(reviewUrl)}">Open Booking Admin</a>
</main></body></html>`;
}

function escapeAmp(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
