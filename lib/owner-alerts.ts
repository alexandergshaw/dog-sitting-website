import { createHash } from "node:crypto";
import { readAdminDocument } from "./admin-store";
import { bookingDogNames, describeLocalTime, omahaTimestamp } from "./booking-details";
import {
  type AlertOutcome, type BookingRequest, alertCanRun, beginOwnerAlertSend, bookingDropoffs, claimOwnerAlert, finishOwnerAlert, readBookingRequests,
} from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { contactEmail } from "./site";

type Channel = "email" | "text";
type Settings = { email: boolean; text: boolean; emailTo: string; phone: string; leadMinutes: number };
const defaults: Settings = { email: false, text: false, emailTo: contactEmail, phone: "", leadMinutes: 60 };
export const alertSettingsPath = "calendar/alert-settings-v1.json";

export function readAlertSettings() {
  return readAdminDocument(alertSettingsPath, defaults);
}

export function alertSettingsFromForm(form: FormData): Settings | null {
  const email = form.get("emailAlerts") === "on";
  const text = form.get("textAlerts") === "on";
  const emailTo = String(form.get("emailTo") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();
  const advance = String(form.get("leadMinutes") ?? "");
  const leadMinutes = /^\d{1,5}$/.test(advance) ? Number(advance) : NaN;
  if (!(leadMinutes >= 1 && leadMinutes <= 43_200) ||
    (email && (emailTo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTo))) ||
    (text && !/^\+[1-9]\d{7,14}$/.test(phone))) return null;
  return { email, text, emailTo: emailTo || contactEmail, phone, leadMinutes };
}

export function configuredChannels(settings: Settings): Channel[] {
  const channels: Channel[] = [];
  if (settings.email && process.env.RESEND_API_KEY && process.env.DOG_DEN_BOOKING_FROM) channels.push("email");
  if (settings.text && /^AC[a-f0-9]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID ?? "") &&
      /^MG[a-f0-9]{32}$/i.test(process.env.TWILIO_MESSAGING_SERVICE_SID ?? "") && process.env.TWILIO_AUTH_TOKEN) channels.push("text");
  return channels;
}

function dueAlerts(settings: Settings, requests: BookingRequest[], now: number, channels: Channel[]) {
  return requests.flatMap(request => {
    if (request.status !== "approved" || !request.details) return [];
    return bookingDropoffs(request).flatMap(dropoff => {
      const start = omahaTimestamp(dropoff);
      if (now < start - settings.leadMinutes * 60_000 || now >= start) return [];
      return channels.flatMap(channel => {
        const key = channel + ":" + dropoff;
        if (!alertCanRun(request, key)) return [];
        return [{ id: request.id, dropoff, channel, key, start }];
      });
    });
  }).sort((a, b) => a.start - b.start).slice(0, 6);
}

function providerOutcome(response: Response): AlertOutcome {
  if (response.ok) return "sent";
  if (response.status === 429) return "retry";
  return response.status >= 500 ? "unconfirmed" : "failed";
}

async function deliverAlert(settings: Settings, request: BookingRequest, dropoff: string, channel: Channel, key: string): Promise<AlertOutcome> {
  if (!request.details) return "failed";
  const names = bookingDogNames(request.details);
  const party = channel === "text" && names.length > 90 ? `${request.dogs} dogs` : names;
  const text = serviceLabel[request.service] + " drop-off for " + party + " is " +
    describeLocalTime(dropoff) + " Omaha time. https://omahadogden.com/admin?section=bookings";
  const signal = AbortSignal.timeout(4500);
  if (channel === "email") {
    const idempotency = createHash("sha256").update(request.id + ":" + key).digest("hex");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", signal, redirect: "error",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json",
        "Idempotency-Key": "omaha-owner-reminder/" + idempotency },
      body: JSON.stringify({ from: process.env.DOG_DEN_BOOKING_FROM, to: [settings.emailTo],
        subject: "Upcoming Omaha Dog Den booking", text }),
    });
    if (response.status === 409) {
      const error = await response.json().catch(() => null);
      if (error?.name === "concurrent_idempotent_requests" || error?.code === "concurrent_idempotent_requests") {
        return "retry";
      }
    }
    return providerOutcome(response);
  }

  const account = process.env.TWILIO_ACCOUNT_SID;
  const password = process.env.TWILIO_AUTH_TOKEN;
  const service = process.env.TWILIO_MESSAGING_SERVICE_SID;
  if (!account || !password || !service) return "failed";
  const basic = Buffer.from(account + ":" + password).toString("base64");
  const response = await fetch("https://api.twilio.com/2010-04-01/Accounts/" + account + "/Messages.json", {
    method: "POST", signal, redirect: "error", headers: { Authorization: "Basic " + basic },
    body: new URLSearchParams({ To: settings.phone, MessagingServiceSid: service, Body: text }),
  });
  return providerOutcome(response);
}

export async function sendDueOwnerAlerts(now = Date.now()) {
  const startedAt = Date.now();
  const [{ data: settings }, { data: queue }] = await Promise.all([readAlertSettings(), readBookingRequests()]);
  const channels = configuredChannels(settings);
  const due = dueAlerts(settings, queue.requests, now, channels);
  // A lost SMS response cannot safely be retried as a new message.
  let sent = 0;
  let unconfirmed = 0;
  const deadline = startedAt + 40_000;
  for (const { id, dropoff, channel, key, start } of due) {
    if (Date.now() >= deadline) break;
    if (now + Date.now() - startedAt >= start) continue;
    const claim = await claimOwnerAlert(id, dropoff, key);
    if (!claim || !await beginOwnerAlertSend(id, dropoff, claim.attempt)) continue;
    const outcome = now + Date.now() - startedAt >= start ? "failed" :
      await deliverAlert(settings, claim.request, dropoff, channel, key).catch(() => "unconfirmed" as const);
    await finishOwnerAlert(id, claim.attempt, outcome);
    if (outcome === "sent") sent++;
    else unconfirmed++;
  }
  return { sent, unconfirmed, configured: channels.length };
}
