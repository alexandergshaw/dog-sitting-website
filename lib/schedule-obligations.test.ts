import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import { loadScheduleObligations, updateScheduleObligation, type ScheduleObligation } from "./schedule-obligations";

vi.mock("./admin-store", () => ({ readAdminDocument: vi.fn(), writeAdminDocument: vi.fn() }));

const today = "2026-12-20";
const invalidFields: Record<string, string>[] = [
  { date: "2027-03-14", start: "02:15", end: "03:30" },
  { date: "2027-02-29" },
  { date: "10000-01-01" },
  { end: "13:00" },
  { start: "" },
  { title: " " },
  { kind: "Calendar Event" },
];
let items: ScheduleObligation[];
let version: number;

function input(overrides: Record<string, string> = {}) {
  const form = new FormData();
  const values = {
    id: randomUUID(), intent: "save", revision: "", originalDate: today, date: today,
    title: "Meet Milo", kind: "Meet-and-Greet", start: "14:00", end: "14:30", ...overrides,
  };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

beforeEach(() => {
  items = [];
  version = 0;
  vi.mocked(readAdminDocument).mockImplementation(async <T>() => ({
    data: structuredClone(items) as T, revision: String(version),
  }));
  vi.mocked(writeAdminDocument).mockImplementation(async (_path, next, expected) => {
    if (expected !== String(version)) return false;
    items = structuredClone(next) as ScheduleObligation[];
    version++;
    return true;
  });
});

describe("private schedule obligations", () => {
  it("creates once and sorts timed obligations before untimed ones", async () => {
    const { draft } = await loadScheduleObligations();
    const form = input({ id: draft, title: "  Meet Milo  " });
    expect(await updateScheduleObligation(form, today)).toEqual({ status: "obligation-saved", date: today });
    expect(await updateScheduleObligation(form, today)).toEqual({ status: "obligation-saved", date: today });
    expect(items).toHaveLength(1);
    await updateScheduleObligation(input({ title: "A note", start: "", end: "" }), today);
    await updateScheduleObligation(input({ title: "Morning Drive", kind: "Drive", start: "08:00", end: "" }), today);
    expect((await loadScheduleObligations()).items.map(item => item.title)).toEqual(["Morning Drive", "Meet Milo", "A note"]);
  });

  it("saves an obligation on a far-future calendar date", async () => {
    const date = "2040-01-01";
    expect(await updateScheduleObligation(input({ date }), today)).toEqual({ status: "obligation-saved", date });
    expect(items[0]).toMatchObject({ date, title: "Meet Milo" });
  });

  it("moves an obligation and rejects deletion from a stale tab", async () => {
    await updateScheduleObligation(input(), today);
    const old = items[0];
    const tomorrow = "2026-12-21";
    expect(await updateScheduleObligation(input({ id: old.id, revision: old.revision, date: tomorrow }), today))
      .toEqual({ status: "obligation-saved", date: tomorrow });
    const remove = input({ id: old.id, revision: old.revision, intent: "remove" });
    expect(await updateScheduleObligation(remove, today)).toEqual({ status: "obligation-conflict", date: today });
    remove.set("revision", items[0].revision);
    expect((await updateScheduleObligation(remove, today)).status).toBe("obligation-conflict");
    remove.set("originalDate", tomorrow);
    expect(await updateScheduleObligation(remove, today)).toEqual({ status: "obligation-removed", date: tomorrow });
    expect(items).toEqual([]);
  });

  it("retries a document race without discarding changes to a different obligation", async () => {
    const other = randomUUID();
    vi.mocked(writeAdminDocument).mockImplementationOnce(async () => {
      items.push({ id: other, revision: randomUUID(), date: today, title: "Existing", kind: "Other", start: "", end: "" });
      version++;
      return false;
    });
    expect((await updateScheduleObligation(input(), today)).status).toBe("obligation-saved");
    expect(items.map(item => item.title)).toEqual(["Existing", "Meet Milo"]);
  });

  it.each(invalidFields)("rejects invalid date, time or fields %j", async overrides => {
    expect((await updateScheduleObligation(input(overrides), today)).status).toBe("obligation-invalid");
    expect(items).toEqual([]);
  });
});
