import type { AlertOutcome } from "./booking-requests";

export type OwnerChannel = "email" | "text";
export type DeliveryAttempt = { outcome: AlertOutcome; providerId?: string };
export type DeliveryStatus = "Delivered" | "Failed" | "Accepted by provider" | "Waiting to retry" | "Delivery unconfirmed" | "Sending" | "Waiting";
type Destination = { emailTo: string; phone: string };

export function ownerDeliveryReady(channel: OwnerChannel) {
  return channel === "email" ? Boolean(process.env.RESEND_API_KEY && process.env.DOG_DEN_BOOKING_FROM) :
    /^AC[a-f0-9]{32}$/i.test(process.env.TWILIO_ACCOUNT_SID ?? "") &&
    /^MG[a-f0-9]{32}$/i.test(process.env.TWILIO_MESSAGING_SERVICE_SID ?? "") && Boolean(process.env.TWILIO_AUTH_TOKEN);
}

function twilioRequest() {
  const account = process.env.TWILIO_ACCOUNT_SID;
  const basic = Buffer.from(account + ":" + process.env.TWILIO_AUTH_TOKEN).toString("base64");
  return { url: "https://api.twilio.com/2010-04-01/Accounts/" + account + "/Messages",
    headers: { Authorization: "Basic " + basic } };
}

export function validOwnerDestination(channel: OwnerChannel, destination: Destination) {
  return channel === "email" ? destination.emailTo.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination.emailTo) :
    /^\+[1-9]\d{7,14}$/.test(destination.phone);
}

export async function sendOwnerMessage(
  channel: OwnerChannel, destination: Destination, message: { subject: string; text: string }, key: string,
): Promise<DeliveryAttempt> {
  if (!ownerDeliveryReady(channel) || !validOwnerDestination(channel, destination)) return { outcome: "failed" };
  const options = { method: "POST", signal: AbortSignal.timeout(4500), redirect: "error" as const };
  let response: Response;
  try {
    if (channel === "email") {
      response = await fetch("https://api.resend.com/emails", {
        ...options, headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json",
          "Idempotency-Key": key },
        body: JSON.stringify({ from: process.env.DOG_DEN_BOOKING_FROM, to: [destination.emailTo], ...message }),
      });
    } else {
      const twilio = twilioRequest();
      response = await fetch(twilio.url + ".json", {
        ...options, headers: twilio.headers,
        body: new URLSearchParams({ To: destination.phone, MessagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID!,
          Body: message.text }),
      });
    }
  } catch {
    return { outcome: "unconfirmed" };
  }

  if (response.ok) {
    const json = await response.json().catch(() => null);
    const id = channel === "email" ? json?.id : json?.sid;
    return { outcome: "sent", ...(typeof id === "string" && /^[\w-]{1,80}$/.test(id) ? { providerId: id } : {}) };
  }
  if (channel === "email" && response.status === 409) {
    const error = await response.json().catch(() => null);
    if (error?.name === "concurrent_idempotent_requests" || error?.code === "concurrent_idempotent_requests") return { outcome: "retry" };
  }
  return { outcome: response.status === 429 ? "retry" : response.status >= 500 ? "unconfirmed" : "failed" };
}

export async function ownerDeliveryStatus(channel: OwnerChannel, record: { outcome: AlertOutcome | "sending" | "reserved"; providerId?: string }): Promise<DeliveryStatus> {
  switch (record.outcome) {
    case "failed": return "Failed";
    case "retry": return "Waiting to retry";
    case "unconfirmed": return "Delivery unconfirmed";
    case "sending": return "Sending";
    case "reserved": return "Waiting";
  }
  const id = record.providerId;
  const resendKey = process.env.DOG_DEN_RESEND_STATUS_KEY;
  if (!id || !/^[\w-]{1,80}$/.test(id) || (channel === "email" ? !resendKey : !ownerDeliveryReady(channel))) {
    return "Accepted by provider";
  }
  try {
    const twilio = channel === "text" ? twilioRequest() : null;
    const response = await fetch(twilio ? twilio.url + "/" + encodeURIComponent(id) + ".json" : "https://api.resend.com/emails/" + encodeURIComponent(id), {
      headers: twilio?.headers ?? { Authorization: "Bearer " + resendKey }, cache: "no-store",
      signal: AbortSignal.timeout(2800), redirect: "error",
    });
    if (!response.ok) return "Accepted by provider";
    const data = await response.json();
    const status = twilio ? data.status : data.last_event;
    if (["delivered", "opened", "clicked", "read"].includes(status)) return "Delivered";
    if (["failed", "bounced", "undelivered", "canceled", "suppressed"].includes(status)) return "Failed";
  } catch {
    // Keep the known acceptance state if the provider status cannot be read.
  }
  return "Accepted by provider";
}
