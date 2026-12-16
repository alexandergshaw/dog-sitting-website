import { describeLocalTime } from "./booking-details";
import { type BookingRequest, markOwnerNotified, readBookingRequests } from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { contactEmail } from "./site";

const retryWindow = 23 * 60 * 60 * 1000;

export async function retryPendingRequestEmails() {
  if (!process.env.RESEND_API_KEY || !process.env.DOG_DEN_BOOKING_FROM) return;
  const { data: { requests } } = await readBookingRequests();
  const threshold = Date.now() - retryWindow;
  const unsent = requests.filter(request => request.status === "pending" && request.details &&
    !request.ownerNotifiedAt && request.createdAt > threshold).slice(0, 3);
  await Promise.allSettled(unsent.map(notifyOwnerOfRequest));
}

export async function notifyOwnerOfRequest(request: BookingRequest) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DOG_DEN_BOOKING_FROM;
  if (!key || !from || request.ownerNotifiedAt || request.status !== "pending" ||
    !request.details || Date.now() - request.createdAt >= retryWindow) return;

  const { details } = request;
  const text = [
    "A booking request is ready for your review.",
    "",
    "Service: " + serviceLabel[request.service],
    "Dog: " + details.dogName,
    "Weight: " + details.weight + " lb",
    "Crate-trained: " + (details.crateTrained ? "Yes" : "No"),
    "Drop-off: " + describeLocalTime(details.dropoff) + " Omaha time",
    "Pickup: " + describeLocalTime(details.pickup) + " Omaha time",
    "Reply email: " + request.email,
    "",
    "https://omahadogden.com/admin?section=bookings",
  ].join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "omaha-booking-request/" + request.id,
    },
    body: JSON.stringify({
      from, to: [process.env.DOG_DEN_BOOKING_TO || contactEmail],
      reply_to: request.email, subject: "New Omaha Dog Den booking request", text,
    }),
    signal: AbortSignal.timeout(4500),
    redirect: "error",
  });
  if (response.ok) await markOwnerNotified(request.id);
}
