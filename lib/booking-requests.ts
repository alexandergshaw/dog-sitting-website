import { randomUUID } from "node:crypto";
import { advanceBookingDate, bookingDays, bookingHasFuture, bookingOccursOn, bookingWeekday, datesInRange, finalCalendarDate, isCalendarDay,
  publicSlots, slotsForService, stayLength, validDaycareVisits, validDogCount, validRecurringWeekdays, type CalendarPlans, type DailySlots, type DayPlan } from "./availability";
import type { BookingAvailability } from "./booking-availability";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import { bookingDogs, daycareVisitDetails, ongoingHandoffTimeAllowed, requestDetails, type BookingDetails } from "./booking-details";
import { bookingPhone } from "./booking-phone";
import type { DirectBookingChannel } from "./booking-channels";
import type { CalendarBooking } from "./google-calendar";
import { ongoingVisit, ongoingVisitOn, visitRevision, type VisitInstances, type VisitTimes } from "./booking-visit";

type AlertState = "reserved" | "sending" | "sent" | "retry" | "failed" | "unconfirmed";
type AlertAttempt = { key: string; state: AlertState; attempt: string; at: number; startedAt?: number; providerId?: string };
export type AlertOutcome = Extract<AlertState, "sent" | "retry" | "failed" | "unconfirmed">;
const alertLeaseMs = 25_000;
const providerRetryMs = 23 * 60 * 60 * 1000;

export type BookingRequest = CalendarBooking & {
  email: string;
  channel?: DirectBookingChannel;
  includeDateYear?: true;
  customerPhone?: string;
  createdAt: number;
  status: "pending" | "approved" | "declined" | "cancelled";
  ownerNotifiedAt?: number;
  requestEmail?: { attempts: number; lastAttempt: number; nextAttempt: number; availability?: BookingAvailability };
  confirmationEmail?: {
    approvedAt: number; nextAttempt: number; details?: BookingDetails; sentAt?: number; sendingUntil?: number; version?: number;
    // Old retries store true for the photo with windows, false for the original template.
    photoLayout?: boolean | "exact-times";
    branded?: boolean; note?: string; totalCents?: number; change?: "updated" | "cancelled" | "declined";
  };
  alerts?: AlertAttempt[];
};

type VisitChange = { original: string; from: VisitTimes; to: VisitTimes | null; instances?: VisitInstances; prepared?: boolean };
type Queue = {
  requests: BookingRequest[];
  approval?: { id: string; calendarId: string; attempt: string; expires: number; note?: string; totalCents?: number };
  edit?: { attempt: string; expires: number };
  change?: { id: string; calendarId: string; attempt: string; expires: number; details: BookingDetails | null; visit?: VisitChange };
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
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const customerPhone = bookingPhone(form.get("customerPhone"));
  const channel = form.get("channel");
  if ((service !== "daycare" && service !== "boarding") ||
    email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || customerPhone === null ||
    (channel !== null && channel !== "website" && channel !== "text" && channel !== "nextdoor")) return null;

  const selected = requestDetails(form, service, first, today);
  if (!selected) return null;
  const rawVisits = form.get("visits");
  const rawOngoing = form.get("ongoing");
  let visits: string[] | undefined;
  if (rawVisits !== null) {
    if (service !== "daycare" || typeof rawVisits !== "string" || form.getAll("visits").length !== 1 || selected.last !== first) return null;
    let parsed: unknown;
    try { parsed = JSON.parse(rawVisits); } catch { return null; }
    if (!validDaycareVisits(parsed, today) || parsed[0] !== first ||
      !parsed.every(date => daycareVisitDetails(selected.details, date))) return null;
    visits = parsed;
  }
  let ongoing: number[] | undefined;
  if (rawOngoing !== null) {
    if (!visits || typeof rawOngoing !== "string" || rawOngoing.length > 64 || form.getAll("ongoing").length !== 1) return null;
    let weekdays: unknown;
    try { weekdays = JSON.parse(rawOngoing); } catch { return null; }
    if (!validRecurringWeekdays(weekdays) ||
        !stayLength({ service, first, last: visits.at(-1)!, visits, ongoing: weekdays }, today) ||
        !ongoingHandoffTimeAllowed(weekdays, selected.details.dropoff.slice(-5)) ||
        !ongoingHandoffTimeAllowed(weekdays, selected.details.pickup.slice(-5))) return null;
    ongoing = weekdays;
  }
  return { id: randomUUID(), service, first, last: visits?.at(-1) ?? selected.last, dogs: bookingDogs(selected.details).length,
    email, status: "pending", createdAt: Date.now(), includeDateYear: true, details: selected.details, ...(visits && { visits }),
    ...(ongoing && { ongoing }), ...(customerPhone && { customerPhone }), ...(channel && { channel }) };
}

