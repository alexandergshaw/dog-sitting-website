import { describe, expect, it, vi } from "vitest";
import { readDogs, saveDogs, savedDogsKey } from "./saved-booking-details";
import { maxCapacity } from "./availability";

const day = 86_400_000;
const now = 10.5 * day;
const draft = { dogName: "Private name", dogWeight: "12.5", crateTrained: "yes", phone: "4025550143",
  email: "guest@example.invalid", date: "2035-05-09", dropoffTime: "08:15", note: "not for storage" };
const valid = { dogs: [{ pounds: 12.5, crate: true }], expiresDay: 40 };

function store(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, value); },
    removeItem: key => { map.delete(key); },
  };
}

describe("private rebooking preset", () => {
  it("projects only numeric weights, crate answers and one coarse expiry without identifiers", () => {
    const storage = store();
    expect(saveDogs(storage, [draft], now)).toEqual(valid);
    expect(storage.getItem(savedDogsKey)).toBe(JSON.stringify(valid));
    expect(readDogs(storage, now + day)).toEqual(valid);
  });

  it("replaces a single group and preserves identical dogs without keeping history", () => {
    const storage = store();
    saveDogs(storage, [draft], now);
    const second = { ...draft, dogWeight: "20.0", crateTrained: "no" };
    saveDogs(storage, [second, second], now + day);
    expect(readDogs(storage, now + day)).toEqual({
      dogs: [{ pounds: 20, crate: false }, { pounds: 20, crate: false }], expiresDay: 41,
    });
    expect(storage.getItem(savedDogsKey)).not.toContain("12.5");
  });

  it("does not refresh expiry on reads and removes stale records at the cutoff", () => {
    const storage = store();
    saveDogs(storage, [draft], now);
    expect(readDogs(storage, 40 * day - 1)).toEqual(valid);
    expect(readDogs(storage, 40 * day)).toBeNull();
    expect(storage.getItem(savedDogsKey)).toBeNull();
  });

  it("requires valid answers for every dog before replacing a preset", () => {
    const storage = store();
    saveDogs(storage, [draft], now);
    for (const bad of [{ crateTrained: "" }, { crateTrained: "maybe" }, { dogWeight: "0" }, { dogWeight: "20.1" },
      { dogWeight: "0.01" }, { dogWeight: "3.14" }, { dogWeight: "not a number" }]) {
      expect(saveDogs(storage, [draft, { ...draft, ...bad }], now)).toBeNull();
    }
    expect(saveDogs(storage, [], now)).toBeNull();
    expect(saveDogs(storage, Array(maxCapacity + 1).fill(draft), now)).toBeNull();
    expect(readDogs(storage, now)).toEqual(valid);
  });

  it.each([
    "broken", "null", "x".repeat(5000), JSON.stringify({ ...valid, expiresDay: 41 }),
    JSON.stringify({ ...valid, email: draft.email }), JSON.stringify({ ...valid, dogs: [] }),
    JSON.stringify({ ...valid, dogs: [{ ...valid.dogs[0], name: "private" }] }),
    JSON.stringify({ ...valid, dogs: [{ pounds: "15", crate: false }] }),
    JSON.stringify({ ...valid, dogs: [{ pounds: 15, crate: "no" }] }),
    JSON.stringify({ ...valid, dogs: Array(maxCapacity + 1).fill(valid.dogs[0]) }),
  ])("purges malformed, unexpected or overlong records, case %#", raw => {
    const storage = store();
    storage.setItem(savedDogsKey, raw);
    storage.setItem("other", "unrelated");
    expect(readDogs(storage, now)).toBeNull();
    expect(storage.getItem(savedDogsKey)).toBeNull();
    expect(storage.getItem("other")).toBe("unrelated");
  });

  it("does not report success if storage refuses the write", () => {
    const storage = store();
    vi.spyOn(storage, "setItem").mockImplementation(() => { throw new Error("Quota"); });
    expect(() => saveDogs(storage, [draft], now)).toThrow("Quota");
  });
});
