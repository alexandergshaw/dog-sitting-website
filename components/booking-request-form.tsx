"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { requestBooking } from "@/app/request-actions";
import { bookingDateText, maxCapacity, type BookingStay } from "@/lib/availability";
import { blankDog, bookingHandoffs, bookingHandoffMessage, serviceLabel, storeHandoffDraft,
  type BookingChannel, type DogDraft, type ExternalChannel, type HandoffDraft } from "@/lib/booking-handoff";
import { nextdoorUrl, roverUrl } from "@/lib/site";
import { BookingPriceSummary } from "./booking-price-summary";
import { SavedBookingDetails } from "./saved-booking-details";
import { emptyDog } from "@/lib/saved-booking-details";
import { bookingPhone, bookingPhoneError, bookingPhoneExample } from "@/lib/booking-phone";

const dogNamesFormat = new Intl.ListFormat("en-US", { type: "conjunction" });
const messages: Record<string, string> = {
  invalid: "Check your dog’s details, email, and handoff times. Pickup must be after drop-off.",
  "queue-full": "We can’t take another online request right now. Please use Contact to ask about your dates.",
  unavailable: "We couldn’t save your request. Your details are still here. Please try again.",
};

const blankDraft = { dropoffTime: "", pickupTime: "", email: "" };
type Draft = typeof blankDraft;

const channels = [
  { id: "website", label: "Request by Email", description: "Send your request using this form.", icon: "/booking-channels/gmail.png" },
  { id: "nextdoor", label: "Message on Nextdoor", description: "Send your details in a private message.", icon: "/booking-channels/nextdoor.jpg" },
  { id: "rover", label: "Message on Rover", description: "Complete your booking request on Rover.", icon: "/booking-channels/rover.jpg" },
] as const;
const destinations = {
  nextdoor: { name: "Nextdoor", url: nextdoorUrl, button: "Copy Message and Open Nextdoor",
    directions: "Choose Message on our Nextdoor page, then paste into the private conversation." },
  rover: { name: "Rover", url: roverUrl, button: "Copy Details and Open Rover",
    directions: "Choose Contact on our Rover profile and select your existing Rover pet profiles." },
} as const;

