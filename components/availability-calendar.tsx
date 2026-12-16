"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CareService, DailySlots } from "@/lib/availability";
import { BookingRequestForm } from "./booking-request-form";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function serviceSlots(entry: DailySlots | undefined, service: CareService) {
  return entry && ("shared" in entry ? entry.shared : entry[service]);
}

export function AvailabilityCalendar({ today, slots, publishedAt, canRequest }: {
  today: string;
  slots: Record<string, DailySlots>;
  publishedAt: number;
  canRequest: boolean;
}) {
  const router = useRouter();
  const [year, month] = today.split("-").map(Number);
  const [offset, setOffset] = useState(0);
  const [service, setService] = useState<CareService>("boarding");
  const [selected, setSelected] = useState("");
  const requestStart = useRef<HTMLDivElement>(null);
  const [expiredSnapshot, setExpiredSnapshot] = useState<number>();
  const expired = expiredSnapshot === publishedAt;
  useEffect(() => {
    // Use the time since receipt so a mis-set visitor clock cannot prolong old counts.
    const expire = () => setExpiredSnapshot(publishedAt);
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const refreshTimer = setInterval(refresh, 120_000);
    const expiryTimer = setTimeout(expire, 180_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(refreshTimer);
      clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [publishedAt, router]);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() + days }, (_, index) => {
    const day = index - first.getUTCDay() + 1;
    return day > 0 ? new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day)) : null;
  });
  const hasCounts = !expired && Object.keys(slots).length > 0;
  const selectedIsOpen = canRequest && !expired && selected >= today && (serviceSlots(slots[selected], service) ?? 0) > 0;

  return (
    <>
      <div className="availability-calendar">
        <label className="calendar-service">Service
          <select value={service} onChange={(event) => setService(event.target.value === "daycare" ? "daycare" : "boarding")}>
            <option value="boarding">Overnight Boarding</option>
            <option value="daycare">Daycare</option>
          </select>
        </label>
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
            const entry = past || expired ? undefined : slots[key];
            const shared = entry && "shared" in entry;
            const count = serviceSlots(entry, service);
            const label = past ? "past date" : count === undefined ? "ask for availability" :
              `${count} ${count === 1 ? "slot" : "slots"} available${shared ? " across both services" : ""}`;
            const content = <>
              <span className="sr-only">{dateLabel.format(date)}, {label}</span>
              <time dateTime={key} aria-hidden="true">{date.getUTCDate()}</time>
              <small aria-hidden="true">{past ? "" : count ?? "—"}{shared && <sup>*</sup>}</small>
            </>;
            if (canRequest && count !== undefined && count > 0) {
              return (
                <button className="calendar-day calendar-open" key={key} type="button" aria-pressed={key === selected}
                  onClick={() => {
                    setSelected(key);
                    requestStart.current?.focus();
                  }}>
                  {content}
                </button>
              );
            }
            return (
              <div className={past ? "calendar-day calendar-past" : "calendar-day"} key={key}>
                {content}
              </div>
            );
          })}
        </div>
        <p className="calendar-note">{hasCounts ? "Numbers show open slots. Asterisks mark slots shared by both services. A dash means availability needs confirmation." : "Email us to confirm openings for your dates."}</p>
        {canRequest && hasCounts && <p className="calendar-note">Select a date with openings to request a booking.</p>}
      </div>
      {canRequest && <div className="booking-request-target" ref={requestStart} tabIndex={-1}
        aria-label="Booking request" role="region">
        {selectedIsOpen && <BookingRequestForm key={selected + service} day={selected} service={service} />}
        {selected && !selectedIsOpen && <p role="status">This date no longer shows openings for the selected service.</p>}
      </div>}
    </>
  );
}
