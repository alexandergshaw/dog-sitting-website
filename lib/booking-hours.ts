export type BookingHours = {
  dropoffStart: string;
  dropoffEnd: string;
  pickupStart: string;
  pickupEnd: string;
};

export const defaultBookingHours: BookingHours = {
  dropoffStart: "06:30", dropoffEnd: "20:30",
  pickupStart: "06:30", pickupEnd: "20:30",
};

export const timeOptions = Array.from({ length: 96 }, (_, index) => {
  const hour = Math.floor(index / 4);
  const minutes = String((index % 4) * 15).padStart(2, "0");
  return {
    value: `${String(hour).padStart(2, "0")}:${minutes}`,
    label: `${hour % 12 || 12}:${minutes}${hour < 12 ? " AM" : " PM"}`,
  };
});

const quarterHours = new Set(timeOptions.map(option => option.value));

export function validBookingHours(value: unknown): value is BookingHours {
  if (!value || typeof value !== "object") return false;
  const { dropoffStart, dropoffEnd, pickupStart, pickupEnd } = value as Partial<BookingHours>;
  return Boolean(dropoffStart && dropoffEnd && pickupStart && pickupEnd &&
    [dropoffStart, dropoffEnd, pickupStart, pickupEnd].every(time => quarterHours.has(time)) &&
    dropoffStart <= dropoffEnd && pickupStart <= pickupEnd && dropoffStart < pickupEnd);
}

// Compare the scheduled Omaha clock time. The owner's reminder windows can extend beyond it.
export function withinBookingHours(hours: BookingHours, field: "dropoffTime" | "pickupTime", time: string) {
  return quarterHours.has(time) && (field === "dropoffTime"
    ? time >= hours.dropoffStart && time <= hours.dropoffEnd
    : time >= hours.pickupStart && time <= hours.pickupEnd);
}
