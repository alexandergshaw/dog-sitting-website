import { Temporal } from "@js-temporal/polyfill";
import { advanceBookingDate, type BookedDogs, type CareService, isCalendarDay, omahaToday } from "./availability";

export type GoogleSettings = {
  bookingCalendarId: string;
  roverCalendarId: string;
  boardingText: string;
  daycareText: string;
  confirmedText: string;
  oneDogPerBooking: boolean;
};

export type GoogleEvent = {
  id?: string;
  etag?: string;
  status?: string;
  summary?: string;
  description?: string;
  start?: GoogleEventDate;
  end?: GoogleEventDate;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleEventDate;
  extendedProperties?: { private?: Record<string, string> };
};
type GoogleEventDate = { date?: string; dateTime?: string; timeZone?: string };

export const serviceLabel: Record<CareService, string> = {
  boarding: "Overnight Boarding",
  daycare: "Daycare",
};

// A week can contain a boarding stay even when both handoffs fall outside it.
export const roverHandoffLookaroundDays = 120;

export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day + "T00:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
}

function dogCount(value: string | undefined) {
  const number = value && /^\d{1,3}$/.test(value) ? Number(value) : NaN;
  return number >= 1 && number <= 100 ? number : undefined;
}

export function bookingOccupancy(event: GoogleEvent, settings: GoogleSettings, canBeRover: boolean): BookedDogs | null {
  if (event.status === "cancelled") return null;
  const details = event.extendedProperties?.private;
  if (details?.dogDenBooking) {
    if (details.dogDenHandoff === "dropoff" || details.dogDenHandoff === "pickup") return null;
    const service = details.service === "boarding" || details.service === "daycare" ? details.service : undefined;
    return { service, dogs: dogCount(details.dogs) };
  }
  if (!canBeRover) return {};
  const title = event.summary?.toLocaleLowerCase("en-US") ?? "";
  const separator = title.lastIndexOf(": ");
  const label = separator >= 0 ? title.slice(separator + 2) : title;
  if (/\b(?:requests?|pending|unconfirmed|declined|cancell?ed|meet[\s-]+(?:and|&)[\s-]+greet)\b/.test(label)) return null;
  const normalize = (text: string) => text.toLocaleLowerCase("en-US").replaceAll(/day[\s-]*care/g, "daycare");
  const includes = (text: string) => text && normalize(title).includes(normalize(text));
  const serviceIncludes = (text: string) => text && normalize(label).includes(normalize(text));
  // Google event status does not convey whether a Rover request became a paid stay.
  if (settings.confirmedText && title && !includes(settings.confirmedText)) return null;
  if (event.status === "tentative" || !title) return {};
  const boarding = Boolean(serviceIncludes(settings.boardingText));
  const daycare = Boolean(serviceIncludes(settings.daycareText));
  const service = boarding !== daycare ? (boarding ? "boarding" : "daycare") : undefined;
  const explicit = /\b(\d{1,3})\s+dogs?\b/i.exec(title) ?? /\bdogs?\s*:\s*(\d{1,3})\b/i.exec(title);
  const names = separator >= 0 ? title.slice(0, separator).split(" / ")[0] : "";
  const listed = service && names && /\b(?:boarding|daycare)\s*$/.test(normalize(label)) ?
    dogCount(String(names.split(/\s+and\s+|\s*&\s*|\s*,\s*/).filter(Boolean).length)) : undefined;
  return { service, dogs: dogCount(explicit?.[1]) ?? listed ?? (settings.oneDogPerBooking ? 1 : undefined) };
}

export function googleEventRange(event: GoogleEvent, allowPoint = false) {
  let start: string;
  let end: string;
  if (event.start?.date && event.end?.date && isCalendarDay(event.start.date) && isCalendarDay(event.end.date)) {
    start = event.start.date;
    end = shiftDay(event.end.date, -1);
  } else {
    const first = googleEventTimestamp(event.start);
    const last = googleEventTimestamp(event.end);
    // Some confirmed Rover stays sync as a single timestamp. Count its local day.
    const roverPoint = allowPoint && last === first;
    if (!(last > first || roverPoint)) throw new Error("Invalid Google Calendar event span");
    start = omahaToday(new Date(first));
    end = roverPoint ? start : omahaToday(new Date(last - 1));
  }
  if (end < start) throw new Error("Invalid Google Calendar event dates");
  return { start, end };
}

export function occupiedDates(event: GoogleEvent, from: string, through: string, allowPoint = false): string[] {
  const { start, end } = googleEventRange(event, allowPoint);
  const result: string[] = [];
  for (let date = start < from ? from : start; date <= end && date <= through; date = shiftDay(date, 1)) {
    result.push(date);
    if (date === through || date === end) break;
  }
  return result;
}

export function googleEventTimestamp(value?: GoogleEventDate) {
  const text = value?.dateTime;
  if (!text) return NaN;
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(text)) return Temporal.Instant.from(text).epochMilliseconds;
  if (!value.timeZone) return NaN;
  return Temporal.ZonedDateTime.from(text + "[" + value.timeZone + "]", {
    disambiguation: "reject",
  }).epochMilliseconds;
}

type RoverLeg = {
  id: string; kind: "dropoff" | "pickup"; name: string; dogs?: number;
  start: number; end: number; date: string;
};

