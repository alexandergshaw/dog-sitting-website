import { createHash } from "node:crypto";
import { bookingHasFuture, bookingOccursOn, finalCalendarDate, isCalendarDay, omahaToday, type CareService } from "./availability";
import { bookingDogNames, confirmationWindow, handoffWindow, omahaTimeZone, omahaTimestamp } from "./booking-details";
import type { BookingRequest } from "./booking-requests";
import { ongoingVisitOn, type VisitTimes } from "./booking-visit";
import { bookingOccupancy, googleEventRange, googleEventTimestamp, projectRoverHandoffs, roverUnpairedRange, shiftDay, type GoogleEvent, type GoogleSettings } from "./google-bookings";

export type ScheduleStay = {
  id: string; name: string; dogs?: number; service: CareService; source: "Website" | "Rover";
  dates?: { first: string; last: string; occupiedThrough?: string };
  occurrence?: { original: string; times: VisitTimes; version: number };
};
type HandoffKind = "dropoff" | "pickup";
export type ScheduleHandoff = { id: string; legacyDriveId?: string; stay: ScheduleStay; kind: HandoffKind; time?: number; label?: string };
export type ScheduleDay = { date: string; stays: ScheduleStay[]; handoffs: ScheduleHandoff[] };

function monday(date: string) {
  return shiftDay(date, -((new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7));
}

export function scheduleWeek(date: string | undefined, today: string) {
  const current = monday(today);
  const earliest = monday(shiftDay(today, -90));
  const latest = monday(finalCalendarDate);
  const candidate = date && isCalendarDay(date) && date >= earliest && date <= finalCalendarDate ? monday(date) : current;
  const dates = Array.from({ length: 7 }, (_, offset) => shiftDay(candidate, offset)).filter(isCalendarDay);
  return {
    dates,
    start: candidate,
    end: dates.at(-1)!,
    previous: candidate > earliest ? shiftDay(candidate, -7) : undefined,
    next: candidate < latest ? shiftDay(candidate, 7) : undefined,
  };
}

const clock = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", minute: "2-digit" });

function websiteTime(scheduled?: string) {
  if (!scheduled) return {};
  try {
    const window = handoffWindow(scheduled);
    const start = new Date(window.start);
    const end = new Date(window.end);
    return {
      time: omahaTimestamp(scheduled),
      label: omahaToday(start) === omahaToday(end) ? clock.formatRange(start, end) : confirmationWindow(scheduled),
    };
  } catch {
    return {};
  }
}

export function buildSchedule(
  dates: string[],
  requests: BookingRequest[],
  rover: GoogleEvent[],
  settings?: GoogleSettings,
) {
  const days = new Map<string, ScheduleDay>(dates.map(date => [date, { date, stays: [], handoffs: [] }]));
  let skippedRover = 0;

  function handoff(stay: ScheduleStay, date: string, kind: HandoffKind, when: { time?: number; label?: string }, roverEventId?: string) {
    const day = days.get(date);
    if (!day) return;
    const handoffId = (role: HandoffKind) => createHash("sha256")
      .update(JSON.stringify([stay.source, roverEventId ?? stay.id, stay.occurrence?.original ?? date, role])).digest("hex");
    const legacyDriveId = roverEventId ? handoffId(kind === "dropoff" ? "pickup" : "dropoff") : undefined;
    day.handoffs.push({ id: handoffId(kind), legacyDriveId, stay, kind, ...when });
  }

  for (const booking of requests) {
    if (booking.status !== "approved" || !isCalendarDay(booking.first) || !isCalendarDay(booking.last) ||
        (!booking.ongoing && booking.first > dates.at(-1)!) || !bookingHasFuture(booking, dates[0])) continue;
    const stay: ScheduleStay = {
      id: booking.id, name: booking.details ? bookingDogNames(booking.details) : "Dog name unavailable",
      dogs: booking.dogs, source: "Website", service: booking.service,
      dates: { first: booking.first, last: booking.last },
    };
    for (const [date, day] of days) {
      if (booking.ongoing) {
        const occurrence = ongoingVisitOn(booking, date);
        if (!occurrence) continue;
        const care = { ...stay, occurrence, dates: { first: date, last: date } };
        day.stays.push(care);
        handoff(care, date, "dropoff", websiteTime(occurrence.times.dropoff));
        handoff(care, date, "pickup", websiteTime(occurrence.times.pickup));
        continue;
      }
      const visit = bookingOccursOn(booking, date);
      if (visit) day.stays.push(stay);
      if (booking.visits ? visit : date === booking.first) {
        handoff(stay, date, "dropoff", websiteTime(booking.details && date + booking.details.dropoff.slice(10)));
      }
      if (booking.visits ? visit : date === booking.last) {
        handoff(stay, date, "pickup", websiteTime(booking.details && date + booking.details.pickup.slice(10)));
      }
    }
  }

  if (settings) {
    const projection = projectRoverHandoffs(rover, settings);
    type Leg = typeof projection.unpaired[number];
    function roverLeg(stay: ScheduleStay, leg: Leg) {
      const time = leg.end > leg.start ? clock.formatRange(leg.start, leg.end) : clock.format(leg.start);
      handoff(stay, leg.date, leg.kind, { time: leg.start, label: time + " · Rover calendar" }, leg.id);
    }
    for (const { dropoff, pickup, dogs } of projection.stays) {
      const stay: ScheduleStay = { id: dropoff.id, name: dropoff.name, dogs, service: "boarding", source: "Rover",
        dates: { first: dropoff.date, last: pickup.date } };
      for (const [date, day] of days) if (date >= dropoff.date && date <= pickup.date) day.stays.push(stay);
      roverLeg(stay, dropoff);
      roverLeg(stay, pickup);
    }
    for (const leg of projection.unpaired) {
      const { start, end } = roverUnpairedRange(leg);
      if (start > dates.at(-1)! || end < dates[0]) continue;
      roverLeg({ id: leg.id, name: leg.name, dogs: leg.dogs, service: "boarding", source: "Rover" }, leg);
      skippedRover++;
    }
    skippedRover += projection.invalid.filter(leg => {
      if (!isCalendarDay(leg.date)) return true;
      const { start, end } = roverUnpairedRange(leg);
      return start <= dates.at(-1)! && end >= dates[0];
    }).length;
    const seen = new Set<string>();
    for (const event of projection.ordinary) {
      if (event.status !== "confirmed" || event.extendedProperties?.private?.dogDenBooking) continue;
      const title = event.summary ?? "";
      const separator = title.lastIndexOf(": ");
      const label = separator < 0 ? title : title.slice(separator + 2);
      if (/\b(?:pending|unconfirmed|declined|cancell?ed)\b/i.test(label)) continue;
      const care = bookingOccupancy(event, settings, true);
      if (!care) continue;
      try {
        const range = googleEventRange(event, true);
        const start = googleEventTimestamp(event.start);
        const end = googleEventTimestamp(event.end);
        const timed = end > start;
        if (range.start > dates.at(-1)! || (range.end < dates[0] && (!timed || omahaToday(new Date(end)) < dates[0]))) continue;
        if (!care.service || !event.id) { skippedRover++; continue; }
        if (seen.has(event.id)) continue;
        seen.add(event.id);
        const name = separator < 0 ? "" : title.slice(0, separator).split(" / ")[0].trim();
        const stay: ScheduleStay = { id: event.id, name: name || "Rover booking", dogs: care.dogs, service: care.service, source: "Rover",
          dates: { first: range.start, last: timed ? omahaToday(new Date(end)) : range.end, occupiedThrough: range.end } };
        for (const [date, day] of days) {
          if (date >= range.start && date <= range.end) day.stays.push(stay);
        }
        handoff(stay, timed ? omahaToday(new Date(start)) : range.start, "dropoff",
          timed ? { time: start, label: clock.format(start) + " · Rover calendar" } : {});
        handoff(stay, timed ? omahaToday(new Date(end)) : range.end, "pickup",
          timed ? { time: end, label: clock.format(end) + " · Rover calendar" } : {});
      } catch {
        skippedRover++;
      }
    }
  }

  for (const day of days.values()) {
    day.stays.sort((a, b) => a.service.localeCompare(b.service) || a.name.localeCompare(b.name));
    day.handoffs.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) ||
      a.kind.localeCompare(b.kind) || a.stay.name.localeCompare(b.stay.name));
  }
  return { days: [...days.values()], skippedRover };
}

export function dayBoardingRoster(day: ScheduleDay) {
  const boarding = day.stays.filter(stay => stay.service === "boarding");
  return {
    carryovers: boarding.filter(stay => stay.dates && stay.dates.first < day.date),
    arrivals: boarding.filter(stay => stay.dates?.first === day.date),
    daycare: day.stays.filter(stay => stay.service === "daycare"),
    extraPickups: day.handoffs.filter(visit => visit.kind === "pickup" && visit.stay.service === "boarding" &&
      visit.stay.dates && !boarding.some(stay => stay.source === visit.stay.source && stay.id === visit.stay.id)).map(visit => visit.stay),
  };
}