export function hasCapacity(booking: CalendarBooking, today: string, slots: Record<string, DailySlots>) {
  const days = bookingDays(booking, today);
  return validDogCount(booking.dogs) && days.length > 0 && days.every((date) => {
    const open = slotsForService(slots[date], booking.service);
    return open !== undefined && open >= booking.dogs;
  });
}

export function ongoingCapacityBeyond(booking: CalendarBooking, through: string, plans: CalendarPlans,
  dailyDefault: DayPlan | null, requests: BookingRequest[]) {
  const weekdayRule = booking.ongoing;
  if (!weekdayRule || through >= finalCalendarDate) return true;
  const future = advanceBookingDate(through, 1);
  const approved = requests.filter(request => request.status === "approved" && request.id !== booking.id);
  const countOn = (date: string) => approved.filter(request =>
    request.ongoing ? ongoingVisitOn(request, date) : bookingOccursOn(request, date));
  const steadyState = (date: string) => approved.filter(request => request.ongoing?.includes(bookingWeekday(date)));
  const canFit = (date: string, overrides: CalendarPlans, bookings: BookingRequest[]) => {
    const slots = publicSlots(overrides, future, { [date]: bookings }, dailyDefault, { first: date, last: date });
    return (slotsForService(slots[date], "daycare") ?? 0) >= booking.dogs;
  };
  const typicalWeek = datesInRange(future, advanceBookingDate(future, 6), future);
  if (typicalWeek.some(date => date < finalCalendarDate && weekdayRule.includes(bookingWeekday(date)) &&
      !canFit(date, {}, steadyState(date)))) return false;
  const exceptions = new Set([...Object.keys(plans), ...approved.filter(request => !request.ongoing)
    .flatMap(request => bookingDays(request, request.first)), ...approved.flatMap(request =>
    Object.values(request.visitExceptions ?? {}).flatMap(exception => exception.times ? [exception.times.dropoff.slice(0, 10)] : []))]);
  return [...exceptions].every(date => date < future || date >= finalCalendarDate || !bookingOccursOn(booking, date) ||
    canFit(date, plans, countOn(date)));
}

async function editQueue<T>(update: (queue: Queue) => { next: Queue; value: T } | { value: T }): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, revision } = await readBookingRequests();
    const result = update(data);
    if (!("next" in result) || await writeAdminDocument(queuePath, result.next, revision)) return result.value;
  }
  throw new Error("Booking queue changed");
}

export function updateBookingPhone(id: string, previous: string, phone: string) {
  return editQueue<"phone-saved" | "phone-conflict" | "missing">((queue) => {
    const booking = queue.requests.find(item => item.id === id);
    if (!booking) return { value: "missing" };
    const current = booking.customerPhone ?? "";
    if (current === phone) return { value: "phone-saved" };
    if (current !== previous) return { value: "phone-conflict" };
    const requests = queue.requests.map(item => item.id === id ? { ...item, customerPhone: phone || undefined } : item);
    return { next: { ...queue, requests }, value: "phone-saved" };
  });
}

type QueuedRequest = { status: "requested"; request: BookingRequest } | { status: "queue-full" };

function matchingRequest(items: BookingRequest[], request: BookingRequest) {
  const names = (details: BookingDetails) => JSON.stringify(bookingDogs(details).map(dog => dog.dogName.toLowerCase()).sort());
  const requestedNames = request.details && names(request.details);
  return items.find(item => (item.status === "pending" || item.status === "approved") &&
    item.email === request.email && item.first === request.first && item.last === request.last &&
    item.service === request.service && item.dogs === request.dogs &&
    (item.visits?.join(",") ?? "") === (request.visits?.join(",") ?? "") &&
    (item.ongoing?.join(",") ?? "") === (request.ongoing?.join(",") ?? "") &&
    (!item.details || !requestedNames || names(item.details) === requestedNames));
}

