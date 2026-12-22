"use client";

import { useEffect, useState, type ReactNode } from "react";
import { bookingDateText, isCalendarDay } from "@/lib/availability";
import { BookingIcon } from "./booking-icon";
import { ongoingHandoffTimeAllowed } from "@/lib/booking-details";
import { timeOptions, withinBookingHours, type BookingHours } from "@/lib/booking-hours";
import { allowedTimes, type HandoffTimes } from "@/lib/booking-handoff";
import { readSavedBookingDetails } from "@/lib/saved-booking-details";

export function timeLabel(value: string) {
  return timeOptions.find(option => option.value === value)?.label;
}

const withYear = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

export function BookingDateField({ label, value, min, max, today, onChange }: {
  label: string; value: string; min: string; max?: string; today: string; onChange: (date: string) => void;
}) {
  const text = !isCalendarDay(value) ? "Select date" : value.slice(0, 4) === today.slice(0, 4)
    ? bookingDateText(value) : withYear.format(new Date(value + "T00:00:00Z"));
  return <label className="booking-date-control">
    <span aria-hidden="true"><BookingIcon name="date" />{text}</span>
    <input type="date" aria-label={label} min={min} max={max} required value={value}
      onChange={event => onChange(event.target.value)} />
  </label>;
}

export function BookingTimeFields({ firstDate, lastDate, times, hours, ongoing, weekly, issue, onChange, onRover }: {
  hours: BookingHours | null;
  firstDate: ReactNode;
  lastDate: ReactNode;
  times: HandoffTimes;
  ongoing?: number[];
  weekly: boolean;
  issue: { field: string; message: string } | null;
  onChange: (times: HandoffTimes) => void;
  onRover?: () => void;
}) {
  const [saved, setSaved] = useState<HandoffTimes | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const details = readSavedBookingDetails(window.localStorage);
        if (details) setSaved({ dropoffTime: details.dropoffTime, pickupTime: details.pickupTime });
      } catch { /* Storage can be unavailable in private browsing. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const reusable = saved && allowedTimes(ongoing, saved, hours);
  const skipsTimes = hours && ongoing?.includes(0) && timeOptions.some(({ value }) =>
    !ongoingHandoffTimeAllowed(ongoing, value) &&
    (withinBookingHours(hours, "dropoffTime", value) || withinBookingHours(hours, "pickupTime", value)));
  const canReuse = reusable && ((!times.dropoffTime && reusable.dropoffTime) || (!times.pickupTime && reusable.pickupTime));

  function timeField(field: keyof HandoffTimes, label: string) {
    return <label className="booking-time-control">
      <BookingIcon name="time" />
      <select name={field} aria-label={label} value={times[field]} required disabled={!hours} aria-invalid={issue?.field === field || undefined}
        aria-describedby={issue?.field === field ? "booking-time-error" : "booking-time-help"}
        onChange={event => onChange({ ...times, [field]: event.target.value })}>
        <option value="">Select time</option>
        {hours && timeOptions.filter(option => withinBookingHours(hours, field, option.value)).map(option => <option key={option.value} value={option.value}
          disabled={!ongoingHandoffTimeAllowed(ongoing, option.value)}>{option.label}</option>)}
      </select>
      <BookingIcon name="down" />
    </label>;
  }

  return <div className="booking-times">
    {weekly && <div className="booking-dates">
      <div><strong>Starts On</strong>{firstDate}</div>
      <div><strong>Repeats Through</strong>{lastDate ||
        <div className="booking-date-control"><span className="booking-no-end"><BookingIcon name="date" />Never Ends</span></div>}
      </div>
    </div>}
    <div className={weekly ? "booking-dates" : "booking-handoffs"}>
      <div><strong>Drop-Off</strong>{!weekly && firstDate}{timeField("dropoffTime", "Drop-Off Time")}</div>
      <div><strong>Pickup</strong>{!weekly && lastDate}{timeField("pickupTime", "Pickup Time")}</div>
    </div>
    <div className="booking-time-help">
      <small id="booking-time-help"><BookingIcon name="zone" />{weekly ? "Same times each visit · " : ""}Omaha time</small>
      {canReuse && <button className="text-link" type="button" onClick={() => onChange({
        dropoffTime: times.dropoffTime || reusable.dropoffTime,
        pickupTime: times.pickupTime || reusable.pickupTime,
      })}>Use Saved Times</button>}
      {onRover && <button className="text-link" type="button" onClick={onRover}>Set Times on Rover</button>}
    </div>
    {skipsTimes && <small>Sunday series skip 1:00–3:15 AM due to clock changes.</small>}
    {issue && <p role="alert" id="booking-time-error">{issue.message}</p>}
  </div>;
}
