import { Temporal } from "@js-temporal/polyfill";
import { datesInRange, isCalendarDay, lastPublicDay, type CareService } from "./availability";

export const omahaTimeZone = "America/Chicago";
export type BookingDetails = { dogName: string; weight: number; crateTrained: boolean; dropoff: string; pickup: string };

function text(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function centralDateTime(value: string) {
  return Temporal.PlainDateTime.from(value).toZonedDateTime(omahaTimeZone, { disambiguation: "reject" });
}

export function requestDetails(form: FormData, service: CareService, first: string, today: string) {
  const lengthText = text(form, "duration");
  const length = /^\d{1,3}$/.test(lengthText) ? Number(lengthText) : NaN;
  if (!isCalendarDay(first) || !(length >= 1 && length <= 92)) return null;
  const last = Temporal.PlainDate.from(first).add({ days: length - (service === "daycare" ? 1 : 0) }).toString();
  if (last > lastPublicDay(today) || !datesInRange(first, last, today).length) return null;

  const dogName = text(form, "dogName");
  const weight = text(form, "dogWeight");
  const crate = text(form, "crateTrained");
  const dropoff = text(form, "dropoffTime");
  const pickup = text(form, "pickupTime");
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!dogName || dogName.length > 80 || /[\x00-\x1f\x7f]/.test(dogName) ||
    !/^\d{1,3}(?:\.\d)?$/.test(weight) || Number(weight) <= 0 ||
    (crate !== "yes" && crate !== "no") || !time.test(dropoff) || !time.test(pickup)) return null;

  try {
    const dropoffDate = first + "T" + dropoff;
    const pickupDate = last + "T" + pickup;
    const start = centralDateTime(dropoffDate).epochMilliseconds;
    if (start < Date.now() || start >= centralDateTime(pickupDate).epochMilliseconds) return null;
    const details: BookingDetails = { dogName, weight: Number(weight), crateTrained: crate === "yes",
      dropoff: dropoffDate, pickup: pickupDate };
    return { last, details };
  } catch {
    return null;
  }
}

export function handoffWindow(scheduled: string) {
  const time = centralDateTime(scheduled);
  return {
    start: time.subtract({ minutes: 30 }).toInstant().toString(),
    end: time.add({ minutes: 30 }).toInstant().toString(),
  };
}

export function omahaTimestamp(scheduled: string) {
  return centralDateTime(scheduled).epochMilliseconds;
}

export function daycareVisitDetails(details: BookingDetails, date: string): BookingDetails | null {
  const dropoff = date + details.dropoff.slice(10);
  const pickup = date + details.pickup.slice(10);
  try {
    return omahaTimestamp(dropoff) < omahaTimestamp(pickup) ? { ...details, dropoff, pickup } : null;
  } catch {
    return null;
  }
}

const localDisplay = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

export function describeLocalTime(time: string) {
  return localDisplay.format(centralDateTime(time).epochMilliseconds);
}

export function retimedDetails(form: FormData, details: BookingDetails, first: string, last: string) {
  const dropoffTime = text(form, "dropoffTime");
  const pickupTime = text(form, "pickupTime");
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dropoffTime) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(pickupTime)) return null;
  const dropoff = first + "T" + dropoffTime;
  const pickup = last + "T" + pickupTime;
  try {
    if (centralDateTime(dropoff).epochMilliseconds >= centralDateTime(pickup).epochMilliseconds) return null;
    return { ...details, dropoff, pickup };
  } catch {
    return null;
  }
}