export async function findExistingRequest(request: BookingRequest) {
  return matchingRequest((await readBookingRequests()).data.requests, request);
}

export function queueRequest(request: BookingRequest, today: string, source: string) {
  return editQueue<QueuedRequest>((queue) => {
    const eligible = queue.requests.filter((existing) => existing.last >= today || existing.status === "approved" && bookingHasFuture(existing, today) ||
      existing.id === queue.approval?.id || existing.id === queue.change?.id || hasUnsentGuestEmail(existing, Date.now()));
    const pending = eligible.filter((item) => item.status === "pending");
    const sources = queue.quota?.day === today ? queue.quota.sources : {};
    const duplicate = matchingRequest(eligible, request);
    if (duplicate) return { value: { status: "requested", request: duplicate } };
    if ((sources[source] ?? 0) >= 5 || pending.length >= queueLimit ||
        pending.filter((item) => item.email === request.email).length >= 5) {
      return { value: { status: "queue-full" } };
    }
    const quota = { day: today, sources: { ...sources, [source]: (sources[source] ?? 0) + 1 } };
    return { next: { ...queue, quota, requests: [request, ...eligible] }, value: { status: "requested", request } };
  });
}

export function markOwnerNotified(id: string) {
  return editQueue((queue) => {
    const match = queue.requests.find(item => item.id === id);
    if (!match || match.ownerNotifiedAt) return { value: undefined };
    const requests = queue.requests.map(item => item.id === id ? { ...item, ownerNotifiedAt: Date.now() } : item);
    return { next: { ...queue, requests }, value: undefined };
  });
}

export function canNotifyOwnerOfRequest(request: BookingRequest, now = Date.now()) {
  return request.status === "pending" && Boolean(request.details) && !request.ownerNotifiedAt &&
    now - request.createdAt < providerRetryMs && (!request.requestEmail || request.requestEmail.nextAttempt <= now);
}

export function claimRequestEmail(id: string, availability?: BookingAvailability) {
  return editQueue<BookingRequest | null>((queue) => {
    const request = queue.requests.find(item => item.id === id);
    const now = Date.now();
    if (!request || !canNotifyOwnerOfRequest(request, now)) return { value: null };
    const attempts = (request.requestEmail?.attempts ?? 0) + 1;
    const backoff = Math.min(60, 2 ** Math.min(attempts - 1, 6)) * 60_000;
    const next = { ...request, requestEmail: { availability: request.requestEmail ? request.requestEmail.availability : availability,
      attempts, lastAttempt: now, nextAttempt: now + backoff } };
    return { next: { ...queue, requests: queue.requests.map(item => item.id === id ? next : item) }, value: next };
  });
}

function hasUnsentGuestEmail(request: BookingRequest, now: number) {
  const email = request.confirmationEmail;
  return (request.status === "approved" || request.status === "cancelled" && email?.change === "cancelled" ||
    request.status === "declined" && email?.change === "declined") &&
    Boolean(request.details && email && !email.sentAt && now - email.approvedAt < providerRetryMs);
}

export function canSendGuestConfirmation(request: BookingRequest, now = Date.now()) {
  return hasUnsentGuestEmail(request, now) && (request.confirmationEmail?.nextAttempt ?? Infinity) <= now;
}

export function claimGuestConfirmation(id: string) {
  return editQueue<BookingRequest | null>((queue) => {
    const request = queue.requests.find(item => item.id === id);
    const now = Date.now();
    if (!request?.confirmationEmail || queue.change?.id === id || !canSendGuestConfirmation(request, now)) return { value: null };
    const email = request.confirmationEmail;
    // Freeze the layout at first send. In-flight retries must keep the same Resend payload.
    const claimed = { ...email, nextAttempt: now + 5 * 60_000, sendingUntil: now + alertLeaseMs,
      photoLayout: email.photoLayout ?? (email.sendingUntil ? false : "exact-times" as const),
      details: email.details ?? request.details };
    const next = { ...request, confirmationEmail: claimed };
    return { next: { ...queue, requests: queue.requests.map(item => item.id === id ? next : item) }, value: next };
  });
}

