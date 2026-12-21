import { createHmac, timingSafeEqual } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { daycareVisitDetails, handoffWindow, omahaTimeZone, weeklyHandoffRule } from "./booking-details";
import type { BookingRequest } from "./booking-requests";
import { serviceLabel } from "./google-bookings";
import { siteUrl } from "./site";

export function bookingCalendarToken(id: string) {
  const key = process.env.DOG_DEN_ADMIN_ACCESS_KEY;
  return key ? createHmac("sha256", key).update("booking-calendar/v1:" + id).digest("base64url") : null;
}

export function canDownloadBookingCalendar(id: string, token: string | null) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) || !token || !/^[\w-]{43}$/.test(token)) return false;
  const expected = bookingCalendarToken(id);
  return expected !== null && timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

export function bookingCalendarUrl(id: string) {
  const token = bookingCalendarToken(id);
  return token ? siteUrl + "/api/booking-calendar/" + id + "?key=" + token : null;
}

function stamp(value: string) {
  return new Date(value).toISOString().replace(/[:-]|\.\d{3}/g, "");
}

function localStamp(value: string) {
  return Temporal.Instant.from(value).toZonedDateTimeISO(omahaTimeZone).toPlainDateTime()
    .toString({ smallestUnit: "second" }).replace(/[:-]/g, "");
}

const omahaCalendarZone = [
  "BEGIN:VTIMEZONE", "TZID:" + omahaTimeZone,
  "BEGIN:DAYLIGHT", "DTSTART:20070311T020000", "TZOFFSETFROM:-0600", "TZOFFSETTO:-0500",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "DTSTART:20071104T020000", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0600",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD", "END:VTIMEZONE",
];

function fold(line: string) {
  let width = 0;
  let result = "";
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (width + bytes > 75) {
      result += "\r\n ";
      width = 1;
    }
    result += character;
    width += bytes;
  }
  return result;
}

export function bookingCalendarFile(booking: BookingRequest) {
  const details = booking.details;
  if (!details) return null;
  const times = booking.visits && !booking.ongoing ? booking.visits.map(date => daycareVisitDetails(details, date)) : [details];
  const exceptions = Object.values(booking.visitExceptions ?? {});
  const sequence = (booking.confirmationEmail?.version ?? 0) + exceptions.reduce((sum, exception) => sum + (exception.version ?? 1), 0);
  const events = times.flatMap((visit) => {
    if (!visit) throw new Error("Invalid booking handoff");
    return (["dropoff", "pickup"] as const).flatMap(kind => {
      const { start, end } = handoffWindow(visit[kind]);
      const visitKey = visit.dropoff.slice(0, 10);
      const uid = "UID:" + booking.id + "-" + visitKey + "-" + kind + "@omahadogden.com";
      const common = [
        uid,
        "DTSTAMP:" + stamp(new Date(booking.confirmationEmail?.approvedAt ?? booking.createdAt).toISOString()),
        "SEQUENCE:" + sequence,
        "SUMMARY:Omaha Dog Den " + (kind === "dropoff" ? "Drop-Off" : "Pickup"),
        "DESCRIPTION:" + serviceLabel[booking.service] + "\\nHandoff window at Omaha Dog Den in Elkhorn.",
        "LOCATION:Omaha Dog Den\\, Elkhorn\\, Nebraska",
      ];
      return [
        "BEGIN:VEVENT",
        ...common,
        ...(booking.ongoing ? ["DTSTART;TZID=" + omahaTimeZone + ":" + localStamp(start), "DURATION:PT1H",
          weeklyHandoffRule(booking.ongoing, visit[kind], start),
          ...exceptions.filter(exception => !exception.times).map(exception =>
            "EXDATE;TZID=" + omahaTimeZone + ":" + localStamp(exception.instances[kind].originalStart)),
        ] : ["DTSTART:" + stamp(start), "DTEND:" + stamp(end)]),
        "END:VEVENT",
        ...(booking.ongoing ? exceptions.flatMap(exception => exception.times ? [
          "BEGIN:VEVENT", ...common,
          "RECURRENCE-ID;TZID=" + omahaTimeZone + ":" + localStamp(exception.instances[kind].originalStart),
          "DTSTART:" + stamp(handoffWindow(exception.times[kind]).start),
          "DURATION:PT1H", "END:VEVENT",
        ] : []) : []),
      ];
    });
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Omaha Dog Den//Booking Handoffs//EN",
    "CALSCALE:GREGORIAN", ...(booking.ongoing ? omahaCalendarZone : []), ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}
