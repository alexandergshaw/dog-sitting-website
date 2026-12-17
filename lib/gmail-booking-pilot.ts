import nodemailer from "nodemailer";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import { ampPreviewUrl, bookingAmpEmail, fictionalBookingAvailability, pilotSender, productionGmailPilot } from "./booking-amp";
import { availabilityCopy } from "./booking-availability";
import { bookingEmail } from "./booking-email-template";
import { contactEmail, siteUrl } from "./site";

const registrationInbox = "ampforemail.whitelisting@gmail.com";
const pilotPath = "calendar/gmail-pilot-v1.json";
type Destination = "inbox" | "google";
type PilotRuns = Partial<Record<Destination, { startedAt: number; accepted?: boolean }>>;

export function readGmailPilotRuns() {
  return readAdminDocument<PilotRuns>(pilotPath, {});
}

export function gmailPilotConfigured() {
  return productionGmailPilot() && Boolean(process.env.RESEND_API_KEY && pilotSender() && ampPreviewUrl("sample"));
}

export async function sendGmailPilot(destination: Destination, rendered: boolean) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  const sender = pilotSender(from);
  const now = Date.now();
  const url = ampPreviewUrl("sample", now);
  if (!productionGmailPilot() || !key || !from || !sender || !url) return "gmail-unavailable";

  const { data, revision } = await readGmailPilotRuns();
  const previous = data[destination];
  if (previous?.accepted) return "gmail-already-sent";
  if (previous && now - previous.startedAt < 10 * 60_000) return "gmail-delivery-unconfirmed";
  if (destination === "google" && (!data.inbox?.accepted || !rendered)) return "gmail-test-first";

  const next = { ...data, [destination]: { startedAt: now } };
  if (!await writeAdminDocument(pilotPath, next, revision)) return "gmail-delivery-unconfirmed";
  const title = "Booking Request for Milo and George";
  const preview = "Doggy Daycare · Three Friday visits requested";
  const reviewUrl = siteUrl + "/admin?section=bookings";
  const calendar = availabilityCopy(fictionalBookingAvailability(now), 2);
  const { html, text } = bookingEmail({
    title, preview,
    blocks: [
      { heading: "Requested Handoffs", lines: ["Drop-off each visit · 8:30–9:30 AM", "Pickup each visit · 4:30–5:30 PM", "All times are Omaha time."] },
      { heading: "Availability for Two Dogs", lines: [calendar.caption, ...calendar.rows.map(row => row.dates + " · " + row.spots + " · " + row.fit)] },
    ],
    action: { label: "Review Request and Live Availability", url: reviewUrl },
  });
  const transport = nodemailer.createTransport({
    host: "smtp.resend.com", port: 465, secure: true, auth: { user: "resend", pass: key },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
  });
  try {
    const info = await transport.sendMail({
      from,
      to: destination === "google" ? registrationInbox : process.env.DOG_DEN_BOOKING_TO || contactEmail,
      subject: "New Booking Request · Weekly Doggy Daycare",
      html,
      text,
      amp: bookingAmpEmail(title, preview, url, reviewUrl),
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (!info.accepted.length) return "gmail-delivery-unconfirmed";
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = await readGmailPilotRuns();
      if (latest.data[destination]?.startedAt !== now) break;
      if (await writeAdminDocument(pilotPath, { ...latest.data, [destination]: { startedAt: now, accepted: true } }, latest.revision)) {
        return "gmail-sent";
      }
    }
    return "gmail-delivery-unconfirmed";
  } catch {
    return "gmail-delivery-unconfirmed";
  }
}