export function markGuestConfirmed(id: string, version: number) {
  return editQueue((queue) => {
    const request = queue.requests.find(item => item.id === id);
    if (!request?.confirmationEmail || request.confirmationEmail.sentAt ||
      (request.confirmationEmail.version ?? 0) !== version) return { value: undefined };
    const confirmationEmail = { ...request.confirmationEmail, sentAt: Date.now() };
    return { next: { ...queue, requests: queue.requests.map(item =>
      item.id === id ? { ...item, confirmationEmail } : item) }, value: undefined };
  });
}

export function claimApproval(id: string, calendarId: string, note = "", totalCents?: number) {
  return editQueue<{ status: "missing" | "approving" | "already-approved" } |
    { status: "claimed"; booking: BookingRequest; attempt: string; calendarId: string }>((queue) => {
    const booking = queue.requests.find((item) => item.id === id);
    if (!booking || booking.status === "declined" || booking.status === "cancelled") return { value: { status: "missing" } };
    if (booking.status === "approved") return { value: { status: "already-approved" } };
    const now = Date.now();
    if (queue.change || (queue.edit && queue.edit.expires > now)) return { value: { status: "approving" } };
    if (queue.approval && (queue.approval.id !== id || queue.approval.expires > now)) {
      return { value: { status: "approving" } };
    }
    const approval = { id, calendarId: queue.approval?.calendarId ?? calendarId, attempt: randomUUID(), expires: now + approvalMs,
      note: queue.approval ? queue.approval.note : note || undefined,
      totalCents: queue.approval ? queue.approval.totalCents : totalCents };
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
        requests: queue.requests.map((item) => item.id === id ? { ...item, status,
          ...((status === "approved" || status === "declined") && item.details && {
            confirmationEmail: status === "approved"
              ? decisionEmail(status, queue.approval?.note, queue.approval?.totalCents)
              : decisionEmail(status),
          }),
        } : item),
      },
      value: true,
    };
  });
}

