import { maxCapacity } from "./availability";
import type { DogDraft } from "./booking-handoff";

// A single opt-in preset. Never serialize a form, request, or dog draft.
export type SavedDog = { pounds: number; crate: boolean };
export type SavedDogs = { dogs: SavedDog[]; expiresDay: number };
export const savedDogsKey = "omaha-dog-den:saved-dogs:v2";
const day = 86_400_000;
const lifetime = 30;

function validWeight(weight: unknown): weight is number {
  return typeof weight === "number" && weight > 0 && weight <= 20 && Number.isInteger(weight * 10);
}

export function dogSettings(drafts: DogDraft[]): SavedDog[] | null {
  if (!drafts.length || drafts.length > maxCapacity) return null;
  const dogs: SavedDog[] = [];
  for (const { dogWeight, crateTrained } of drafts) {
    const pounds = Number(dogWeight);
    if (!validWeight(pounds) || (crateTrained !== "yes" && crateTrained !== "no")) return null;
    dogs.push({ pounds, crate: crateTrained === "yes" });
  }
  return dogs;
}

export function draftFromSettings(dog: SavedDog): DogDraft {
  return { dogName: "", dogWeight: String(dog.pounds), crateTrained: dog.crate ? "yes" : "no" };
}

export function saveDogs(storage: Storage, drafts: DogDraft[], now = Date.now()) {
  const dogs = dogSettings(drafts);
  if (!dogs) return null;
  const saved = { dogs, expiresDay: Math.floor(now / day) + lifetime };
  storage.setItem(savedDogsKey, JSON.stringify(saved));
  return saved;
}

export function readDogs(storage: Storage, now = Date.now()): SavedDogs | null {
  const raw = storage.getItem(savedDogsKey);
  if (raw === null) return null;
  const today = Math.floor(now / day);
  if (raw.length <= 4096) {
    try {
      const { dogs, expiresDay } = JSON.parse(raw);
      if (Number.isInteger(expiresDay) && expiresDay > today && expiresDay <= today + lifetime &&
        Array.isArray(dogs) && dogs.length > 0 && dogs.length <= maxCapacity &&
        dogs.every(dog => validWeight(dog?.pounds) && typeof dog.crate === "boolean")) {
        const saved = { dogs: dogs.map(({ pounds, crate }: SavedDog) => ({ pounds, crate })), expiresDay };
        // Reject additional fields, even in nested objects, and non-canonical input.
        if (JSON.stringify(saved) === raw) return saved;
      }
    } catch { /* Purge invalid JSON below. */ }
  }
  storage.removeItem(savedDogsKey);
  return null;
}
