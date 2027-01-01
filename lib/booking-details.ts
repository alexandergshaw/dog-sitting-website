import { Temporal } from "@js-temporal/polyfill";
import { advanceBookingDate, calendarDayCount, finalCalendarDate, maxCapacity, omahaToday, validDogCount, weeklyRule, type CareService } from "./availability";

export const omahaTimeZone = "America/Chicago";
export const bookingHandoffTimePattern = /^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/;
export function ongoingHandoffTimeAllowed(weekdays: number[] | undefined, time: string) {
  // Sunday windows in these hours can fall inside Omaha's skipped/repeated clock time.
  return !weekdays?.includes(0) || time < "01:00" || time >= "03:30";
}

export function weeklyHandoffRule(weekdays: number[], scheduled: string, windowStart: string) {
  return weeklyRule(weekdays, omahaToday(new Date(windowStart)) < scheduled.slice(0, 10) ? -1 : 0);
}
export const dogAgeLimit = 24;
export const dogBreedLimit = 80;

export function validDogField(value: unknown, limit: number): value is string | undefined {
  return value === undefined || (typeof value === "string" && value.length <= limit &&
    !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value));
}

type DogDetails = { dogName: string; weight: number; crateTrained: boolean; age?: string; breed?: string };
export type BookingDetails = DogDetails & { additionalDogs?: DogDetails[]; dropoff: string; pickup: string };

export function bookingDogs({ dogName, weight, crateTrained, age, breed, additionalDogs }: BookingDetails): DogDetails[] {
  return [{ dogName, weight, crateTrained, ...(age && { age }), ...(breed && { breed }) }, ...(additionalDogs ?? [])];
}

const dogListFormat = new Intl.ListFormat("en-US", { type: "conjunction" });

export function bookingDogNames(details: BookingDetails) {
  return dogListFormat.format(bookingDogs(details).map(dog => dog.dogName));
}

function text(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function centralDateTime(value: string) {
  return Temporal.PlainDateTime.from(value).toZonedDateTime(omahaTimeZone, { disambiguation: "reject" });
}

function parseDog(dogName: unknown, weight: unknown, crateTrained: unknown, dogAge: unknown, dogBreed: unknown): DogDetails | null {
  if (typeof dogName !== "string" || !dogName.trim() || dogName.trim().length > 80 || /[\x00-\x1f\x7f]/.test(dogName) ||
    typeof weight !== "string" || !/^\d{1,3}(?:\.\d)?$/.test(weight) || Number(weight) <= 0 ||
    (crateTrained !== "yes" && crateTrained !== "no") ||
    !validDogField(dogAge, dogAgeLimit) || !validDogField(dogBreed, dogBreedLimit)) return null;
  const age = dogAge?.trim();
  const breed = dogBreed?.trim();
  return { dogName: dogName.trim(), weight: Number(weight), crateTrained: crateTrained === "yes",
    ...(age && { age }), ...(breed && { breed }) };
}

function parseAdditionalDogs(form: FormData): DogDetails[] | null {
  if (!form.has("additionalDogs")) return [];
  const raw = form.get("additionalDogs");
  if (form.getAll("additionalDogs").length !== 1 || typeof raw !== "string" || raw.length > maxCapacity * 600) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !validDogCount(parsed.length + 1)) return null;
    const dogs: DogDetails[] = [];
    for (const dog of parsed) {
      if (!dog || typeof dog !== "object") return null;
      const details = parseDog(dog.dogName, dog.dogWeight, dog.crateTrained, dog.dogAge, dog.dogBreed);
      if (!details) return null;
      dogs.push(details);
    }
    return dogs;
  } catch {
    return null;
  }
}

export function requestDetails(form: FormData, service: CareService, first: string, today: string) {
  const lengthText = text(form, "duration");
  const length = /^\d+$/.test(lengthText) ? Number(lengthText) : NaN;
  if (!Number.isSafeInteger(length) || length < 1) return null;
  const offset = length - Number(service === "daycare");
  // Reserve the exclusive end of the all-day Google event. Validate before adding
  // so an overflowing duration can never wrap or silently shorten a stay.
  if (offset >= calendarDayCount(first, finalCalendarDate, today) - 1) return null;
  const last = advanceBookingDate(first, offset);

  if (form.getAll("dogAge").length > 1 || form.getAll("dogBreed").length > 1) return null;
  const firstDog = parseDog(text(form, "dogName"), text(form, "dogWeight"), text(form, "crateTrained"),
    form.get("dogAge") ?? undefined, form.get("dogBreed") ?? undefined);
  const additionalDogs = parseAdditionalDogs(form);
  const dropoff = text(form, "dropoffTime");
  const pickup = text(form, "pickupTime");
  if (!firstDog || !additionalDogs || !bookingHandoffTimePattern.test(dropoff) || !bookingHandoffTimePattern.test(pickup)) return null;

  try {
    const dropoffDate = first + "T" + dropoff;
    const pickupDate = last + "T" + pickup;
    const start = centralDateTime(dropoffDate).epochMilliseconds;
    if (start < Date.now() || start >= centralDateTime(pickupDate).epochMilliseconds) return null;
    const details: BookingDetails = { ...firstDog, dropoff: dropoffDate, pickup: pickupDate,
      ...(additionalDogs.length > 0 && { additionalDogs }) };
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

const confirmationWindowFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

const handoffClock = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", minute: "2-digit" });

export function confirmationHandoff(time: string) {
  const range = handoffWindow(time);
  const start = new Date(range.start);
  const end = new Date(range.end);
  const date = time.slice(0, 10);
  const scheduled = handoffClock.format(omahaTimestamp(time));
  let window = handoffClock.formatRange(start, end);
  // Relative labels also work for every occurrence of a weekly booking.
  if (omahaToday(start) !== omahaToday(end)) {
    const from = handoffClock.format(start) + (omahaToday(start) < date ? " (previous day)" : "");
    const to = handoffClock.format(end) + (omahaToday(end) > date ? " (next day)" : "");
    window = from + " – " + to;
  }
  return { date, scheduled, window };
}

export function confirmationWindow(time: string) {
  const window = handoffWindow(time);
  return confirmationWindowFormat.formatRange(new Date(window.start), new Date(window.end));
}