export function beginCalendarEdit() {
  return editQueue<string | null>((queue) => {
    const now = Date.now();
    if (queue.approval || queue.change || (queue.edit && queue.edit.expires > now)) return { value: null };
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

export function renewBookingApproval(attempt: string) {
  return editQueue((queue) => {
    const approval = queue.approval;
    const now = Date.now();
    if (!approval || approval.attempt !== attempt || approval.expires <= now) return { value: false };
    return { next: { ...queue, approval: { ...approval, expires: now + approvalMs } }, value: true };
  });
}

export async function stillCalendarEditing(attempt: string) {
  const { data: { edit } } = await readBookingRequests();
  return edit?.attempt === attempt && edit.expires >= Date.now() + 8_000;
}

function decisionEmail(status: "approved" | "declined", note?: string, totalCents?: number): NonNullable<BookingRequest["confirmationEmail"]> {
  return { approvedAt: Date.now(), nextAttempt: 0, branded: true, note, totalCents,
    ...(status === "declined" && { change: "declined" }) };
}

export function declineRequest(id: string, note?: string) {
  return editQueue<"declined" | "missing" | "approving">((queue) => {
    if (queue.approval?.id === id) return { value: "approving" };
    if (!queue.requests.some((item) => item.id === id && item.status === "pending")) return { value: "missing" };
    return {
      next: { ...queue, requests: queue.requests.map((item) => item.id === id ? { ...item, status: "declined",
        ...(item.details && { confirmationEmail: decisionEmail("declined", note) }) } : item) },
      value: "declined",
    };
  });
}

type BookingChange = { status: "busy" | "missing" | "different" } |
  { status: "claimed"; booking: BookingRequest; attempt: string; calendarId: string; visit?: VisitChange };

export function claimBookingChange(id: string, calendarId: string, details: BookingDetails | null) {
  return claimChange(id, calendarId, details);
}

export function claimOngoingVisitChange(id: string, calendarId: string, original: string,
  next: { expected: string; times: VisitTimes | null } | null) {
  return claimChange(id, calendarId, null, { original, next });
}

function claimChange(id: string, calendarId: string, details: BookingDetails | null,
  visit?: { original: string; next: { expected: string; times: VisitTimes | null } | null }) {
  return editQueue<BookingChange>((queue) => {
    const booking = queue.requests.find(item => item.id === id && item.status === "approved");
    if (!booking) return { value: { status: "missing" } };
    const now = Date.now();
    const prior = queue.change;
    const sendingAlert = booking.alerts?.some(alert =>
      (alert.state === "reserved" || alert.state === "sending") && now - alert.at < alertLeaseMs);
    const confirmation = booking.confirmationEmail;
    const sendingConfirmation = confirmation && !confirmation.sentAt && (confirmation.sendingUntil ?? 0) > now;
    if (queue.approval || (queue.edit && queue.edit.expires > now) ||
      sendingAlert || sendingConfirmation || (prior && (prior.id !== id || prior.expires > now))) return { value: { status: "busy" } };
    if (prior && (prior.calendarId !== calendarId || Boolean(prior.visit) !== Boolean(visit) ||
      (prior.visit && (prior.visit.original !== visit?.original || visit?.next)) || (details &&
      (prior.details?.dropoff !== details.dropoff || prior.details?.pickup !== details.pickup)))) {
      return { value: { status: "different" } };
    }
    let occurrence = prior?.visit;
    if (visit && !occurrence) {
      const from = ongoingVisit(booking, visit.original);
      if (!from || !visit.next) return { value: { status: "missing" } };
      const previous = booking.visitExceptions?.[visit.original];
      if (visitRevision(from, previous ? previous.version ?? 1 : 0) !== visit.next.expected) return { value: { status: "different" } };
      occurrence = { original: visit.original, from, to: visit.next.times, instances: previous?.instances };
    }
    const attempt = randomUUID();
    return {
      next: { ...queue, change: { id, calendarId, details, attempt, expires: now + approvalMs, ...(occurrence && { visit: occurrence }) } },
      value: { status: "claimed", booking, attempt, calendarId, visit: occurrence },
    };
  });
}

export function prepareOngoingVisitChange(attempt: string, instances: VisitInstances) {
  return editQueue((queue) => {
    const change = queue.change;
    if (!change?.visit || change.attempt !== attempt || change.expires <= Date.now()) return { value: false };
    return { next: { ...queue, change: { ...change, expires: Date.now() + approvalMs,
      visit: { ...change.visit, instances, prepared: true } } }, value: true };
  });
}

export function abandonOngoingVisitChange(attempt: string) {
  return editQueue((queue) => {
    const change = queue.change;
    if (!change?.visit || change.attempt !== attempt || change.visit.prepared) return { value: false };
    return { next: { ...queue, change: undefined }, value: true };
  });
}

export function finishBookingChange(attempt: string) {
  return editQueue((queue) => {
    const change = queue.change;
    if (!change || change.attempt !== attempt || (change.visit && (!change.visit.prepared || !change.visit.instances))) return { value: false };
    const requests = queue.requests.map(item => {
      if (item.id !== change.id) return item;
      if (change.visit?.instances) {
        const { original, to: times, instances } = change.visit;
        const version = (item.visitExceptions?.[original]?.version ?? 0) + 1;
        return { ...item, visitExceptions: { ...item.visitExceptions, [original]: { times, instances, version } } };
      }
      const email = item.confirmationEmail;
      if (!change.details) {
        const confirmationEmail = item.details ? {
          approvedAt: Date.now(), nextAttempt: 0, branded: true, change: "cancelled" as const,
          version: (email?.version ?? 0) + 1, details: item.details,
        } : undefined;
        return { ...item, status: "cancelled" as const, confirmationEmail };
      }
      const hasNewTimes = item.details && (item.details.dropoff !== change.details.dropoff ||
        item.details.pickup !== change.details.pickup);
      const confirmationEmail = hasNewTimes ? {
        approvedAt: Date.now(), nextAttempt: 0, branded: true, version: (email?.version ?? 0) + 1,
          // An expired send lease alone does not mean the provider accepted the confirmation.
          totalCents: email?.sentAt ? undefined : email?.totalCents,
          ...(email?.sentAt || email?.sendingUntil || email?.change === "updated"
            ? { change: "updated" as const } : { note: email?.note }),
      } : email;
      return { ...item, details: change.details, confirmationEmail };
    });
    return { next: { ...queue, change: undefined, requests }, value: true };
  });
}

export function renewBookingChange(attempt: string) {
  return editQueue((queue) => {
    const change = queue.change;
    const now = Date.now();
    if (!change || change.attempt !== attempt || change.expires <= now) return { value: false };
    return { next: { ...queue, change: { ...change, expires: now + approvalMs } }, value: true };
  });
}

export function alertCanRun(request: BookingRequest, key: string, now = Date.now()) {
  const previous = request.alerts?.find(item => item.key === key);
  if (!previous) return true;
  if (previous.state === "reserved") return now - previous.at >= alertLeaseMs;
  if (previous.state === "retry") {
    return now - previous.at >= 60_000 && (!key.startsWith("email:") || previous.startedAt === undefined ||
      now - previous.startedAt < providerRetryMs);
  }
  return (previous.state === "unconfirmed" || previous.state === "sending") &&
    key.startsWith("email:") && previous.startedAt !== undefined &&
    now - previous.startedAt < providerRetryMs && now - previous.at >= 60_000;
}

export function bookingDropoffs(request: BookingRequest, first?: string, last?: string) {
  const scheduled = request.details?.dropoff;
  if (!scheduled) return [];
  if (request.ongoing && first && last) return datesInRange(first, last, first)
    .flatMap(date => ongoingVisitOn(request, date)?.times.dropoff ?? []);
  return request.visits ? request.visits.map(date => date + scheduled.slice(10)) : [scheduled];
}

function matchesDropoff(request: BookingRequest, dropoff: string) {
  if (!request.ongoing) return bookingDropoffs(request).includes(dropoff);
  const date = dropoff.slice(0, 10);
  return isCalendarDay(date) && dropoff === ongoingVisitOn(request, date)?.times.dropoff;
}

export function claimOwnerAlert(id: string, dropoff: string, key: string) {
  return editQueue<{ attempt: string; request: BookingRequest } | null>((queue) => {
    const request = queue.requests.find(item => item.id === id);
    if (!request || request.status !== "approved" || !matchesDropoff(request, dropoff) ||
      queue.change?.id === id || !alertCanRun(request, key)) return { value: null };
    const old = request.alerts?.find(item => item.key === key);
    const attempt = randomUUID();
    const alert: AlertAttempt = { key, state: "reserved", at: Date.now(), attempt, startedAt: old?.startedAt };
    const expiry = Date.now() - 31 * 86_400_000;
    const next = { ...request, alerts: [...(request.alerts ?? []).filter(item => item.key !== key &&
      (!request.ongoing || item.at >= expiry)), alert] };
    return { next: { ...queue, requests: queue.requests.map(item => item.id === id ? next : item) },
      value: { attempt, request: next } };
  });
}

export function beginOwnerAlertSend(id: string, dropoff: string, attempt: string) {
  return editQueue((queue) => {
    const request = queue.requests.find(item => item.id === id);
    const alert = request?.alerts?.find(item => item.attempt === attempt && item.state === "reserved");
    const now = Date.now();
    if (!request || request.status !== "approved" || !matchesDropoff(request, dropoff) ||
      queue.change?.id === id || !alert || now - alert.at >= alertLeaseMs) return { value: false };
    const alerts = request.alerts!.map(item => item === alert ?
      { ...item, state: "sending" as const, at: now, startedAt: item.startedAt ?? now } : item);
    return { next: { ...queue, requests: queue.requests.map(item => item.id === id ? { ...item, alerts } : item) },
      value: true };
  });
}

export function finishOwnerAlert(id: string, attempt: string, state: AlertOutcome, providerId?: string) {
  return editQueue((queue) => {
    const request = queue.requests.find(item => item.id === id);
    if (!request?.alerts?.some(item => item.attempt === attempt && item.state === "sending")) return { value: undefined };
    const alerts = request.alerts.map(item => item.attempt === attempt ?
      { ...item, state, at: Date.now(), ...(providerId && { providerId }) } : item);
    const requests = queue.requests.map(item => item.id === id ? { ...item, alerts } : item);
    return { next: { ...queue, requests }, value: undefined };
  });
}
