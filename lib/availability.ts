export type Capacity = { capacity: number; booked: number };
export type DayPlan =
  | { mode: "shared"; shared: Capacity }
  | { mode: "separate"; daycare: Capacity; boarding: Capacity };
export type CalendarPlans = Record<string, DayPlan>;
export type DailySlots =
  | { shared: number }
  | { daycare?: number; boarding?: number };
export type CareService = "daycare" | "boarding";
export type BookingStay = { service: CareService; first: string; last: string; visits?: string[]; dogs?: number };
export type BookingConflict = { date: string; reason: "full" | "unknown" } |
  { date: string; reason: "insufficient"; available: number };
export const weeklyDaycareLimit = 56;
export type BookedDogs = { service?: CareService; dogs?: number };

export const maxCapacity = 100;
export function validDogCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= maxCapacity;
}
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

export function readDayPlan(form: FormData, capacityOnly = false): DayPlan | null {
  const count = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : NaN;
  };
  const pair = (key: string) => ({ capacity: count(key + "Capacity"), booked: capacityOnly ? 0 : count(key + "Booked") });
  const mode = form.get("mode");
  const plan = mode === "shared" ? { mode, shared: pair("shared") } :
    { mode, daycare: pair("daycare"), boarding: pair("boarding") };
  return isDayPlan(plan) ? plan : null;
}

export function lastPublicDay(today: string): string {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month + 2, 0)).toISOString().slice(0, 10);
}

export function slotsForService(entry: DailySlots | undefined, service: CareService) {
  return entry && ("shared" in entry ? entry.shared : entry[service]);
}

const bookingDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});

export function bookingDateText(date: string) {
  return bookingDateFormat.format(new Date(date + "T00:00:00Z"));
}

export function stayLength(stay: BookingStay, today: string): number | null {
  if (stay.dogs !== undefined && !validDogCount(stay.dogs)) return null;
  if (stay.visits !== undefined) {
    return stay.service === "daycare" && validDaycareVisits(stay.visits, today) &&
      stay.visits[0] === stay.first && stay.visits.at(-1) === stay.last ? stay.visits.length : null;
  }
  if (stay.last > lastPublicDay(today)) return null;
  const days = datesInRange(stay.first, stay.last, today).length;
  if (!days) return null;
  const length = days - (stay.service === "boarding" ? 1 : 0);
  return length >= 1 && length <= 92 ? length : null;
}

export function validDaycareVisits(value: unknown, today: string): value is string[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > weeklyDaycareLimit ||
    !value.every((day, index) => typeof day === "string" && isCalendarDay(day) &&
      (index === 0 || day > value[index - 1]))) return false;
  const first = value[0] as string;
  const last = value.at(-1) as string;
  return last <= lastPublicDay(today) && datesInRange(first, last, today).length <= weeklyDaycareLimit && first >= today;
}

export function bookingDays(stay: BookingStay, today: string) {
  return stay.visits ? stay.visits.filter(day => day >= today) : datesInRange(stay.first, stay.last, today);
}

export function unavailableBookingDays(stay: BookingStay, today: string, slots: Record<string, DailySlots>) {
  const dogs = stay.dogs ?? 1;
  return bookingDays(stay, today).flatMap<BookingConflict>(date => {
    const remaining = slotsForService(slots[date], stay.service);
    if (remaining === undefined) return [{ date, reason: "unknown" }];
    if (remaining === 0) return [{ date, reason: "full" }];
    return remaining < dogs ? [{ date, reason: "insufficient", available: remaining }] : [];
  });
}

export function stayOpening(stay: BookingStay, today: string, slots: Record<string, DailySlots>) {
  return unavailableBookingDays(stay, today, slots)[0] ?? null;
}

export function nextOpenStay(stay: BookingStay, today: string, slots: Record<string, DailySlots>): BookingStay | null {
  if (stay.visits) return null;
  const span = Date.parse(stay.last) - Date.parse(stay.first);
  for (const first of Object.keys(slots).sort()) {
    if (first <= stay.first) continue;
    const last = new Date(Date.parse(first) + span).toISOString().slice(0, 10);
    const option = { ...stay, first, last };
    if (stayLength(option, today) && !stayOpening(option, today, slots)) return option;
  }
  return null;
}

export function publicSlots(
  plans: CalendarPlans,
  today: string,
  bookedByDate: Record<string, BookedDogs[]> = {},
  dailyDefault: DayPlan | null = null,
): Record<string, DailySlots> {
  const through = lastPublicDay(today);
  const open = ({ capacity, booked }: Capacity) => Math.max(0, capacity - booked);
  function remaining(limit: Capacity, visits: BookedDogs[], service?: CareService) {
    const available = open(limit);
    if (!available) return 0;
    let total = available;
    for (const visit of visits) {
      if (visit.service && service && visit.service !== service) continue;
      if (visit.dogs === undefined || (service && !visit.service)) return undefined;
      total -= visit.dogs;
    }
    return Math.max(0, total);
  }
  const result: Record<string, DailySlots> = {};
  const dates = dailyDefault ? datesInRange(today, through, today) : Object.keys(plans);
  for (const date of dates) {
    const plan = plans[date] ?? dailyDefault;
    if (date < today || date > through || !isCalendarDay(date) || !isDayPlan(plan)) continue;
    const visits = bookedByDate[date] ?? [];
    if (plan.mode === "shared") {
      const shared = remaining(plan.shared, visits);
      if (shared !== undefined) result[date] = { shared };
    } else {
      const daycare = remaining(plan.daycare, visits, "daycare");
      const boarding = remaining(plan.boarding, visits, "boarding");
      if (daycare !== undefined || boarding !== undefined) result[date] = { daycare, boarding };
    }
  }
  return result;
}