export function roverUnpairedRange(leg: Pick<RoverLeg, "date" | "kind">) {
  return leg.kind === "dropoff" ? { start: leg.date, end: advanceBookingDate(leg.date, roverHandoffLookaroundDays) } :
    { start: shiftDay(leg.date, -roverHandoffLookaroundDays), end: leg.date };
}

export function projectRoverHandoffs(events: GoogleEvent[], settings: GoogleSettings) {
  const ordinary: GoogleEvent[] = [];
  const grouped = new Map<string, RoverLeg[]>();
  const seen = new Set<string>();
  const invalid: Pick<RoverLeg, "date" | "kind">[] = [];
  for (const event of events) {
    const title = event.summary ?? "";
    const separator = title.lastIndexOf(": ");
    const label = title.slice(separator < 0 ? 0 : separator + 2);
    const match = /^\[\s*(drop[ -]?off|pick[ -]?up)\s*\]/i.exec(label);
    if (!match || event.extendedProperties?.private?.dogDenBooking) {
      ordinary.push(event);
      continue;
    }
    const care = bookingOccupancy(event, settings, true);
    if (event.status !== "confirmed" || !care) continue;
    if (care.service !== "boarding" || !event.id) {
      ordinary.push(event);
      continue;
    }
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    const kind = /^drop/i.test(match[1]) ? "dropoff" : "pickup";
    let date = event.start?.dateTime?.slice(0, 10) ?? event.start?.date ?? "";
    try {
      const start = googleEventTimestamp(event.start);
      const end = googleEventTimestamp(event.end);
      if (Number.isFinite(start)) date = omahaToday(new Date(start));
      if (!Number.isFinite(start) || !(end >= start)) throw new Error("Incomplete Rover handoff time");
      const name = (separator < 0 ? "" : title.slice(0, separator).split(" / ")[0].trim()) || "Rover booking";
      // Use the same conversation ID on both copies. Never merge solely by dog name.
      const link = /https?:\/\/r\.rover\.com\/([a-zA-Z0-9_-]+)(?=[\s/"'<]|$)/i.exec(event.description ?? "")?.[1];
      const group = link ? "link:" + link : "event:" + event.id;
      const legs = grouped.get(group) ?? [];
      if (!legs.some(leg => leg.kind === kind && leg.start === start && leg.end === end && leg.name === name)) {
        legs.push({ id: event.id, start, end, date, kind, name, dogs: care.dogs });
        grouped.set(group, legs);
      }
    } catch {
      invalid.push({ date, kind });
    }
  }
  const stays: { dropoff: RoverLeg; pickup: RoverLeg; dogs?: number }[] = [];
  const unpaired: RoverLeg[] = [];
  for (const legs of grouped.values()) {
    legs.sort((a, b) => a.start - b.start);
    const valid = legs.length % 2 === 0 && legs.every((leg, i) => i % 2 === 0 ?
      leg.kind === "dropoff" : leg.kind === "pickup" && legs[i - 1].start < leg.start &&
        legs[i - 1].name.toLocaleLowerCase("en-US") === leg.name.toLocaleLowerCase("en-US"));
    if (!valid) {
      unpaired.push(...legs);
      continue;
    }
    for (let i = 0; i < legs.length; i += 2) {
      const [dropoff, pickup] = [legs[i], legs[i + 1]];
      stays.push({ dropoff, pickup, dogs: dropoff.dogs === pickup.dogs ? dropoff.dogs : undefined });
    }
  }
  return { ordinary, stays, unpaired, invalid };
}

export function indexGoogleBookings(
  streams: { events: GoogleEvent[]; canBeRover: boolean }[],
  settings: GoogleSettings,
  today: string,
  through: string,
) {
  const dates: Record<string, BookedDogs[]> = {};
  for (const { events, canBeRover } of streams) {
    const projection = canBeRover ? projectRoverHandoffs(events, settings) : null;
    for (const { dropoff, pickup, dogs } of projection?.stays ?? []) {
      for (let day = dropoff.date < today ? today : dropoff.date; day <= pickup.date && day <= through; day = shiftDay(day, 1)) {
        (dates[day] ??= []).push({ service: "boarding", dogs });
        if (day === through || day === pickup.date) break;
      }
    }
    for (const leg of [...(projection?.unpaired ?? []), ...(projection?.invalid ?? [])]) {
      if (!isCalendarDay(leg.date)) throw new Error("Invalid Rover handoff date");
      const { start: first, end: last } = roverUnpairedRange(leg);
      for (let day = first < today ? today : first; day <= last && day <= through; day = shiftDay(day, 1)) {
        (dates[day] ??= []).push({ service: "boarding" });
        if (day === through || day === last) break;
      }
    }
    const ids = new Set<string>();
    for (const event of projection?.ordinary ?? events) {
      if (!event.id) {
        if (event.status === "cancelled") continue;
        throw new Error("Invalid Google Calendar event ID");
      }
      if (ids.has(event.id)) continue;
      ids.add(event.id);
      const visit = bookingOccupancy(event, settings, canBeRover);
      if (!visit) continue;
      const confirmedRoverStay = canBeRover && event.status === "confirmed" && visit.service !== undefined &&
        !event.extendedProperties?.private?.dogDenBooking;
      for (const day of occupiedDates(event, today, through, confirmedRoverStay)) {
        (dates[day] ??= []).push(visit);
      }
    }
  }
  return dates;
}
