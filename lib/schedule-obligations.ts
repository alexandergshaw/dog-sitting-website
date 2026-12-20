import { randomUUID } from "node:crypto";
import { scheduleWeek } from "./admin-schedule";
import { isCalendarDay } from "./availability";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import { omahaTimestamp } from "./booking-details";

export const obligationKinds = ["Care Task", "Meet-and-Greet", "Drive", "Other"] as const;
type Fields = { date: string; title: string; kind: typeof obligationKinds[number]; start: string; end: string };
export type ScheduleObligation = Fields & { id: string; revision: string };
const path = "calendar/schedule-obligations-v1.json";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function scheduleDate(value: string, today: string) {
  return isCalendarDay(value) && scheduleWeek(value, today).dates.includes(value) ? value : undefined;
}

function readObligations() {
  return readAdminDocument<ScheduleObligation[]>(path, []);
}

export async function loadScheduleObligations() {
  const { data } = await readObligations();
  return { draft: randomUUID(), items: [...data].sort((a, b) =>
    (a.start || "24:00").localeCompare(b.start || "24:00") || a.title.localeCompare(b.title)) };
}

function fieldsFromForm(form: FormData, today: string): Fields | undefined {
  const date = scheduleDate(String(form.get("date") ?? ""), today);
  const title = String(form.get("title") ?? "").trim();
  const kind = obligationKinds.find(option => option === form.get("kind"));
  const start = String(form.get("start") ?? "");
  const end = String(form.get("end") ?? "");
  if (!date || !title || title.length > 120 || Array.from(title).some(char => char.charCodeAt(0) < 32) ||
      !kind || (start && !clock.test(start)) || (end && (!clock.test(end) || !start || end <= start))) return;
  try {
    if (start) omahaTimestamp(date + "T" + start);
    if (end) omahaTimestamp(date + "T" + end);
  } catch {
    return;
  }
  return { date, title, kind, start, end };
}

export async function updateScheduleObligation(form: FormData, today: string) {
  const id = String(form.get("id") ?? "");
  const revision = String(form.get("revision") ?? "");
  const date = scheduleDate(String(form.get("originalDate") ?? ""), today) ?? today;
  const intent = form.get("intent");
  const fields = intent === "save" ? fieldsFromForm(form, today) : undefined;
  if (!uuid.test(id) || (revision && !uuid.test(revision)) ||
      (revision && form.get("originalDate") !== date) ||
      (intent === "remove" ? !revision : !fields)) return { status: "obligation-invalid", date };

  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readObligations();
    const entry = current.data.find(item => item.id === id);
    if (entry && fields && !revision && Object.keys(fields).every(key => {
      const name = key as keyof Fields;
      return fields[name] === entry[name];
    })) return { status: "obligation-saved", date: entry.date };
    if (entry ? entry.revision !== revision || entry.date !== date : revision !== "") {
      return { status: "obligation-conflict", date };
    }
    const next = current.data.filter(item => item.id !== id);
    if (fields) next.push({ ...fields, id, revision: randomUUID() });
    if (await writeAdminDocument(path, next, current.revision)) {
      return { status: fields ? "obligation-saved" : "obligation-removed", date: fields?.date ?? date };
    }
  }
  return { status: "obligation-conflict", date };
}
