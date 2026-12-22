import { maxCapacity, recurringWeekdayNames, stayLength, type BookingStay } from "./availability";
import { bookingHandoffTimePattern, handoffWindow, omahaTimestamp, omahaTimeZone, ongoingHandoffTimeAllowed } from "./booking-details";
import type { DirectBookingChannel } from "./booking-channels";
import { withinBookingHours, type BookingHours } from "./booking-hours";

export type ExternalChannel = "nextdoor" | "rover";
export type BookingChannel = DirectBookingChannel | "rover";
export type DogDraft = { dogName: string; dogWeight: string; crateTrained: string };
export type HandoffTimes = { dropoffTime: string; pickupTime: string };
export const emptyTimes: HandoffTimes = { dropoffTime: "", pickupTime: "" };
export type HandoffDraft = {
  channel: ExternalChannel;
  stay: BookingStay;
  times: HandoffTimes;
  dogs: DogDraft[];
};

export const blankDog: DogDraft = { dogName: "", dogWeight: "", crateTrained: "" };
const storageKey = "omaha-dog-den:booking-return:v1";
const returnLifetime = 30 * 60_000;
const bookingTimePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const weightPattern = /^\d{1,3}(?:\.\d)?$/;
const controlCharacters = /[\x00-\x1f\x7f]/;
const handoffFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const messageDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric",
});

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function isDogDraft(value: unknown): value is DogDraft {
  return isObject(value) && typeof value.dogName === "string" && value.dogName.length <= 80 &&
    !controlCharacters.test(value.dogName) && typeof value.dogWeight === "string" &&
    value.dogWeight.length <= 30 && !controlCharacters.test(value.dogWeight) &&
    (value.crateTrained === "" || value.crateTrained === "yes" || value.crateTrained === "no");
}

export function completeDog(dog: DogDraft) {
  return isDogDraft(dog) && Boolean(dog.dogName.trim() && weightPattern.test(dog.dogWeight) &&
    Number(dog.dogWeight) > 0 && dog.crateTrained);
}

function validTimes(value: unknown): value is HandoffTimes {
  return isObject(value) && [value.dropoffTime, value.pickupTime].every(time =>
    typeof time === "string" && (time === "" || bookingTimePattern.test(time)));
}

function validStay(value: unknown, today: string): value is BookingStay {
  return isObject(value) && (value.service === "boarding" || value.service === "daycare") &&
    typeof value.first === "string" && dayPattern.test(value.first) &&
    typeof value.last === "string" && dayPattern.test(value.last) &&
    stayLength(value as BookingStay, today) !== null;
}

export function storeHandoffDraft(draft: HandoffDraft, now = Date.now()) {
  try {
    // Project known fields only, including when the form draft contains an email.
    const { dropoffTime, pickupTime } = draft.times;
    sessionStorage.setItem(storageKey, JSON.stringify({ ...draft, times: { dropoffTime, pickupTime }, savedAt: now }));
    return true;
  } catch {
    return false;
  }
}

export function takeHandoffDraft(today: string, now = Date.now()): HandoffDraft | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    sessionStorage.removeItem(storageKey);
    if (raw.length > 32_000) return null;
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || (value.channel !== "nextdoor" && value.channel !== "rover") ||
      typeof value.savedAt !== "number" || value.savedAt > now || now - value.savedAt >= returnLifetime ||
      !validStay(value.stay, today) || !validTimes(value.times) || !Array.isArray(value.dogs) ||
      value.dogs.length > maxCapacity || !value.dogs.every(isDogDraft)) return null;
    const { dropoffTime, pickupTime } = value.times;
    return { channel: value.channel, stay: value.stay, times: {
      dropoffTime: bookingHandoffTimePattern.test(dropoffTime) ? dropoffTime : "",
      pickupTime: bookingHandoffTimePattern.test(pickupTime) ? pickupTime : "",
    }, dogs: value.dogs };
  } catch {
    return null;
  }
}

export function windowText(date: string, time: string) {
  if (!bookingTimePattern.test(time)) return "";
  try {
    const window = handoffWindow(date + "T" + time);
    return handoffFormat.formatRange(new Date(window.start), new Date(window.end));
  } catch {
    return "";
  }
}

