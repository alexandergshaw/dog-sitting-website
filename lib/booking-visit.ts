import { bookingOccursOn, isCalendarDay, type BookingStay } from "./availability";
import { daycareVisitDetails, type BookingDetails } from "./booking-details";

export type VisitTimes = Pick<BookingDetails, "dropoff" | "pickup">;
export type VisitInstance = { id: string; originalStart: string };
export type VisitInstances = Record<"stay" | "dropoff" | "pickup", VisitInstance>;
export type VisitException = { times: VisitTimes | null; instances: VisitInstances; version?: number };
export type VisitSchedule = BookingStay & { details?: BookingDetails; visitExceptions?: Record<string, VisitException> };

export function ongoingVisit(booking: VisitSchedule, original: string): VisitTimes | null {
  if (!booking.ongoing || !booking.details || !isCalendarDay(original) || !bookingOccursOn(booking, original)) return null;
  const exception = booking.visitExceptions?.[original];
  return exception ? exception.times : daycareVisitDetails(booking.details, original);
}

export function ongoingVisitOn(booking: VisitSchedule, date: string) {
  for (const [original, exception] of Object.entries(booking.visitExceptions ?? {})) {
    if (exception.times?.dropoff.slice(0, 10) === date) return { original, times: exception.times, version: exception.version ?? 1 };
  }
  const times = ongoingVisit(booking, date);
  return times?.dropoff.slice(0, 10) === date ? { original: date, times, version: 0 } : null;
}

export function visitRevision(times: VisitTimes, version: number) {
  return times.dropoff + "|" + times.pickup + "|" + version;
}
