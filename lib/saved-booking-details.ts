import { maxCapacity } from "./availability";
import { bookingHandoffTimePattern } from "./booking-details";
import { completeDog, isDogDraft, type DogDraft, type HandoffTimes } from "./booking-handoff";

export type SavedBookingDetails = HandoffTimes & { dogs: DogDraft[]; email: string };
const storageKey = "omaha-dog-den:saved-details:v1";
const savedLifetime = 90 * 24 * 60 * 60_000;

function safeTime(value: unknown) {
  return typeof value === "string" && bookingHandoffTimePattern.test(value) ? value : "";
}

function safeEmail(value: unknown) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : "";
}

export function emptyDog(dog: DogDraft) {
  return !dog.dogName && !dog.dogWeight && !dog.crateTrained;
}

export function readSavedBookingDetails(storage: Storage, now = Date.now()): SavedBookingDetails | null {
  const raw = storage.getItem(storageKey);
  if (!raw || raw.length > 100_000) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || !("savedAt" in value) || typeof value.savedAt !== "number" ||
    value.savedAt > now) return null;
  if (now - value.savedAt >= savedLifetime) {
    storage.removeItem(storageKey);
    return null;
  }
  if (!("dogs" in value) || !Array.isArray(value.dogs) || value.dogs.length > maxCapacity ||
    !value.dogs.every(dog => isDogDraft(dog) && completeDog(dog))) return null;
  const email = safeEmail("email" in value ? value.email : null);
  const dropoffTime = safeTime("dropoffTime" in value ? value.dropoffTime : null);
  const pickupTime = safeTime("pickupTime" in value ? value.pickupTime : null);
  const dogs = value.dogs.map(({ dogName, dogWeight, crateTrained }) => ({ dogName, dogWeight, crateTrained }));
  return { dogs, email, dropoffTime, pickupTime };
}

export function saveBookingDetails(storage: Storage, details: SavedBookingDetails, includeEmail: boolean | undefined, now = Date.now()) {
  const previous = readSavedBookingDetails(storage, now);
  const current = details.dogs.filter(completeDog).map(({ dogName, dogWeight, crateTrained }) => ({
    dogName: dogName.trim(), dogWeight: String(Number(dogWeight)), crateTrained,
  }));
  const currentEmail = details.email.trim();
  const email = includeEmail === false ? "" :
    includeEmail && currentEmail ? safeEmail(currentEmail) || previous?.email || "" : previous?.email ?? "";
  const dropoffTime = safeTime(details.dropoffTime);
  const pickupTime = safeTime(details.pickupTime);
  const clearingEmail = includeEmail === false && Boolean(previous?.email);
  if (!current.length && !dropoffTime && !pickupTime && !email && !clearingEmail) return null;

  const existing = [...(previous?.dogs ?? [])];
  // Match one occurrence at a time so a pair of dogs with the same details survives a save.
  for (const dog of current) {
    const index = existing.findIndex(item => item.dogName === dog.dogName && item.dogWeight === dog.dogWeight &&
      item.crateTrained === dog.crateTrained);
    if (index >= 0) existing.splice(index, 1);
  }
  const saved = {
    dogs: [...current, ...existing].slice(0, maxCapacity),
    email,
    dropoffTime: dropoffTime || previous?.dropoffTime || "",
    pickupTime: pickupTime || previous?.pickupTime || "",
  };
  storage.setItem(storageKey, JSON.stringify({ ...saved, savedAt: now }));
  return saved;
}

export function forgetBookingDetails(storage: Storage) {
  storage.removeItem(storageKey);
}
