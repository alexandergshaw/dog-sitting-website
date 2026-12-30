import { advanceBookingDate, bookingDateText, isCalendarDay, weeklyDaycareLimit, type BookingStay } from "./availability";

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
  if (weekly) return ongoing ? "Repeats weekly until cancelled." : length + " visits selected.";
  if (boarding) return length + (length === 1 ? " night selected." : " nights selected.");
  return length === 1 ? "One day selected. Pick an end date for a longer stay." : length + " days selected.";
}
