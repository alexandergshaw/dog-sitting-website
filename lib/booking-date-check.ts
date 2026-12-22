import { advanceBookingDate, bookingDateText, bookingDays, initialAvailabilityRange, isCalendarDay,
  nextOpenStay, stayDogLimit, unavailableBookingDays, weeklyDaycareLimit, type BookingConflict, type BookingStay, type DailySlots } from "./availability";

type Slots = Record<string, DailySlots>;

export function limitingConflict(conflicts: BookingConflict[]) {
  const spots = (item: BookingConflict) => item.reason === "insufficient" ? item.available : 0;
  const conflict = conflicts.reduce((lowest, item) => spots(item) < spots(lowest) ? item : lowest);
  return { conflict, limit: spots(conflict) };
}

// A missing entry in a loaded month is closed. An unloaded month needs a fresh lookup.
export function calendarCheck(stay: BookingStay, today: string, initial: Slots | undefined,
  extra?: { month: string; slots: Slots }, checked?: Slots) {
  const through = initialAvailabilityRange(today).last;
  if (bookingDays(stay, today).some(day => !(initial && day <= through) && day.slice(0, 7) !== extra?.month && !checked?.[day])) return null;
  const slots = { ...initial, ...extra?.slots, ...checked };
  const conflicts = unavailableBookingDays(stay, today, slots);
  if (!conflicts.length) return { status: "available", dogLimit: stayDogLimit(stay, today, slots) } as const;
  const next = nextOpenStay(stay, today, slots);
  return { status: "blocked", conflicts, next } as const;
}

export function dateGuidance(stay: BookingStay, today: string, weekly: boolean, ongoing: boolean,
  weekdayCount: number, length: number | null) {
  const { first, last, service } = stay;
  const boarding = service === "boarding";
  if (!first) {
    if (weekly) return weekdayCount ? "Choose when the series starts." : "Choose repeat days and a start date.";
    return boarding ? "Choose a drop-off date." : "Choose a day or the first day of a stay.";
  }
  if (!isCalendarDay(first) || first < today) return "Choose today or a future date.";
  if (weekly && !weekdayCount) return "Choose at least one day under Repeat On.";
  if (!ongoing) {
    if (!last) return boarding ? "Choose a pickup date after " + bookingDateText(first) + "." : "Choose an end date.";
    if (last < first || (boarding && last === first)) {
      return boarding ? "Pickup must be after the drop-off date." : "Choose an end date on or after the first day.";
    }
    if (weekly && last > advanceBookingDate(first, weeklyDaycareLimit - 1)) {
      return "Choose up to eight weeks or select Never Ends.";
    }
  }
  if (length === null) {
    if (weekly) return "Choose at least two visits or switch to One-Time.";
    return boarding ? "Choose up to 92 nights." : "Choose up to 92 days.";
  }
  if (weekly) return ongoing ? "First eight weeks available." : length + " visits available.";
  if (boarding) return length + (length === 1 ? " night available." : " nights available.");
  return length === 1 ? "Day available. Pick an end date for a longer stay." : length + " days available.";
}
