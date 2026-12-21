"use client";

import { useEffect, useState } from "react";
import { ongoingHandoffTimeAllowed } from "@/lib/booking-details";
import { allowedTimes, type HandoffTimes } from "@/lib/booking-handoff";
import { readSavedBookingDetails } from "@/lib/saved-booking-details";

const options = Array.from({ length: 96 }, (_, index) => {
  const hour = Math.floor(index / 4);
  const minutes = String((index % 4) * 15).padStart(2, "0");
  return {
    value: `${String(hour).padStart(2, "0")}:${minutes}`,
    label: `${hour % 12 || 12}:${minutes} ${hour < 12 ? "AM" : "PM"}`,
  };
});

export function timeLabel(value: string) {
  return options.find(option => option.value === value)?.label;
}

export function BookingTimeFields({ times, ongoing, weekly, issue, onChange, onRover }: {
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
  const reusable = saved && allowedTimes(ongoing, saved);
  const canReuse = reusable && ((!times.dropoffTime && reusable.dropoffTime) || (!times.pickupTime && reusable.pickupTime));

  return <div className="booking-times">
    <div className="booking-dates booking-time-pair">
      {([["dropoffTime", "Drop-Off Time"], ["pickupTime", "Pickup Time"]] as const).map(([field, label]) => (
        <label key={field}>{label}
          <select name={field} value={times[field]} required aria-invalid={issue?.field === field || undefined}
            aria-describedby={issue?.field === field ? "booking-time-error" : "booking-time-help"}
            onChange={event => onChange({ ...times, [field]: event.target.value })}>
            <option value="">Select time</option>
            {options.map(option => <option key={option.value} value={option.value}
              disabled={!ongoingHandoffTimeAllowed(ongoing, option.value)}>{option.label}</option>)}
          </select>
        </label>
      ))}
    </div>
    <div className="booking-time-help">
      <small id="booking-time-help">{weekly ? "Same times each visit · " : ""}Omaha time</small>
      {canReuse && <button className="text-link" type="button" onClick={() => onChange({
        dropoffTime: times.dropoffTime || reusable.dropoffTime,
        pickupTime: times.pickupTime || reusable.pickupTime,
      })}>Use Saved Times</button>}
      {onRover && <button className="text-link" type="button" onClick={onRover}>Set Times on Rover</button>}
    </div>
    {ongoing?.includes(0) && <small>Sunday series skip 1:00–3:15 AM due to clock changes.</small>}
    {issue && <p role="alert" id="booking-time-error">{issue.message}</p>}
  </div>;
}
