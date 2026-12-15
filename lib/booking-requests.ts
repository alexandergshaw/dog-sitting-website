import { randomUUID } from "node:crypto";
import { datesInRange, lastPublicDay, maxCapacity, type DailySlots } from "./availability";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import type { CalendarBooking } from "./google-calendar";

export type BookingRequest = CalendarBooking & {
  email: string;
  createdAt: number;
  status: "pending" | "approved" | "declined";
};

type Queue = {
  requests: BookingRequest[];
  approval?: { id: string; calendarId: string; attempt: string; expires: number };
  edit?: { attempt: string; expires: number };
  quota?: { day: string; sources: Record<string, number> };
};
const queuePath = "calendar/booking-requests-v1.json";
const queueLimit = 100;
const approvalMs = 60_000;

export function readBookingRequests() {
  return readAdminDocument<Queue>(queuePath, { requests: [] });
}

export function requestFromForm(form: FormData, today: string): BookingRequest | null {
  const service = form.get("service");
  const first = String(form.get("first") ?? "");
  const last = String(form.get("last") || first);
  const days = datesInRange(first, last, today);
  const dogsValue = String(form.get("dogs") ?? "");
  const dogs = /^\d{1,3}$/.test(dogsValue) ? Number(dogsValue) : NaN;
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if ((service !== "daycare" && service !== "boarding") || days.length === 0 ||
      last > lastPublicDay(today) || !(dogs >= 1 && dogs <= maxCapacity) ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return { id: randomUUID(), service, first, last, dogs, email, status: "pending", createdAt: Date.now() };
}

export function hasCapacity(booking: CalendarBooking, today: string, slots: Record<string, DailySlots>) {
  const days = datesInRange(booking.first, booking.last, today);
  return days.length > 0 && days.every((date) => {
    const entry = slots[date];
    if (!entry) return false;
    const open = "shared" in entry ? entry.shared : entry[booking.service];
    return open !== undefined && open >= booking.dogs;
  });
}

async function editQueue<T>(update: (queue: Queue) => { next: Queue; value: T } | { value: T }): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, revision } = await readBookingRequests();
    const result = update(data);
    if (!("next" in result) || await writeAdminDocument(queuePath, result.next, revision)) return result.value;
  }
  throw new Error("Booking queue changed");
}

export function queueRequest(request: BookingRequest, today: string, source: string) {
  return editQueue<"requested" | "queue-full">((queue) => {
    const eligible = queue.requests.filter((existing) => existing.last >= today ||
      existing.id === queue.approval?.id);
    const pending = eligible.filter((item) => item.status === "pending");
    const sources = queue.quota?.day === today ? queue.quota.sources : {};
    const duplicate = pending.some((item) =>
      item.email === request.email && item.first === request.first && item.last === request.last &&
      item.service === request.service && item.dogs === request.dogs);
    if (duplicate) return { value: "requested" };
    if ((sources[source] ?? 0) >= 5 || pending.length >= queueLimit ||
        pending.filter((item) => item.email === request.email).length >= 5) {
      return { value: "queue-full" };
    }
    const quota = { day: today, sources: { ...sources, [source]: (sources[source] ?? 0) + 1 } };
    return { next: { ...queue, quota, requests: [request, ...eligible] }, value: "requested" };
  });
}

export function claimApproval(id: string, calendarId: string) {
  return editQueue<{ status: "missing" | "approving" | "already-approved" } |
    { status: "claimed"; booking: BookingRequest; attempt: string; calendarId: string }>((queue) => {
    const booking = queue.requests.find((item) => item.id === id);
    if (!booking || booking.status === "declined") return { value: { status: "missing" } };
    if (booking.status === "approved") return { value: { status: "already-approved" } };
    const now = Date.now();
    if (queue.edit && queue.edit.expires > now) return { value: { status: "approving" } };
    if (queue.approval && (queue.approval.id !== id || queue.approval.expires > now)) {
      return { value: { status: "approving" } };
    }
    const approval = { id, calendarId: queue.approval?.calendarId ?? calendarId, attempt: randomUUID(), expires: now + approvalMs };
    return {
      next: { ...queue, approval },
      value: { status: "claimed", booking, attempt: approval.attempt, calendarId: approval.calendarId },
    };
  });
}

export function finishApproval(attempt: string, status: BookingRequest["status"]) {
  return editQueue((queue) => {
    if (queue.approval?.attempt !== attempt) return { value: false };
    const id = queue.approval.id;
    return {
      next: {
        ...queue,
        approval: undefined,
        requests: queue.requests.map((item) => item.id === id ? { ...item, status } : item),
      },
      value: true,
    };
  });
}

export function beginCalendarEdit() {
  return editQueue<string | null>((queue) => {
    const now = Date.now();
    if (queue.approval || (queue.edit && queue.edit.expires > now)) return { value: null };
    const attempt = randomUUID();
    return { next: { ...queue, edit: { attempt, expires: now + approvalMs } }, value: attempt };
  });
}

export function finishCalendarEdit(attempt: string) {
  return editQueue((queue) => {
    if (queue.edit?.attempt !== attempt) return { value: false };
    return { next: { ...queue, edit: undefined }, value: true };
  });
}

export async function stillApproving(attempt: string) {
  const { data: { approval } } = await readBookingRequests();
  return approval?.attempt === attempt && approval.expires >= Date.now() + 8_000;
}

export async function stillCalendarEditing(attempt: string) {
  const { data: { edit } } = await readBookingRequests();
  return edit?.attempt === attempt && edit.expires >= Date.now() + 8_000;
}

export function declineRequest(id: string) {
  return editQueue<"declined" | "missing" | "approving">((queue) => {
    if (queue.approval?.id === id) return { value: "approving" };
    if (!queue.requests.some((item) => item.id === id && item.status === "pending")) return { value: "missing" };
    return {
      next: { ...queue, requests: queue.requests.map((item) => item.id === id ? { ...item, status: "declined" } : item) },
      value: "declined",
    };
  });
}
