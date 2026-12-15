"use client";

import { useEffect, useState } from "react";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function AvailabilityCalendar({ today, slots, validUntil }: { today: string; slots: Record<string, number>; validUntil: number | null }) {
  const [year, month] = today.split("-").map(Number);
  const [offset, setOffset] = useState(0);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (validUntil === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const checkExpiry = () => {
      const remaining = validUntil - Date.now();
      if (remaining <= 0) {
        setExpired(true);
      } else {
        timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
      }
    };
    timer = setTimeout(checkExpiry, 0);
    return () => clearTimeout(timer);
  }, [validUntil]);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() + days }, (_, index) => {
    const day = index - first.getUTCDay() + 1;
    return day > 0 ? new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day)) : null;
  });
  const connected = !expired && Object.keys(slots).length > 0;

  return (
    <div className="availability-calendar">
      <div className="calendar-heading">
        <button type="button" onClick={() => setOffset(offset - 1)} disabled={offset === 0} aria-label="Previous Month">‹</button>
        <h3 aria-live="polite">{monthLabel.format(first)}</h3>
        <button type="button" onClick={() => setOffset(offset + 1)} disabled={offset === 2} aria-label="Next Month">›</button>
      </div>
      <div className="calendar-grid" role="group" aria-label="Day-by-Day Availability">
        {weekdays.map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
        {cells.map((date, index) => {
          if (!date) return <span aria-hidden="true" key={`blank-${index}`} />;
          const key = date.toISOString().slice(0, 10);
          const past = key < today;
          const count = past || !connected ? undefined : slots[key];
          const label = past ? "past date" : count === undefined ? "ask for availability" : `${count} ${count === 1 ? "slot" : "slots"} available`;
          return (
            <div className={past ? "calendar-day calendar-past" : "calendar-day"} key={key}>
              <span className="sr-only">{dateLabel.format(date)}, {label}</span>
              <time dateTime={key} aria-hidden="true">{date.getUTCDate()}</time>
              <small aria-hidden="true">{past ? "" : count ?? "—"}</small>
            </div>
          );
        })}
      </div>
      <p className="calendar-note">{connected ? "Numbers show open slots. A dash means availability needs confirmation." : "Email us to confirm openings for your dates."}</p>
    </div>
  );
}