export function BookingRequestForm({ stay, duration, price, restored, onEditDates, onDepart, checkingDogCount, dogCountStatus,
  onDogCountChange, onClearDogCountStatus, onPending, onReceipt }: {
  stay: BookingStay | null;
  duration: number;
  price: number | null;
  restored: HandoffDraft | null;
  onEditDates: (recheck?: boolean) => void;
  onDepart: (stay: BookingStay) => void;
  checkingDogCount: boolean;
  dogCountStatus: string;
  onDogCountChange: (delta: 1 | -1, applyDraft: () => void) => Promise<void>;
  onClearDogCountStatus: () => void;
  onPending: (pending: boolean) => void;
  onReceipt: (received: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => ({ ...blankDraft, ...restored?.times }));
  const [customerPhone, setCustomerPhone] = useState("");
  const [dogDrafts, setDogDrafts] = useState<DogDraft[]>(() => restored?.dogs ?? []);
  const [channel, setChannel] = useState<BookingChannel>(restored?.channel ?? "website");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<"requested" | "already-requested" | null>(null);
  const [pending, startTransition] = useTransition();
  const [copyResult, setCopyResult] = useState<"copied" | "manual" | null>(null);
  const [copyingStay, setCopyingStay] = useState<BookingStay | null>(null);
  const copyAttempt = useRef<symbol | null>(null);
  const clipboardWriting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const messageDraft = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDetailsElement>(null);
  const focusDog = useRef<number | null>(null);
  const dogNameInputs = useRef<Array<HTMLInputElement | null>>([]);
  const stayIdentity = stay && JSON.stringify([stay.service, stay.first, stay.last, stay.visits]);
  const dogs = stay?.dogs ?? 1;

  useEffect(() => {
    const target = heading.current;
    if (!stayIdentity || !target) return;
    if (window.matchMedia("(max-width: 540px)").matches) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    } else target.focus();
  }, [stayIdentity, receipt]);
  useEffect(() => { if (message) error.current?.focus(); }, [message]);
  useEffect(() => {
    const index = focusDog.current;
    if (index !== null && index < dogs) dogNameInputs.current[index]?.focus();
    focusDog.current = null;
  }, [dogs]);
  useLayoutEffect(() => () => { copyAttempt.current = null; }, [stay]);
  useEffect(() => {
    const clear = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      copyAttempt.current = null;
      setCopyingStay(null);
      setCopyResult(null);
    };
    window.addEventListener("pageshow", clear);
    return () => window.removeEventListener("pageshow", clear);
  }, []);

  if (!stay) return null;
  const selectedDogs = Array.from({ length: dogs }, (_, index) => dogDrafts[index] ?? blankDog);
  const names = dogNamesFormat.format(selectedDogs.map(dog => dog.dogName.trim()).filter(Boolean));
  const label = serviceLabel(stay);
  const dates = bookingDateText(stay.first) + (stay.first === stay.last ? "" : " – " + bookingDateText(stay.last));
  const { dropoff, pickup, pickupDay, valid: handoffsValid } = bookingHandoffs(stay, draft);
  const destination = channel === "website" ? null : destinations[channel];
  const platformMessage = channel === "website" ? "" : bookingHandoffMessage(channel, stay, draft, selectedDogs);
  const busy = copyingStay === stay;

  function resetCopy() {
    copyAttempt.current = null;
    setCopyingStay(null);
    setCopyResult(null);
  }

  async function copyPlatformMessage(external: ExternalChannel, checked: BookingStay) {
    if (copyAttempt.current) return;
    if (clipboardWriting.current) {
      setMessage("Wait for the previous copy to finish, then try again.");
      return;
    }
    if (!platformMessage) {
      setMessage(external === "rover" ? "Enter both times in order, or clear them to continue." :
        "Check each dog’s details and the drop-off and pickup times.");
      return;
    }
    const attempt = Symbol();
    copyAttempt.current = attempt;
    clipboardWriting.current = true;
    setCopyingStay(checked);
    setMessage("");
    setCopyResult(null);
    let departing = false;
    try {
      await navigator.clipboard.writeText(platformMessage);
      if (copyAttempt.current !== attempt) return;
      setCopyResult("copied");
      if (storeHandoffDraft({ channel: external, stay: checked, times: draft, dogs: selectedDogs })) {
        onDepart(checked);
        window.location.assign(destinations[external].url);
        departing = true;
      } else if (preview.current) preview.current.open = true;
    } catch {
      if (copyAttempt.current !== attempt) return;
      if (preview.current) preview.current.open = true;
      messageDraft.current?.focus();
      messageDraft.current?.select();
      setCopyResult("manual");
    } finally {
      clipboardWriting.current = false;
      if (copyAttempt.current === attempt && !departing) {
        copyAttempt.current = null;
        setCopyingStay(null);
      }
    }
  }

  function update(field: keyof Draft, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setMessage("");
    resetCopy();
  }

  function updateDog(index: number, field: keyof DogDraft, value: string) {
    setDogDrafts(previous => {
      const next = [...previous];
      next[index] = { ...(previous[index] ?? blankDog), [field]: value };
      return next;
    });
    setMessage("");
    resetCopy();
  }

  function changeDogs(index?: number) {
    if (checkingDogCount) return;
    setMessage("");
    resetCopy();
    void onDogCountChange(index === undefined ? 1 : -1, () => {
      if (index === undefined) {
        focusDog.current = dogs;
      } else {
        focusDog.current = Math.min(index, dogs - 2);
        setDogDrafts(previous => [...previous.slice(0, index), ...previous.slice(index + 1)]);
      }
    });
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
        setCustomerPhone("");
        setDogDrafts([]);
        setChannel("website");
        onEditDates();
      }}>Request Another Booking</button>
    </section>
  );

  return (
    <section className="booking-request" aria-labelledby="booking-request-title">
      <h3 ref={heading} tabIndex={-1} id="booking-request-title">Request Your Stay</h3>
      <div className="booking-summary">
        <div><strong>{label}</strong><p>{dates}{dogs > 1 && ` · ${dogs} dogs`}</p></div>
        <button className="text-link" type="button" disabled={pending || checkingDogCount}
          onClick={() => { setMessage(""); resetCopy(); onEditDates(); }}>Edit Dates</button>
      </div>
      <fieldset className="booking-channels" disabled={pending || checkingDogCount}>
        <legend>How Would You Like to Request?</legend>
        <div className="booking-channel-list">{channels.map(option => (
          <div className="booking-channel" key={option.id}>
            <label>
              <input type="radio" name="booking-channel" checked={channel === option.id}
                aria-describedby={`booking-channel-${option.id}-help`} onChange={() => {
                  resetCopy();
                  setMessage("");
                  if (option.id === "rover") onClearDogCountStatus();
                  setChannel(option.id);
                }} />
              <Image className="booking-channel-icon" src={option.icon} width={24} height={24} alt="" unoptimized />
              <span>{option.label}</span>
            </label>
            <p id={`booking-channel-${option.id}-help`}>{option.description}</p>
          </div>
        ))}</div>
      </fieldset>
      <form className="admin-form booking-details-form" onSubmit={event => {
        event.preventDefault();
        if (pending || checkingDogCount) return;
        if (channel !== "website") {
          void copyPlatformMessage(channel, stay);
          return;
        }
        const data = new FormData(event.currentTarget);
        if (bookingPhone(data.get("customerPhone")) === null) {
          setMessage(bookingPhoneError);
          return;
        }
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
        <SavedBookingDetails current={{ ...draft, dogs: channel === "rover" ? [] : selectedDogs }}
          reuseDogs={channel !== "rover"} useEmail={channel === "website"} disabled={pending || busy} onUse={saved => {
            let next = 0;
            const filled = selectedDogs.map(dog => emptyDog(dog) && next < saved.dogs.length ? saved.dogs[next++] : dog);
            if (channel !== "rover" && next > 0) setDogDrafts([...filled, ...dogDrafts.slice(dogs)]);
            setDraft(previous => ({
              dropoffTime: previous.dropoffTime || saved.dropoffTime,
              pickupTime: previous.pickupTime || saved.pickupTime,
              email: previous.email || (channel === "website" ? saved.email : ""),
            }));
            resetCopy();
            setMessage("");
          }} />
        <fieldset disabled={pending} className="booking-inputs">
          <legend className="sr-only">Dog and Handoff Details</legend>
          {channel !== "rover" && selectedDogs.map((dog, index) => {
            const dogName = dog.dogName.trim();
            const dogLabel = dogName || `Dog ${index + 1}`;
            return (
                <fieldset key={index} className="booking-dog">
                  <legend className={dogs === 1 ? "sr-only" : undefined}>{dogLabel}</legend>
                  <div className="booking-dog-fields">
                    <label>Dog Name<input ref={input => { dogNameInputs.current[index] = input; }}
                      name={index === 0 ? "dogName" : undefined} maxLength={80} required value={dog.dogName}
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
                  {dogs > 1 && <button type="button" className="text-link" aria-disabled={checkingDogCount || undefined}
                    aria-label={dogName ? `Remove ${dogName} (Dog ${index + 1})` : undefined}
                    onClick={() => changeDogs(index)}>Remove {dogLabel}</button>}
                </fieldset>
            );
          })}
          {channel !== "rover" && dogs < maxCapacity && <button type="button" className="text-link" aria-disabled={checkingDogCount || undefined}
            onClick={() => changeDogs()}>
            Add Another Dog
          </button>}
          {channel !== "rover" && dogCountStatus && <p role="status">{dogCountStatus}</p>}
          {dogs > 1 && <p className="calendar-note">Same drop-off and pickup times for all dogs.</p>}
          {channel === "rover" && <p className="calendar-note">Add times if you’d like to include them in the draft.</p>}
          <div className="booking-dates">
            <label>Drop-Off Time <small>{stay.visits ? "Each visit" : bookingDateText(stay.first)} · Omaha time</small>
              <input name="dropoffTime" type="time" required={channel !== "rover"} value={draft.dropoffTime} onChange={event => update("dropoffTime", event.target.value)} /></label>
            <label>Pickup Time <small>{stay.visits ? "Each visit" : bookingDateText(pickupDay)} · Omaha time</small>
              <input name="pickupTime" type="time" required={channel !== "rover"} value={draft.pickupTime} onChange={event => update("pickupTime", event.target.value)} /></label>
          </div>
          {channel === "website" && <>
            <label>Your Email<input name="email" type="email" autoComplete="email" maxLength={254} required
              value={draft.email} onChange={event => update("email", event.target.value)} /></label>
            <label>Mobile Number (Optional)<input name="customerPhone" type="tel" autoComplete="tel" maxLength={32}
              placeholder={bookingPhoneExample} value={customerPhone} aria-describedby="booking-mobile-help"
              onChange={event => { setCustomerPhone(event.target.value); setMessage(""); }} /></label>
            <p id="booking-mobile-help" className="calendar-note">Add your number if we can text you about this booking.</p>
            <div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
          </>}
        </fieldset>
        <div className="booking-review">
          <h4>Review Your Request</h4>
          <p>{channel !== "rover" && names && <strong>{names} · </strong>}{label} · {dates}</p>
          {stay.visits && <details className="booking-visit-list" open>
            <summary>{stay.visits.length} Visit Dates</summary><p>{stay.visits.map(bookingDateText).join(" · ")}</p>
          </details>}
          {dropoff && <p>Drop-off window {dropoff}</p>}
          {pickup && <p>Pickup window {pickup}</p>}
          {(dropoff || pickup) && <p className="calendar-note">{stay.visits ? "These windows repeat on every visit. " : ""}All times are Omaha time.</p>}
          {channel !== "rover" && <BookingPriceSummary count={duration} dogs={dogs} price={price} nights={stay.service === "boarding"} />}
          {channel === "website" && <p>We’ll email our decision. After approval, we’ll confirm the price and arrange payment.</p>}
          {channel === "nextdoor" && <p>Send your message privately. We’ll confirm the stay and final price in our reply.</p>}
          {channel === "rover" && <p>Rover shows its own rates and fees. {stay.visits && "Use the listed dates for this series."}</p>}
          {channel !== "rover" && <a className="text-link" href="#booking-request-title">Edit Details</a>}
        </div>
        {message && <p ref={error} tabIndex={-1} role="alert">{message}</p>}
        {destination && <p>{destination.directions}</p>}
        <button className="button" type="submit" disabled={pending || busy || checkingDogCount}>
          {busy ? "Copying…" : pending ? "Sending Request…" : destination?.button ?? "Send Booking Request"}
        </button>
        {destination && <div className="booking-platform-options">
          <p role="status">
            {copyResult === "manual" && "Copy the selected text, then open the profile."}
            {copyResult === "copied" && "Details copied. Use the link below to continue."}
          </p>
          {platformMessage && <details ref={preview}>
            <summary>Preview Message</summary>
            <label>Message to Copy<textarea ref={messageDraft} readOnly value={platformMessage} rows={6} /></label>
          </details>}
          <a className="text-link" href={destination.url} target="_blank" rel="noopener noreferrer"
            onClick={resetCopy}>{copyResult ? "Open " + destination.name : "Open Profile Without Copying"} <span aria-hidden="true">↗</span></a>
        </div>}
      </form>
    </section>
  );
}
