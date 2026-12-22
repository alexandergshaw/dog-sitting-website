export type Capacity = { capacity: number; booked: number };
export type DayPlan =
  | { mode: "shared"; shared: Capacity }
  | { mode: "separate"; daycare: Capacity; boarding: Capacity };
export type CalendarPlans = Record<string, DayPlan>;
export type DailySlots =
  | { shared: number }
  | { daycare?: number; boarding?: number };
export type CareService = "daycare" | "boarding";
export type BookingStay = { service: CareService; first: string; last: string; visits?: string[]; ongoing?: number[]; dogs?: number };
export type BookingConflict = { date: string; reason: "full" | "unknown" } |
  { date: string; reason: "insufficient"; available: number };
export const weeklyDaycareLimit = 56;
export type BookingDateRange = Pick<BookingStay, "first" | "last">;
export const finalCalendarDate = "9999-12-31";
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
  if (days > 366) return [];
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

export function initialAvailabilityRange(today: string): BookingDateRange {
  const [year, month] = today.split("-").map(Number);
  const end = new Date(Date.UTC(year, month + 2, 0));
  const last = end.getUTCFullYear() > 9999 ? finalCalendarDate : end.toISOString().slice(0, 10);
  return { first: today, last };
}

export function monthAvailabilityRange(month: string, today: string): BookingDateRange | null {
  const start = month + "-01";
  if (!isCalendarDay(start)) return null;
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  return last < today ? null : { first: start < today ? today : start, last };
}

export function advanceBookingDate(date: string, days: number) {
  const shifted = new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000);
  return shifted.getUTCFullYear() > 9999 ? finalCalendarDate : shifted.toISOString().slice(0, 10);
}

export function slotsForService(entry: DailySlots | undefined, service: CareService) {
  return entry && ("shared" in entry ? entry.shared : entry[service]);
}

// Before dates are known, expose just the public service limits, never the admin plan.
export function serviceLimits(plan: DayPlan | null): DailySlots | null {
  if (!isDayPlan(plan)) return null;
  const open = ({ capacity, booked }: Capacity) => Math.max(0, capacity - booked);
  return plan.mode === "shared" ? { shared: open(plan.shared) } :
    { daycare: open(plan.daycare), boarding: open(plan.boarding) };
}

const bookingDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
});

export function bookingDateText(date: string) {
  return bookingDateFormat.format(new Date(date + "T00:00:00Z"));
}

export function bookingDateWithYear(date: string) {
  return bookingDateText(date) + ", " + date.slice(0, 4);
}

export function stayLength(stay: BookingStay, today: string): number | null {
  // Google needs a representable exclusive end date for all-day booking events.
  if (stay.last >= finalCalendarDate) return null;
  if (stay.dogs !== undefined && !validDogCount(stay.dogs)) return null;
  if (stay.ongoing !== undefined && (stay.service !== "daycare" || !isCalendarDay(stay.first) ||
      !validRecurringWeekdays(stay.ongoing) || !Array.isArray(stay.visits) ||
      weeklyVisitDates(stay.first, advanceBookingDate(stay.first, weeklyDaycareLimit - 1), stay.ongoing).join() !== stay.visits?.join())) return null;
  if (stay.visits !== undefined) {
    return stay.service === "daycare" && validDaycareVisits(stay.visits, today) &&
      stay.visits[0] === stay.first && stay.visits.at(-1) === stay.last ? stay.visits.length : null;
  }
  const days = datesInRange(stay.first, stay.last, today).length;
  if (!days) return null;
  const length = days - (stay.service === "boarding" ? 1 : 0);
  return length >= 1 && length <= 92 ? length : null;
}

export function bookingWeekday(date: string) {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

export function validRecurringWeekdays(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 7 &&
    value.every((day, i) => Number.isInteger(day) && day >= 0 && day <= 6 && (i === 0 || day > value[i - 1]));
}

export function weeklyVisitDates(first: string, last: string, weekdays: number[]) {
  return datesInRange(first, last, first).filter(date => date < finalCalendarDate && weekdays.includes(bookingWeekday(date)));
}

export function bookingOccursOn(stay: BookingStay, date: string) {
  return date >= stay.first && (stay.ongoing ? stay.ongoing.includes(bookingWeekday(date)) :
    stay.visits ? stay.visits.includes(date) : date <= stay.last);
}

export function bookingHasFuture(stay: BookingStay, day: string) {
  return Boolean(stay.ongoing) || stay.last >= day;
}

export function weeklyRule(weekdays: number[], shift = 0) {
  const codes = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  return "RRULE:FREQ=WEEKLY;BYDAY=" + weekdays.map(day => codes[(day + shift + 7) % 7]).join(",");
}

export function recurringWeekdayNames(weekdays: number[]) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return weekdays.map(day => names[day]).join(", ");
}

export function validDaycareVisits(value: unknown, today: string): value is string[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > weeklyDaycareLimit ||
    !value.every((day, index) => typeof day === "string" && isCalendarDay(day) &&
      (index === 0 || day > value[index - 1]))) return false;
  const first = value[0] as string;
  const last = value.at(-1) as string;
  const days = datesInRange(first, last, today).length;
  return last < finalCalendarDate && days >= 2 && days <= weeklyDaycareLimit;
}

export function bookingDays(stay: BookingStay, today: string) {
  return stay.visits ? stay.visits.filter(day => day >= today) : datesInRange(stay.first, stay.last, today);
}

export function stayDogLimit(stay: BookingStay, today: string, slots: Record<string, DailySlots>) {
  const days = bookingDays(stay, today);
  if (!days.length) return 0;
  return Math.min(...days.map(date => slotsForService(slots[date], stay.service) ?? 0));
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
    const last = advanceBookingDate(first, span / 86_400_000);
    if (Date.parse(last) - Date.parse(first) !== span) break;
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
  range = initialAvailabilityRange(today),
): Record<string, DailySlots> {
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
  const first = range.first < today ? today : range.first;
  const dates = datesInRange(first, range.last, today);
  for (const date of dates) {
    const plan = plans[date] ?? dailyDefault;
    if (date === finalCalendarDate || !isDayPlan(plan)) continue;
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
