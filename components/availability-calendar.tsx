"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { checkBookingStay, type StayCheck } from "@/app/request-actions";
import { bookingDateText as dateText, isCalendarDay, lastPublicDay, slotsForService, stayLength, type BookingStay, type CareService, type DailySlots } from "@/lib/availability";
import { contactEmail } from "@/lib/site";
import { BookingRequestForm } from "./booking-request-form";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const labels = { daycare: "Doggy Daycare", boarding: "Overnight Boarding" } as const;

function stayText({ first, last }: BookingStay) {
  return first === last ? dateText(first) : dateText(first) + " – " + dateText(last);
}

export function AvailabilityCalendar({ today, slots, publishedAt, canRequest, rates }: {
  today: string;
  slots: Record<string, DailySlots>;
  publishedAt: number;
  canRequest: boolean;
  rates: Record<CareService, string>;
}) {
  const router = useRouter();
  const [year, month] = today.split("-").map(Number);
  const [offset, setOffset] = useState(0);
  const [stay, setStay] = useState<BookingStay>({ service: "boarding", first: "", last: "" });
  const [pickEnd, setPickEnd] = useState(false);
  const [step, setStep] = useState<"dates" | "details">("dates");
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<StayCheck | null>(null);
  const [changed, setChanged] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  const [expiredSnapshot, setExpiredSnapshot] = useState<number>();
  const datesHeading = useRef<HTMLHeadingElement>(null);
  const editFocus = useRef(false);
  const requestSending = useRef(false);
  const requestReceived = useRef(false);
  const expired = expiredSnapshot === publishedAt;
  const length = stayLength(stay, today);
  const through = lastPublicDay(today);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const refreshTimer = setInterval(refresh, 120_000);
    const expiryTimer = setTimeout(() => setExpiredSnapshot(publishedAt), 180_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(refreshTimer);
      clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [publishedAt, router]);

  useEffect(() => {
    function chooseService(event: Event) {
      const service = (event as CustomEvent<CareService>).detail;
      if (checking || requestSending.current || (service !== "daycare" && service !== "boarding")) return;
      if (requestReceived.current) {
        requestReceived.current = false;
        setDraftKey(key => key + 1);
      }
      if (step === "details") {
        editFocus.current = true;
        setStep("dates");
      }
      setStay(previous => ({ ...previous, service }));
      setCheck(null);
      setChanged(false);
    }
    window.addEventListener("booking-service", chooseService);
    return () => window.removeEventListener("booking-service", chooseService);
  }, [checking, step]);

  useEffect(() => {
    if (step === "dates" && editFocus.current) {
      datesHeading.current?.focus();
      editFocus.current = false;
    }
  }, [step]);

  function updateStay(next: BookingStay) {
    setStay(next);
    setCheck(null);
    setChanged(false);
  }

  function startDate(date: string) {
    updateStay({ ...stay, first: date, last: stay.service === "daycare" ? date : "" });
    setPickEnd(Boolean(date));
  }

  async function checkDates(selected: BookingStay) {
    setStay(selected);
    setChecking(true);
    setCheck(null);
    setChanged(false);
    try {
      const result = await checkBookingStay(selected);
      if (result.status === "available") setStep("details");
      else setCheck(result);
    } catch {
      setCheck({ status: "unavailable" });
    } finally {
      setChecking(false);
    }
  }

  function editDates(recheck = false) {
    editFocus.current = true;
    setPickEnd(false);
    setCheck(null);
    setChanged(recheck);
    setStep("dates");
    if (recheck) router.refresh();
  }

  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const days = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() + days }, (_, index) => {
    const day = index - first.getUTCDay() + 1;
    return day > 0 ? new Date(Date.UTC(year, month - 1 + offset, day)).toISOString().slice(0, 10) : "";
  });
  const inquiry = "mailto:" + contactEmail + "?" + new URLSearchParams({
    subject: "Omaha Dog Den availability",
    body: "Hi Alex and Sarah,\n\nCould you check availability for " + labels[stay.service] +
      (isCalendarDay(stay.first) ? " starting " + dateText(stay.first) : "") +
      (isCalendarDay(stay.last) && stay.last !== stay.first ? " through " + dateText(stay.last) : "") + "?\n\nThank you!",
  }).toString().replaceAll("+", "%20");

  return (
    <>
      {step === "dates" && <div className="availability-calendar">
        <h3 ref={datesHeading} tabIndex={-1}>Choose Care and Dates</h3>
        <form className="booking-date-form" onSubmit={event => { event.preventDefault(); void checkDates(stay); }}>
          <fieldset disabled={checking} className="booking-date-fields">
            <legend className="sr-only">Service and Dates</legend>
            <div className="booking-service-options" role="group" aria-label="Care Service">
              {(Object.keys(labels) as CareService[]).map(service => (
                <button key={service} type="button" aria-pressed={stay.service === service}
                  onClick={() => updateStay({ ...stay, service })}>
                  <strong>{labels[service]}</strong><small>{rates[service]}</small>
                </button>
              ))}
            </div>
            <div className="booking-dates">
              <label>{stay.service === "boarding" ? "Drop-Off Date" : "First Day"}
                <input type="date" min={today} max={through} required value={stay.first}
                  onChange={event => startDate(event.target.value)} />
              </label>
              <label>{stay.service === "boarding" ? "Pickup Date" : "Last Day"}
                <input type="date" min={stay.first || today} max={through} required value={stay.last}
                  onChange={event => { updateStay({ ...stay, last: event.target.value }); setPickEnd(false); }} />
              </label>
            </div>
            <div className="calendar-heading">
              <button type="button" onClick={() => setOffset(offset - 1)} disabled={offset === 0} aria-label="Previous Month">‹</button>
              <h4 aria-live="polite">{monthLabel.format(first)}</h4>
              <button type="button" onClick={() => setOffset(offset + 1)} disabled={offset === 2} aria-label="Next Month">›</button>
            </div>
            <div className="calendar-grid" role="group" aria-label="Day-by-Day Availability">
              {weekdays.map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
              {cells.map((date, index) => {
                if (!date) return <span aria-hidden="true" key={`blank-${index}`} />;
                const past = date < today;
                const count = past || expired ? undefined : slotsForService(slots[date], stay.service);
                const range = stay.last && date >= stay.first && date <= stay.last;
                const edge = date === stay.first || date === stay.last;
                const label = count === undefined ? "ask for availability" :
                  count === 0 ? "full" : `${count} ${count === 1 ? "slot" : "slots"} available`;
                const content = <><time dateTime={date} aria-hidden="true">{Number(date.slice(-2))}</time>
                  <small aria-hidden="true">{past ? "" : count ?? "—"}</small></>;
                return past ? <span className="calendar-day calendar-past" key={date}>{content}</span> :
                  <button className="calendar-day calendar-open" key={date} type="button"
                    data-in-range={range ? "true" : undefined} aria-pressed={edge}
                    aria-label={dateText(date) + ", " + label}
                    onClick={() => {
                      if (pickEnd && date >= stay.first) {
                        updateStay({ ...stay, last: date });
                        setPickEnd(false);
                      } else startDate(date);
                    }}>{content}</button>;
              })}
            </div>
            <p className="calendar-note">Numbers show openings. Zero means full. A dash means please ask.</p>
          </fieldset>
          {length && <p className="booking-total">{stayText(stay)} · {length} {stay.service === "boarding" ? (length === 1 ? "night" : "nights") : (length === 1 ? "day" : "days")}</p>}
          {stay.service === "boarding" && stay.first && stay.first === stay.last &&
            <p className="calendar-note">Choose a pickup date after drop-off for an overnight stay.</p>}
          <div className="actions">
            <button className="button" type="submit" disabled={!length || checking}>
              {checking ? "Checking Dates…" : "Check These Dates"}
            </button>
            <a className="text-link" href={inquiry}>Ask About These Dates</a>
          </div>
          <div role="status">
            {changed && <p>Availability changed before we could save your request. Check your dates again. We’ve kept your details.</p>}
            {check?.status === "blocked" && <p>{dateText(check.date)} {check.reason === "full" ? "is full." : "needs availability confirmation."}</p>}
            {check?.status === "invalid" && <p>Choose a valid start and end date for this service.</p>}
            {check?.status === "unavailable" && <p>We couldn’t confirm those dates. Check again or ask us by email.</p>}
            {!canRequest && !check && !changed && <p>Online availability is limited right now. You can still ask us about your dates.</p>}
          </div>
          {check?.status === "blocked" && check.next && <button className="text-link booking-alt" type="button"
            disabled={checking} onClick={() => { if (check.next) void checkDates(check.next); }}>
            Check {stayText(check.next)} Instead
          </button>}
        </form>
      </div>}
      <BookingRequestForm key={draftKey} stay={step === "details" ? stay : null} duration={length ?? 1}
        rate={rates[stay.service]} onEditDates={editDates}
        onPending={pending => { requestSending.current = pending; }}
        onReceipt={received => { requestReceived.current = received; }} />
    </>
  );
}
