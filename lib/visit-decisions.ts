import { randomUUID } from "node:crypto";
import { advanceBookingDate, bookingDateWithYear, bookingOccursOn, finalCalendarDate,
  isCalendarDay, ongoingPreviewDays, weeklyVisitDates, type BookingStay } from "./availability";
import { daycareVisitDetails } from "./booking-details";
import { ongoingVisitOn } from "./booking-visit";
import type { Proposals } from "./offer-replies";
import type { BookingRequest } from "./booking-requests";

// Each key is an original requested day. A proposed ISO date is never an approval.
export type VisitChoices = Record<string, string>;
export type VisitReview = {
  proposals?: Proposals;
  requested: BookingStay; approved: string[]; declined: string[]; held: string[];
  offers: Record<string, string>; accepted: Record<string, string>; continues?: string;
};

export function planVisits(request: BookingRequest, choices: VisitChoices, today: string): VisitReview | null {
  const { first, last, service, visits, ongoing, details } = request;
  if (request.status !== "pending" || service !== "daycare" || !visits?.length || !details ||
      !choices || typeof choices !== "object" || Array.isArray(choices)) return null;
  const dates = Object.keys(choices).sort();
  const end = dates.at(-1);
  if (!end || !dates.every(day => isCalendarDay(day) && day < finalCalendarDate && bookingOccursOn(request, day))) return null;
  const review: VisitReview = {
    requested: { service, first, last, visits, ongoing },
    approved: [], declined: [], held: [], offers: {}, accepted: {},
  };
  const planned = ongoing ? weeklyVisitDates(first, end, ongoing) : visits;
  const reserved = new Set<string>();
  for (const date of planned) {
    const action = choices[date];
    const offer = request.offers?.[date];
    const proposal = request.proposals?.[date];
    if (action === undefined) {
      if (offer) {
        review.offers[date] = offer;
        (review.proposals ??= {})[date] = proposal ?? { id: randomUUID() };
      }
      else review.held.push(date);
    } else if (action === "decline") {
      review.declined.push(date);
    } else if (action === "approve" || action === "accept" || action === "recorded") {
      if ((action !== "approve") !== Boolean(offer) || proposal?.reply === "declined" ||
          (action === "recorded" && proposal?.reply !== "accepted")) return null;
      const actual = offer ?? date;
      if (actual < today || !daycareVisitDetails(details, actual) || reserved.has(actual)) return null;
      if (offer) review.accepted[date] = actual;
      review.approved.push(actual);
      reserved.add(actual);
    } else {
      if (typeof action !== "string" || !isCalendarDay(action) || action < today || action >= finalCalendarDate ||
          action === offer || bookingOccursOn(request, action) || !daycareVisitDetails(details, action)) return null;
      review.offers[date] = action;
      (review.proposals ??= {})[date] = { id: randomUUID() };
    }
  }
  for (const proposed of Object.values(review.offers)) {
    if (reserved.has(proposed)) return null;
    reserved.add(proposed);
  }
  review.approved.sort();
  if (ongoing) {
    review.continues = weeklyVisitDates(advanceBookingDate(end, 1), advanceBookingDate(end, 7), ongoing)[0];
  }
  return review;
}

export function collidesWithRelated(request: BookingRequest, dates: string[], requests: BookingRequest[]) {
  const root = request.parentId ?? request.id;
  return requests.some(other => other.id !== request.id && (other.parentId ?? other.id) === root &&
    (other.status === "pending" || other.status === "approved") && dates.some(day =>
      (other.ongoing ? ongoingVisitOn(other, day) : bookingOccursOn(other, day)) ||
      Object.values(other.offers ?? {}).includes(day)));
}

// Use a single ordinary visit for a one-day approval. This avoids an empty
// recurrence rule and keeps the existing handoff, reminder and payment paths.
export function reviewedBooking(request: BookingRequest, review: VisitReview): BookingRequest {
  const { approved } = review;
  const next = { ...request, review, offers: undefined };
  if (!approved.length) return next;
  return { ...next, first: approved[0], last: approved.at(-1)!, ongoing: undefined,
    visits: approved.length > 1 ? approved : undefined,
    details: daycareVisitDetails(request.details!, approved[0])! };
}

export function remainingRequests(request: BookingRequest, review: VisitReview): BookingRequest[] {
  const followUps: BookingRequest[] = [];
  const make = (visits: string[], ongoing?: number[]): BookingRequest => ({
    ...request, id: randomUUID(), parentId: request.parentId ?? request.id,
    status: "pending", first: visits[0], last: visits.at(-1)!, visits, ongoing,
    details: daycareVisitDetails(request.details!, visits[0])!,
    proposals: undefined, replyVersion: undefined, eventKey: undefined, requestEmail: undefined, confirmationEmail: undefined, offers: undefined, review: undefined,
  });
  const waiting = [...review.held, ...Object.keys(review.offers)].sort();
  if (waiting.length) followUps.push({ ...make(waiting), proposals: review.proposals, offers: Object.keys(review.offers).length ? review.offers : undefined });
  if (review.continues && request.ongoing) {
    const first = review.continues;
    followUps.push(make(weeklyVisitDates(first, advanceBookingDate(first, ongoingPreviewDays - 1), request.ongoing), request.ongoing));
  }
  return followUps;
}

export function visitDecisionBlocks(review: VisitReview) {
  const blocks: { heading: string; lines: string[] }[] = [];
  const dates = (days: string[]) => days.map(bookingDateWithYear).join(" · ");
  const changes = (pairs: Record<string, string>) => Object.entries(pairs).map(([from, to]) =>
    bookingDateWithYear(from) + " → " + bookingDateWithYear(to));
  if (review.approved.length) blocks.push({ heading: "Confirmed Visits", lines: [dates(review.approved)] });
  if (Object.keys(review.accepted).length) blocks.push({ heading: "Agreed Date Changes", lines: changes(review.accepted) });
  if (review.declined.length) blocks.push({ heading: "Declined Visits", lines: [dates(review.declined)] });
  if (Object.keys(review.offers).length) blocks.push({ heading: "Suggested Dates", lines: [
    ...changes(review.offers),
    "Reply to let us know which changes work for you. These dates are not reserved until we confirm them.",
  ] });
  const pending = review.held.length ? [dates(review.held)] : [];
  if (review.continues) pending.push("Weekly daycare from " + bookingDateWithYear(review.continues) + " onward.");
  if (pending.length) blocks.push({ heading: "Still Pending", lines: pending });
  return blocks;
}