export function bookingHandoffs(stay: BookingStay, { dropoffTime, pickupTime }: HandoffTimes) {
  const pickupDay = stay.visits ? stay.first : stay.last;
  const dropoff = windowText(stay.first, dropoffTime);
  const pickup = windowText(pickupDay, pickupTime);
  const valid = Boolean(dropoff && pickup && bookingHandoffTimePattern.test(dropoffTime) && bookingHandoffTimePattern.test(pickupTime) &&
    ongoingHandoffTimeAllowed(stay.ongoing, dropoffTime) && ongoingHandoffTimeAllowed(stay.ongoing, pickupTime) &&
    stay.first + dropoffTime < pickupDay + pickupTime &&
    (stay.visits?.every(date => windowText(date, dropoffTime) && windowText(date, pickupTime)) ?? true));
  return { pickupDay, dropoff, pickup, valid };
}

export function allowedTimes(ongoing: number[] | undefined, times: HandoffTimes, hours: BookingHours | null): HandoffTimes {
  return {
    dropoffTime: hours && withinBookingHours(hours, "dropoffTime", times.dropoffTime) &&
      ongoingHandoffTimeAllowed(ongoing, times.dropoffTime) ? times.dropoffTime : "",
    pickupTime: hours && withinBookingHours(hours, "pickupTime", times.pickupTime) &&
      ongoingHandoffTimeAllowed(ongoing, times.pickupTime) ? times.pickupTime : "",
  };
}

export function bookingTimeIssue(stay: BookingStay, times: HandoffTimes, channel: BookingChannel, now = Date.now()) {
  const { dropoffTime, pickupTime } = times;
  if (channel === "rover" && !dropoffTime && !pickupTime) return null;
  if (!dropoffTime) return { field: "dropoffTime", message: "Choose a drop-off time." };
  if (!pickupTime) return { field: "pickupTime", message: "Choose a pickup time." };
  if ((stay.visits || stay.first === stay.last) && pickupTime <= dropoffTime) {
    return { field: "pickupTime", message: "Choose a pickup time after drop-off." };
  }
  if (!bookingHandoffs(stay, times).valid) {
    return { field: "dropoffTime", message: "Choose valid times for all selected dates. Check for a clock change." };
  }
  if (omahaTimestamp(stay.first + "T" + dropoffTime) < now) {
    return { field: "dropoffTime", message: "Choose a drop-off time that’s still ahead." };
  }
  return null;
}

export function serviceLabel(stay: BookingStay): string {
  return stay.service === "boarding" ? "Overnight Boarding" : stay.visits ? "Weekly Doggy Daycare" : "Doggy Daycare";
}

export function bookingHandoffMessage(channel: ExternalChannel, stay: BookingStay, times: HandoffTimes, dogs: DogDraft[]) {
  const { dropoff, pickup, valid } = bookingHandoffs(stay, times);
  const count = stay.dogs ?? 1;
  if (channel === "nextdoor" && (!valid || dogs.length !== count || !dogs.every(completeDog))) return "";
  if (channel === "rover" && (times.dropoffTime || times.pickupTime) && !valid) return "";
  const date = (day: string) => messageDateFormat.format(new Date(day + "T00:00:00Z"));
  return [
    "Hi Alex and Sarah, I’d like to request " + serviceLabel(stay).toLowerCase() + ".",
    stay.ongoing ? "Weekly on " + recurringWeekdayNames(stay.ongoing) + ", starting " + date(stay.first) +
      ", with no end date." : stay.visits ? "Visit dates: " + stay.visits.map(date).join("; ") :
      "Dates: " + date(stay.first) + (stay.last === stay.first ? "" : " – " + date(stay.last)),
    `Dogs: ${count}`,
    ...(valid ? [
      "Drop-off window: " + dropoff + " Omaha time",
      "Pickup window: " + pickup + " Omaha time",
      ...(stay.visits ? ["The same handoff times apply to each visit."] : []),
    ] : []),
    ...(channel === "nextdoor" ? dogs.map(dog => dog.dogName.trim() + " · " + dog.dogWeight + " lb · " +
      (dog.crateTrained === "yes" ? "crate-trained" : "crate-trained: no")) : []),
    "Can you confirm whether these dates work? Thank you!",
  ].join("\n");
}
