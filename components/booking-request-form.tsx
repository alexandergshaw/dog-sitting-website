"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { requestBooking } from "@/app/request-actions";
import { bookingDateText, type BookingStay } from "@/lib/availability";
import { handoffWindow, omahaTimeZone } from "@/lib/booking-details";
import { BookingPriceSummary } from "./booking-price-summary";

const handoffFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const messages: Record<string, string> = {
  invalid: "Check your dog’s details, email, and handoff times. Pickup must be after drop-off.",
  "queue-full": "We can’t take another online request right now. Please use Contact to ask about your dates.",
  unavailable: "We couldn’t save your request. Your details are still here. Please try again.",
};

function windowText(date: string, time: string) {
  if (!time) return "";
  try {
    const window = handoffWindow(date + "T" + time);
    return handoffFormat.formatRange(new Date(window.start), new Date(window.end));
  } catch {
    return "";
  }
}

const blankDraft = { dogName: "", dogWeight: "", crateTrained: "", dropoffTime: "", pickupTime: "", email: "" };
type Draft = typeof blankDraft;

export function BookingRequestForm({ stay, duration, rate, price, onEditDates, onPending, onReceipt }: {
  stay: BookingStay | null;
  duration: number;
  rate: string;
  price: number | null;
  onEditDates: (recheck?: boolean) => void;
  onPending: (pending: boolean) => void;
  onReceipt: (received: boolean) => void;
}) {
  const [draft, setDraft] = useState(blankDraft);
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<"requested" | "already-requested" | null>(null);
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);

  useEffect(() => { if (stay) heading.current?.focus(); }, [stay, receipt]);
  useEffect(() => { if (message) error.current?.focus(); }, [message]);

  if (!stay) return null;
  const label = stay.service === "boarding" ? "Overnight Boarding" : stay.visits ? "Weekly Doggy Daycare" : "Doggy Daycare";
  const dates = bookingDateText(stay.first) + (stay.first === stay.last ? "" : " – " + bookingDateText(stay.last));
  const dropoff = windowText(stay.first, draft.dropoffTime);
  const pickupDay = stay.visits ? stay.first : stay.last;
  const pickup = windowText(pickupDay, draft.pickupTime);

  function update(field: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setMessage("");
  }

  if (receipt) return (
    <section className="booking-receipt" aria-labelledby="booking-receipt-title">
      <h3 ref={heading} tabIndex={-1} id="booking-receipt-title">
        {receipt === "already-requested" ? "Request Already on File" : "Request Received"}
      </h3>
      <p>{label} · {dates}</p>
      {stay.visits && <p>{stay.visits.length} visits · {stay.visits.map(bookingDateText).join(" · ")}</p>}
      {receipt === "requested" && <p>Alex and Sarah will review your request for {draft.dogName} and reply to <strong>{draft.email}</strong>.</p>}
      {receipt === "already-requested" && <p>There’s already a request for these dates and this dog. Email us if you need to change it.</p>}
      {receipt === "requested" && <p>Your booking is pending until you receive a confirmation email.</p>}
      {receipt === "requested" && <p>Alex and Sarah will follow up with the final total and payment arrangements.</p>}
      <button className="text-link" type="button" onClick={() => {
        setReceipt(null);
        onReceipt(false);
        setDraft(blankDraft);
        onEditDates();
      }}>Request Another Booking</button>
    </section>
  );

  return (
    <section className="booking-request" aria-labelledby="booking-request-title">
      <h3 ref={heading} tabIndex={-1} id="booking-request-title">Dog and Handoff Details</h3>
      <div className="booking-summary">
        <div><strong>{label}</strong><p>{dates} · {rate}</p></div>
        <button className="text-link" type="button" disabled={pending} onClick={() => { setMessage(""); onEditDates(); }}>Edit Dates</button>
      </div>
      <form className="admin-form booking-details-form" onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        if (!dropoff || !pickup || stay.first + draft.dropoffTime >= pickupDay + draft.pickupTime) {
          setMessage(messages.invalid);
          return;
        }
        data.set("service", stay.service);
        data.set("first", stay.first);
        data.set("duration", String(stay.visits ? 1 : duration));
        if (stay.visits) data.set("visits", JSON.stringify(stay.visits));
        setMessage("");
        onPending(true);
        startTransition(async () => {
          try {
            const result = await requestBooking("", data);
            if (result === "requested" || result === "already-requested") {
              setReceipt(result);
              onReceipt(true);
            }
            else if (result === "no-capacity") onEditDates(true);
            else setMessage(messages[result] ?? messages.unavailable);
          } catch {
            setMessage(messages.unavailable);
          } finally {
            onPending(false);
          }
        });
      }}>
        <fieldset disabled={pending} className="booking-inputs">
          <legend className="sr-only">Dog and Handoff Details</legend>
          <label>Dog Name<input name="dogName" maxLength={80} required value={draft.dogName} onChange={event => update("dogName", event.target.value)} /></label>
          <label>Dog Weight (lb)<input name="dogWeight" type="number" inputMode="decimal" min={0.1} max={999.9} step={0.1} required
            value={draft.dogWeight} onChange={event => update("dogWeight", event.target.value)} /></label>
          <fieldset className="booking-crate">
            <legend>Is Your Dog Crate-Trained?</legend>
            {["yes", "no"].map(value => <label key={value}>
              <input name="crateTrained" type="radio" value={value} required checked={draft.crateTrained === value}
                onChange={() => update("crateTrained", value)} />{value === "yes" ? "Yes" : "No"}
            </label>)}
          </fieldset>
          <div className="booking-dates">
            <label>Drop-Off Time <small>{stay.visits ? "Each visit" : bookingDateText(stay.first)} · Omaha time</small>
              <input name="dropoffTime" type="time" required value={draft.dropoffTime} onChange={event => update("dropoffTime", event.target.value)} /></label>
            <label>Pickup Time <small>{stay.visits ? "Each visit" : bookingDateText(pickupDay)} · Omaha time</small>
              <input name="pickupTime" type="time" required value={draft.pickupTime} onChange={event => update("pickupTime", event.target.value)} /></label>
          </div>
          <label>Your Email<input name="email" type="email" autoComplete="email" maxLength={254} required
            value={draft.email} onChange={event => update("email", event.target.value)} /></label>
          <div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        </fieldset>
        <div className="booking-review">
          <h4>Review Your Request</h4>
          <p>{draft.dogName && <strong>{draft.dogName} · </strong>}{label} · {dates}</p>
          {stay.visits && <details className="booking-visit-list" open>
            <summary>{stay.visits.length} Visit Dates</summary><p>{stay.visits.map(bookingDateText).join(" · ")}</p>
          </details>}
          {dropoff && <p>Drop-off window {dropoff}</p>}
          {pickup && <p>Pickup window {pickup}</p>}
          {(dropoff || pickup) && <p className="calendar-note">{stay.visits ? "These windows repeat on every visit. " : ""}All times are Omaha time.</p>}
          <BookingPriceSummary count={duration} price={price} nights={stay.service === "boarding"} />
          <p>Alex and Sarah will review your request and reply by email. Payment is arranged directly after confirmation.</p>
          <a className="text-link" href="#booking-request-title">Edit Dog and Handoff Details</a>
        </div>
        {message && <p ref={error} tabIndex={-1} role="alert">{message}</p>}
        <button className="button" type="submit" disabled={pending}>{pending ? "Sending Request…" : "Send Booking Request"}</button>
      </form>
    </section>
  );
}
