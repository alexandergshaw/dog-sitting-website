import { createHash } from "node:crypto";
import { readAdminDocument } from "./admin-store";
import { omahaToday } from "./availability";
import { bookingDogNames, describeLocalTime, omahaTimestamp } from "./booking-details";
import {
  type BookingRequest, alertCanRun, beginOwnerAlertSend, bookingDropoffs, claimOwnerAlert, finishOwnerAlert, readBookingRequests,
} from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { contactEmail } from "./site";
import { ownerDeliveryReady, sendOwnerMessage, type DeliveryAttempt, type OwnerChannel } from "./owner-delivery";

type Settings = { email: boolean; text: boolean; emailTo: string; phone: string; leadMinutes: number; briefing?: boolean };
const defaults: Settings = { email: false, text: false, emailTo: contactEmail, phone: "", leadMinutes: 60 };
export const alertSettingsPath = "calendar/alert-settings-v1.json";

export function readAlertSettings() {
  return readAdminDocument(alertSettingsPath, defaults);
}

export function alertSettingsFromForm(form: FormData): Settings | null {
  const email = form.get("emailAlerts") === "on";
  const text = form.get("textAlerts") === "on";
  const briefing = form.get("briefing") === "on";
  const emailTo = String(form.get("emailTo") ?? "").trim();
  const phone = String(form.get("phone") ?? "").trim();
  const advance = String(form.get("leadMinutes") ?? "");
  const leadMinutes = /^\d{1,5}$/.test(advance) ? Number(advance) : NaN;
  if (!(leadMinutes >= 1 && leadMinutes <= 43_200) ||
    ((email || briefing) && (emailTo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTo))) ||
    (text && !/^\+[1-9]\d{7,14}$/.test(phone))) return null;
  return { email, text, emailTo: emailTo || contactEmail, phone, leadMinutes, briefing };
}

export function configuredChannels(settings: Settings): OwnerChannel[] {
  const channels: OwnerChannel[] = [];
  if (settings.email && ownerDeliveryReady("email")) channels.push("email");
  if (settings.text && ownerDeliveryReady("text")) channels.push("text");
  return channels;
}

function dueAlerts(settings: Settings, requests: BookingRequest[], now: number, channels: OwnerChannel[]) {
  const first = omahaToday(new Date(now));
  const last = omahaToday(new Date(now + settings.leadMinutes * 60_000));
  return requests.flatMap(request => {
    if (request.status !== "approved" || !request.details) return [];
    return bookingDropoffs(request, first, last).flatMap(dropoff => {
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

function deliverAlert(settings: Settings, request: BookingRequest, dropoff: string, channel: OwnerChannel, key: string) {
  const names = bookingDogNames(request.details!);
  const party = channel === "text" && names.length > 90 ? request.dogs + " dogs" : names;
  const text = serviceLabel[request.service] + " drop-off for " + party + " is " +
    describeLocalTime(dropoff) + " Omaha time. https://omahadogden.com/admin?section=bookings";
  const idempotency = createHash("sha256").update(request.id + ":" + key).digest("hex");
  return sendOwnerMessage(channel, settings, { subject: "Upcoming Omaha Dog Den booking", text },
    "omaha-owner-reminder/" + idempotency);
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
    const result: DeliveryAttempt = now + Date.now() - startedAt >= start || !claim.request.details ? { outcome: "failed" } :
      await deliverAlert(settings, claim.request, dropoff, channel, key).catch(() => ({ outcome: "unconfirmed" }));
    await finishOwnerAlert(id, claim.attempt, result.outcome, result.providerId);
    if (result.outcome === "sent") sent++;
    else unconfirmed++;
  }
  return { sent, unconfirmed, configured: channels.length };
}
