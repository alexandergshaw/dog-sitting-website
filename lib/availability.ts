export type Capacity = { capacity: number; booked: number };
export type DayPlan =
  | { mode: "shared"; shared: Capacity }
  | { mode: "separate"; daycare: Capacity; boarding: Capacity };
export type CalendarPlans = Record<string, DayPlan>;
export type DailySlots =
  | { shared: number }
  | { daycare: number; boarding: number };

export const maxCapacity = 100;
const centralDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
});

export function omahaToday(now = new Date()): string {
  const parts = Object.fromEntries(centralDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return [parts.year, parts.month, parts.day].join("-");
}

export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function datesInRange(start: string, end: string, today: string): string[] {
  if (!isCalendarDay(start) || !isCalendarDay(end) || start < today || end < start) return [];
  const first = Date.parse(start + "T00:00:00Z");
  const last = Date.parse(end + "T00:00:00Z");
  const days = (last - first) / 86_400_000 + 1;
  const limit = Date.parse(today + "T00:00:00Z") + 730 * 86_400_000;
  if (days > 366 || last > limit) return [];
  return Array.from({ length: days }, (_, index) =>
    new Date(first + index * 86_400_000).toISOString().slice(0, 10));
}

function isCapacity(value: unknown): value is Capacity {
  if (!value || typeof value !== "object" || !("capacity" in value) || !("booked" in value)) return false;
  return [value.capacity, value.booked].every(
    (count) => typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= maxCapacity,
  );
}

export function isDayPlan(value: unknown): value is DayPlan {
  if (!value || typeof value !== "object" || !("mode" in value)) return false;
  if (value.mode === "shared") return "shared" in value && isCapacity(value.shared);
  return value.mode === "separate" && "daycare" in value && "boarding" in value &&
    isCapacity(value.daycare) && isCapacity(value.boarding);
}

export function readDayPlan(form: FormData): DayPlan | null {
  const count = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : NaN;
  };
  const pair = (key: string) => ({ capacity: count(key + "Capacity"), booked: count(key + "Booked") });
  const mode = form.get("mode");
  const plan = mode === "shared" ? { mode, shared: pair("shared") } :
    { mode, daycare: pair("daycare"), boarding: pair("boarding") };
  return isDayPlan(plan) ? plan : null;
}

export function publicSlots(plans: CalendarPlans, today: string): Record<string, DailySlots> {
  const [year, month] = today.split("-").map(Number);
  const through = new Date(Date.UTC(year, month + 2, 0)).toISOString().slice(0, 10);
  const open = ({ capacity, booked }: Capacity) => Math.max(0, capacity - booked);
  const result: Record<string, DailySlots> = {};
  for (const [date, plan] of Object.entries(plans)) {
    if (date < today || date > through || !isCalendarDay(date) || !isDayPlan(plan)) continue;
    result[date] = plan.mode === "shared" ? { shared: open(plan.shared) } :
      { daycare: open(plan.daycare), boarding: open(plan.boarding) };
  }
  return result;
}
