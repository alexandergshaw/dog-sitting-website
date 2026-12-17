"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { requestBooking } from "@/app/request-actions";
import { bookingDateText, maxCapacity, type BookingStay } from "@/lib/availability";
import { handoffWindow, omahaTimeZone } from "@/lib/booking-details";
import { nextdoorUrl, roverUrl } from "@/lib/site";
import { BookingPriceSummary } from "./booking-price-summary";

const handoffFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: omahaTimeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const messageDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric",
});
const messageDate = (day: string) => messageDateFormat.format(new Date(day + "T00:00:00Z"));
const dogNamesFormat = new Intl.ListFormat("en-US", { type: "conjunction" });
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

const blankDog = { dogName: "", dogWeight: "", crateTrained: "" };
const blankDraft = { dropoffTime: "", pickupTime: "", email: "" };
type Draft = typeof blankDraft;
type DogDraft = typeof blankDog;

export function BookingRequestForm({ stay, duration, price, onEditDates, onAddDog, onRemoveDog, onPending, onReceipt }: {
  stay: BookingStay | null;
  duration: number;
  price: number | null;
  onEditDates: (recheck?: boolean) => void;
  onAddDog: () => void;
  onRemoveDog: () => void;
  onPending: (pending: boolean) => void;
  onReceipt: (received: boolean) => void;
}) {
  const [draft, setDraft] = useState(blankDraft);
  const [dogDrafts, setDogDrafts] = useState<DogDraft[]>([]);
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<"requested" | "already-requested" | null>(null);
  const [pending, startTransition] = useTransition();
  const [copyResult, setCopyResult] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const messageDraft = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (stay) heading.current?.focus(); }, [stay, receipt]);
  useEffect(() => { if (message) error.current?.focus(); }, [message]);

  if (!stay) return null;
  const dogs = stay.dogs ?? 1;
  const selectedDogs = Array.from({ length: dogs }, (_, index) => dogDrafts[index] ?? blankDog);
  const names = dogNamesFormat.format(selectedDogs.map(dog => dog.dogName.trim()).filter(Boolean));
  const label = stay.service === "boarding" ? "Overnight Boarding" : stay.visits ? "Weekly Doggy Daycare" : "Doggy Daycare";
  const dates = bookingDateText(stay.first) + (stay.first === stay.last ? "" : " – " + bookingDateText(stay.last));
  const dropoff = windowText(stay.first, draft.dropoffTime);
  const pickupDay = stay.visits ? stay.first : stay.last;
  const pickup = windowText(pickupDay, draft.pickupTime);
  const handoffsValid = Boolean(dropoff && pickup && stay.first + draft.dropoffTime < pickupDay + draft.pickupTime);
  const visitHandoffsValid = stay.visits?.every(date => windowText(date, draft.dropoffTime) && windowText(date, draft.pickupTime)) ?? true;
  const dogsComplete = selectedDogs.every(dog => dog.dogName.trim() && Number(dog.dogWeight) > 0 && dog.crateTrained);
  const platformMessage = handoffsValid && visitHandoffsValid && dogsComplete ? [
    "Hi Alex and Sarah, I’d like to request " + label.toLowerCase() + ".",
    (stay.visits ? "Visit dates: " + stay.visits.map(messageDate).join("; ") : "Dates: " +
      messageDate(stay.first) + (stay.last === stay.first ? "" : " – " + messageDate(stay.last))),
    "Drop-off window: " + dropoff + " Omaha time",
    "Pickup window: " + pickup + " Omaha time",
    ...(stay.visits ? ["The same handoff times apply to each visit."] : []),
    ...selectedDogs.map(dog => dog.dogName.trim() + " · " + dog.dogWeight + " lb · " +
      (dog.crateTrained === "yes" ? "crate-trained" : "crate-trained: no")),
    "Can you confirm whether these dates and times work? Thank you!",
  ].join("\n") : "";

  async function copyPlatformMessage() {
    const field = messageDraft.current;
    if (!platformMessage || !field) return;
    const isCurrent = () => field === messageDraft.current && field.value === platformMessage;
    try {
      await navigator.clipboard.writeText(platformMessage);
      if (isCurrent()) setCopyResult("Request copied. Open your preferred platform to paste and send it.");
    } catch {
      if (!isCurrent()) return;
      field.focus();
      field.select();
      setCopyResult("Use your device’s Copy command to copy the selected message.");
    }
  }

  function update(field: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setMessage("");
    setCopyResult("");
  }

  function updateDog(index: number, field: keyof DogDraft, value: string) {
    setDogDrafts(previous => {
      const next = [...previous];
      next[index] = { ...(previous[index] ?? blankDog), [field]: value };
      return next;
    });
    setMessage("");
    setCopyResult("");
  }

  if (receipt) return (
    <section className="booking-receipt" aria-labelledby="booking-receipt-title">
      <h3 ref={heading} tabIndex={-1} id="booking-receipt-title">
        {receipt === "already-requested" ? "Request Already on File" : "Request Received"}
      </h3>
      <p>{label} · {dates}{dogs > 1 && ` · ${dogs} dogs`}</p>
      {stay.visits && <p>{stay.visits.length} visits · {stay.visits.map(bookingDateText).join(" · ")}</p>}
      {receipt === "requested" && <p>The request for {names} is pending. We’ll reply to <strong>{draft.email}</strong> and arrange payment after approval.</p>}
      {receipt === "already-requested" && <p>We already have this request. Email us to make changes.</p>}
      <button className="text-link" type="button" onClick={() => {
        setReceipt(null);
        onReceipt(false);
        setDraft(blankDraft);
        setDogDrafts([]);
        onEditDates();
      }}>Request Another Booking</button>
    </section>
  );

  return (
    <section className="booking-request" aria-labelledby="booking-request-title">
      <h3 ref={heading} tabIndex={-1} id="booking-request-title">Dog and Handoff Details</h3>
      <div className="booking-summary">
        <div><strong>{label}</strong><p>{dates}{dogs > 1 && ` · ${dogs} dogs`}</p></div>
        <button className="text-link" type="button" disabled={pending} onClick={() => { setMessage(""); onEditDates(); }}>Edit Dates</button>
      </div>
      <form className="admin-form booking-details-form" onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        if (!handoffsValid) {
          setMessage(messages.invalid);
          return;
        }
        data.set("service", stay.service);
        data.set("first", stay.first);
        data.set("duration", String(stay.visits ? 1 : duration));
        if (stay.visits) data.set("visits", JSON.stringify(stay.visits));
        if (dogs > 1) data.set("additionalDogs", JSON.stringify(selectedDogs.slice(1)));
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
          {selectedDogs.map((dog, index) => {
            const dogName = dog.dogName.trim();
            const dogLabel = dogName || `Dog ${index + 1}`;
            return (
                <fieldset key={index} className="booking-dog">
                  <legend className={dogs === 1 ? "sr-only" : undefined}>{dogLabel}</legend>
                  <div className="booking-dog-fields">
                    <label>Dog Name<input name={index === 0 ? "dogName" : undefined} maxLength={80} required value={dog.dogName}
                      onChange={event => updateDog(index, "dogName", event.target.value)} /></label>
                    <label>Dog Weight (lb)<input name={index === 0 ? "dogWeight" : undefined} type="number" inputMode="decimal" min={0.1} max={999.9} step={0.1} required
                      value={dog.dogWeight} onChange={event => updateDog(index, "dogWeight", event.target.value)} /></label>
                  </div>
                  <fieldset className="booking-crate">
                    <legend>Is Your Dog Crate-Trained?</legend>
                    {["yes", "no"].map(value => <label key={value}>
                      <input name={index === 0 ? "crateTrained" : `crateTrained-${index}`} type="radio" value={value} required checked={dog.crateTrained === value}
                        onChange={() => updateDog(index, "crateTrained", value)} />{value === "yes" ? "Yes" : "No"}
                    </label>)}
                  </fieldset>
                  {dogs > 1 && <button type="button" className="text-link"
                    aria-label={dogName ? `Remove ${dogName} (Dog ${index + 1})` : undefined}
                    onClick={() => {
                      setDogDrafts(previous => [...previous.slice(0, index), ...previous.slice(index + 1)]);
                      setMessage("");
                      setCopyResult("");
                    onRemoveDog();
                    }}>Remove {dogLabel}</button>}
                </fieldset>
            );
          })}
          {dogs < maxCapacity && <button type="button" className="text-link" onClick={() => { setMessage(""); setCopyResult(""); onAddDog(); }}>
            Add Another Dog
          </button>}
          {dogs > 1 && <p className="calendar-note">Same drop-off and pickup times for all dogs.</p>}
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
          <p>{names && <strong>{names} · </strong>}{label} · {dates}</p>
          {stay.visits && <details className="booking-visit-list" open>
            <summary>{stay.visits.length} Visit Dates</summary><p>{stay.visits.map(bookingDateText).join(" · ")}</p>
          </details>}
          {dropoff && <p>Drop-off window {dropoff}</p>}
          {pickup && <p>Pickup window {pickup}</p>}
          {(dropoff || pickup) && <p className="calendar-note">{stay.visits ? "These windows repeat on every visit. " : ""}All times are Omaha time.</p>}
          <BookingPriceSummary count={duration} dogs={dogs} price={price} nights={stay.service === "boarding"} />
          <p>We’ll email our decision. After approval, we’ll confirm the price and arrange payment.</p>
          <a className="text-link" href="#booking-request-title">Edit Details</a>
        </div>
        {message && <p ref={error} tabIndex={-1} role="alert">{message}</p>}
        <button className="button" type="submit" disabled={pending}>{pending ? "Sending Request…" : "Send Booking Request"}</button>
        <details className="booking-platform-options">
          <summary>Send Through Nextdoor or Rover</summary>
          <p>Copy your request and paste it into a private message. Select Message on Nextdoor or Contact on Rover.</p>
          {platformMessage ? (
            <>
              <label>Message to Copy<textarea ref={messageDraft} readOnly value={platformMessage} rows={6} /></label>
              <div className="actions">
                <button className="button" type="button" onClick={copyPlatformMessage} disabled={pending}>Copy Request</button>
                <a className="text-link" href={nextdoorUrl} target="_blank" rel="noopener noreferrer">Open Nextdoor</a>
                <a className="text-link" href={roverUrl} target="_blank" rel="noopener noreferrer">Open Rover</a>
              </div>
              <p role="status">{copyResult}</p>
            </>
          ) : <p>Enter your dog and handoff details above to prepare your message. You can leave the email field blank.</p>}
        </details>
      </form>
    </section>
  );
}
