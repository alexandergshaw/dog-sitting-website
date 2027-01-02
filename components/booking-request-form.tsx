"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { requestBooking } from "@/app/request-actions";
import { dogAgeLimit, dogBreedLimit } from "@/lib/booking-details";
import { bookingDateText, bookingDateWithYear, recurringWeekdayNames, validDogCount, type BookingStay } from "@/lib/availability";
import { blankDog, bookingTimeIssue, bookingHandoffMessage, serviceLabel,
  type BookingChannel, type DogDraft, type HandoffTimes } from "@/lib/booking-handoff";
import { bookingFollowUp } from "@/lib/booking-channels";
import { contactPhone, nextdoorUrl, roverUrl } from "@/lib/site";
import { BookingPriceSummary, estimateText } from "./booking-price-summary";
import { BookingIcon } from "./booking-icon";
import { respond } from "./interaction-motion";
import { DenIllustration } from "./den-illustration";
import { illustrate } from "./illustration-motion";
import { SavedBookingDetails, type DogShortcut } from "./saved-booking-details";
import { bookingPhone, bookingPhoneError, bookingPhoneExample } from "@/lib/booking-phone";
import { CopyBookingMessage } from "./copy-booking-message";
import { timeLabel } from "./booking-time-fields";
import { withinBookingHours, type BookingHours } from "@/lib/booking-hours";

const dogNamesFormat = new Intl.ListFormat("en-US", { type: "conjunction" });
const messages: Record<string, string> = {
  invalid: "Check your dog’s details, email, and handoff times. Pickup must be after drop-off.",
  "queue-full": "We can’t take another online request right now. Please use Contact to ask about your dates.",
  unavailable: "We couldn’t save your request. Your details are still here. Please try again.",
};

const channels = [
  { id: "text", name: "Text", label: "Text Us", description: "Send your request here. You can also follow up by text.", icon: null },
  { id: "website", name: "Email", label: "Request by Email", description: "Request here and get the decision by email.", icon: "/booking-channels/gmail.png" },
  { id: "nextdoor", name: "Nextdoor", label: "Message on Nextdoor", description: "Send your request here. You can also follow up on Nextdoor.", icon: "/booking-channels/nextdoor.jpg" },
  { id: "rover", name: "Rover", label: "Message on Rover", description: "Request and confirm your stay on Rover.", icon: "/booking-channels/rover.jpg" },
] as const;
const roverDestination = { name: "Rover", url: roverUrl, button: "Copy Details and Open Rover",
  directions: "Choose Contact on our Rover profile and select your existing Rover pet profiles." };
const guestFollowUp = {
  text: { href: contactPhone.sms, label: "Open Text Messages", help: "Paste the reference message in your texting app and send it to " + contactPhone.display + "." },
  nextdoor: { href: nextdoorUrl, label: "Open Nextdoor", help: "Choose Message on our business page and paste the reference message in the private conversation." },
} as const;
type Receipt = { status: "requested" | "already-requested"; reference?: string };

function StayDate({ date }: { date: string }) {
  const label = bookingDateWithYear(date);
  const [weekday, ...rest] = label.split(", ");
  return <time dateTime={date} aria-label={label}><span className="stay-weekday">{weekday}, </span>{rest.join(", ")}</time>;
}

export function BookingRequestForm({ stay, duration, price, shortcut, initialDogs, times, hours, channel, onChannelChange,
  onEditDates, onDogCountChange, onPending, onReceipt }: {
  stay: BookingStay | null;
  duration: number;
  price: number | null;
  shortcut: DogShortcut;
  initialDogs: DogDraft[];
  times: HandoffTimes;
  hours: BookingHours | null;
  channel: BookingChannel;
  onChannelChange: (channel: BookingChannel) => void;
  onEditDates: (recheck?: "hours") => void;
  onDogCountChange: (delta: 1 | -1) => void;
  onPending: (pending: boolean) => void;
  onReceipt: (received: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [dogDrafts, setDogDrafts] = useState<DogDraft[]>(initialDogs);
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [pending, startTransition] = useTransition();
  const [copyResult, setCopyResult] = useState<"copied" | "manual" | null>(null);
  const [copyingStay, setCopyingStay] = useState<BookingStay | null>(null);
  const copyAttempt = useRef<symbol | null>(null);
  const clipboardWriting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepStatus = useRef<HTMLSpanElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const messageDraft = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDetailsElement>(null);
  const focusDog = useRef<number | null>(null);
  const dogCountStatus = useRef<HTMLParagraphElement>(null);
  const dogNameInputs = useRef<Array<HTMLInputElement | null>>([]);
  const seriesDates = useMemo(() => {
    if (!stay?.visits) return;
    const format = stay.first.slice(0, 4) === stay.last.slice(0, 4) ? bookingDateText : bookingDateWithYear;
    return stay.visits.map(format).join(" · ");
  }, [stay]);
  const stayIdentity = stay && JSON.stringify([stay.service, stay.first, stay.last, stay.visits, stay.ongoing]);
  const dogs = stay?.dogs ?? 1;

  useLayoutEffect(() => {
    if (receipt?.status === "requested") {
      heading.current?.querySelectorAll(".booking-paw-trail svg").forEach((paw, i) => {
        respond(paw, "print", { delay: i * 80 });
      });
    }
  }, [receipt]);

  useEffect(() => {
    const target = heading.current;
    if (!stayIdentity || !target) return;
    // Let the newly mounted heading and description reach the accessibility
    // tree before focusing. Never pull focus back from someone who moved on.
    const previous = document.activeElement;
    let announce: number | undefined;
    let stopLetter: (() => void) | undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (document.activeElement !== previous || heading.current !== target) return;
        if (receipt) {
          // Finish positioning the new card before handing off focus. A
          // later scroll would override the guest's next navigation action.
          const card = target.closest(".booking-receipt") ?? target;
          card.scrollIntoView({ block: "start", behavior: "instant" });
          target.focus({ preventScroll: true });
          if (receipt.status === "requested") stopLetter = illustrate("delivery");
          return;
        }
        if (window.matchMedia("(max-width: 540px)").matches) {
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "start" });
        } else target.focus();
        const status = stepStatus.current;
        if (status) {
          // Announce after the calendar removal events have settled. Some
          // readers silently relocate their cursor to the new heading first.
          announce = window.setTimeout(() => {
            if (document.activeElement !== target) return;
            const summary = document.getElementById("booking-request-summary");
            status.textContent = `Step 2 of 2. ${target.textContent}. ${summary?.textContent ?? ""}`;
          }, 150);
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(announce);
      stopLetter?.();
    };
  }, [stayIdentity, receipt]);
  useEffect(() => { if (message) error.current?.focus(); }, [message]);
  useEffect(() => {
    const index = focusDog.current;
    if (index !== null && index < dogs) {
      // The heading already describes the initial party. Only announce edits.
      if (dogCountStatus.current) dogCountStatus.current.textContent = `${dogs} ${dogs === 1 ? "dog" : "dogs"} selected.`;
      const input = dogNameInputs.current[index];
      input?.focus();
      respond(input?.closest(".booking-dog")?.querySelector(".booking-dog-heading strong"), "settle");
      respond(input?.form?.querySelector(".booking-price strong + strong"), "settle");
    }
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
  const dates = stay.ongoing ? recurringWeekdayNames(stay.ongoing) + " · Starts " + bookingDateWithYear(stay.first) + " · Never Ends" :
    bookingDateWithYear(stay.first) + (stay.first === stay.last ? "" : " – " + bookingDateWithYear(stay.last));
  const hasTimes = times.dropoffTime && times.pickupTime;
  const destination = channel === "rover" ? roverDestination : null;
  const estimate = destination ? "Rover handles rates and payment." :
    estimateText(stay.ongoing?.length ?? duration, dogs, price, Boolean(stay.ongoing));
  const schedule = hasTimes ? `Drop-off ${timeLabel(times.dropoffTime)}. Pickup ${timeLabel(times.pickupTime)}.` : "Set times on Rover.";
  const requestSummary = `${label}. ${dates}. ${schedule} ${dogs} ${dogs === 1 ? "dog" : "dogs"}. ${estimate}`;
  const followUp = channel === "text" || channel === "nextdoor" ? guestFollowUp[channel] : null;
  const hoursChanged = hasTimes && (!hours || !withinBookingHours(hours, "dropoffTime", times.dropoffTime) ||
    !withinBookingHours(hours, "pickupTime", times.pickupTime));
  const platformMessage = channel === "rover" && !hoursChanged ? bookingHandoffMessage("rover", stay, times, selectedDogs) : "";
  const busy = copyingStay === stay;

  function resetCopy() {
    copyAttempt.current = null;
    setCopyingStay(null);
    setCopyResult(null);
  }

  async function copyPlatformMessage(checked: BookingStay) {
    if (copyAttempt.current) return;
    if (clipboardWriting.current) {
      setMessage("Wait for the previous copy to finish, then try again.");
      return;
    }
    if (!platformMessage) {
      setMessage("Enter both times in order, or clear them to continue.");
      return;
    }
    const attempt = Symbol();
    copyAttempt.current = attempt;
    clipboardWriting.current = true;
    setCopyingStay(checked);
    setMessage("");
    setCopyResult(null);
    try {
      await navigator.clipboard.writeText(platformMessage);
      if (copyAttempt.current !== attempt) return;
      setCopyResult("copied");
      // Keep the live form in this tab. If popups are blocked, the visible
      // Open Rover link works without saving a copy of the stay.
      window.open(roverDestination.url, "_blank", "noopener,noreferrer");
    } catch {
      if (copyAttempt.current !== attempt) return;
      if (preview.current) preview.current.open = true;
      messageDraft.current?.focus();
      messageDraft.current?.select();
      setCopyResult("manual");
    } finally {
      clipboardWriting.current = false;
      if (copyAttempt.current === attempt) {
        copyAttempt.current = null;
        setCopyingStay(null);
      }
    }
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
    if (pending || !validDogCount(dogs + (index === undefined ? 1 : -1))) return;
    setMessage("");
    resetCopy();
    if (index === undefined) {
      focusDog.current = dogs;
    } else {
      focusDog.current = Math.min(index, dogs - 2);
      setDogDrafts(previous => [...previous.slice(0, index), ...previous.slice(index + 1)]);
    }
    onDogCountChange(index === undefined ? 1 : -1);
  }

  if (receipt) return (
    <section className="booking-receipt" aria-labelledby="booking-receipt-title">
      <div className="receipt-heading">
        <h3 ref={heading} tabIndex={-1} id="booking-receipt-title" aria-describedby="booking-decision">
          {receipt.status === "already-requested" ? "Request Already on File" : "Request Received"}
          {receipt.status === "requested" && <span className="booking-paw-trail" aria-hidden="true">
            <BookingIcon name="paw" /><BookingIcon name="paw" /><BookingIcon name="paw" />
          </span>}
        </h3>
        <DenIllustration scene="delivery" replay={receipt.status === "requested"} />
      </div>
      <p>{label} · {dates}{dogs > 1 && ` · ${dogs} dogs`}</p>
      {stay.visits && !stay.ongoing && stay.visits.length > 12 ? <details className="booking-visit-list">
        <summary>Weekly Daycare Series · {stay.visits.length} visits</summary>
        <p>{seriesDates}</p>
      </details> : stay.visits && <div className="booking-series-details">
        <strong>{stay.ongoing ? "First Eight Weeks" : `Weekly Daycare Series · ${stay.visits.length} visits`}</strong>
        <p>{seriesDates}</p>
      </div>}
      {receipt.reference && <p className="booking-reference">Reference <strong>{receipt.reference}</strong></p>}
      {receipt.status === "already-requested" ? <p id="booking-decision">Check your email for a decision, or contact us with your reference.</p> :
        <p id="booking-decision">The request for {names} is pending. We’ll email the decision to <strong>{email}</strong>.
          If approved, the email will include your times and a calendar link.</p>}
      {receipt.reference && followUp && <div className="booking-receipt-follow-up">
        <h4>Follow Up {channel === "text" ? "by Text" : "on Nextdoor"}</h4>
        <p>{followUp.help}</p>
        <CopyBookingMessage key={receipt.reference} message={bookingFollowUp(receipt.reference)} showPaw />
        {channel === "text" ? <a className="button" href={followUp.href}>{followUp.label}</a> :
          <a className="button" href={followUp.href} target="_blank" rel="noopener noreferrer">{followUp.label}</a>}
      </div>}
      <SavedBookingDetails shortcut={shortcut} dogs={selectedDogs} />
      <button className="text-link" type="button" onClick={() => {
        setReceipt(null);
        onReceipt(false);
        setEmail("");
        setCustomerPhone("");
        setDogDrafts([]);
        onEditDates();
      }}>Request Another Booking</button>
    </section>
  );

  return (
    <section className="booking-request" aria-labelledby="booking-request-title">
      <h3 ref={heading} tabIndex={-1} id="booking-request-title" aria-describedby="booking-request-summary"
        onBlur={() => { if (stepStatus.current) stepStatus.current.textContent = ""; }}>Request Your Stay</h3>
      {/* Orca may classify role="status" as a static status bar instead of a live update. */}
      <span ref={stepStatus} className="sr-only" aria-live="polite" aria-atomic="true" />
      <span id="booking-request-summary" hidden>{requestSummary}</span>
      <form className="admin-form booking-details-form" data-channel={channel} onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        if (hoursChanged) {
          onEditDates("hours");
          return;
        }
        if (channel === "rover") {
          void copyPlatformMessage(stay);
          return;
        }
        const data = new FormData(event.currentTarget);
        if (bookingPhone(data.get("customerPhone")) === null) {
          setMessage(bookingPhoneError);
          return;
        }
        const timeIssue = bookingTimeIssue(stay, times, channel);
        if (timeIssue) {
          setMessage(timeIssue.message + " Use Edit Dates & Times to update your stay.");
          return;
        }
        data.set("dropoffTime", times.dropoffTime);
        data.set("pickupTime", times.pickupTime);
        data.set("service", stay.service);
        data.set("channel", channel);
        data.set("first", stay.first);
        data.set("duration", String(stay.visits ? 1 : duration));
        if (stay.visits) data.set("visits", JSON.stringify(stay.visits));
        if (stay.ongoing) data.set("ongoing", JSON.stringify(stay.ongoing));
        if (dogs > 1) data.set("additionalDogs", JSON.stringify(selectedDogs.slice(1)));
        setMessage("");
        onPending(true);
        startTransition(async () => {
          try {
            const result = await requestBooking("", data);
            if (result.status === "requested" || result.status === "already-requested") {
              setReceipt(result);
              onReceipt(true);
            }
            else if (result.status === "hours-changed") onEditDates("hours");
            else setMessage(messages[result.status] ?? messages.unavailable);
          } catch {
            setMessage(messages.unavailable);
          } finally {
            onPending(false);
          }
        });
      }}>
        <div className="booking-summary">
          <div className="booking-stay-heading">
            <strong><BookingIcon name={stay.service} />{stay.visits ? "Weekly Daycare" : label}</strong>
            <button type="button" className="text-link" disabled={pending}
              aria-label="Edit Dates & Times" onClick={() => { setMessage(""); resetCopy(); onEditDates(); }}>
              <BookingIcon name="edit" />Edit
            </button>
          </div>
          {stay.visits && <p>{dates}</p>}
          <div className="booking-stops">
            <div>
              <span>Drop-Off</span>
              {!stay.visits && <StayDate date={stay.first} />}
              {hasTimes && <time dateTime={times.dropoffTime}>{timeLabel(times.dropoffTime)}</time>}
            </div>
            <div>
              <span>Pickup</span>
              {!stay.visits && <StayDate date={stay.last} />}
              {hasTimes && <time dateTime={times.pickupTime}>{timeLabel(times.pickupTime)}</time>}
            </div>
          </div>
          {!hasTimes && <p>Set times on Rover</p>}
          {stay.visits && <details className="booking-visit-list">
            <summary>{stay.ongoing ? "First Eight Weeks" : `Weekly Daycare Series · ${stay.visits.length} visits`}</summary>
            <p>{seriesDates}</p>
          </details>}
          {destination && <p>{dogs} {dogs === 1 ? "dog" : "dogs"}</p>}
        </div>
        <fieldset className="booking-channels" disabled={pending}>
          <legend>Request Method</legend>
          <div className="booking-channel-list">{channels.map(option => (
            <label className="booking-channel" key={option.id}>
              <input type="radio" name="booking-channel" value={option.id} checked={channel === option.id}
                aria-label={option.label} aria-describedby={`booking-channel-${option.id}-help`} onChange={event => {
                  respond(event.currentTarget.nextElementSibling, "tap");
                  resetCopy();
                  setMessage("");
                  onChannelChange(option.id);
                }} />
              {option.icon ? <Image className="booking-channel-icon" src={option.icon} width={22} height={22} alt="" unoptimized /> :
                <BookingIcon name="text" />}
              <span>{option.name}</span>
              {channel === option.id && <span className="booking-channel-check"><BookingIcon name="check" /></span>}
              <span className="sr-only" id={`booking-channel-${option.id}-help`}>{option.description}</span>
            </label>
          ))}</div>
          {followUp && <p className="booking-channel-note">{channels.find(option => option.id === channel)?.description}</p>}
        </fieldset>
        {!destination && <fieldset disabled={pending} className="booking-inputs">
          <legend className="sr-only">Dog and Contact Details</legend>
          <div className="booking-pet-heading">
            <h4>{dogs > 1 ? "Your Dogs" : "Your Dog"}</h4>
            <SavedBookingDetails shortcut={shortcut} dogs={selectedDogs} disabled={busy}
              onUse={filled => {
                setDogDrafts([...filled, ...dogDrafts.slice(dogs)]);
                resetCopy();
                setMessage("");
              }} />
          </div>
            {selectedDogs.map((dog, index) => {
              const dogName = dog.dogName.trim();
              const dogLabel = dogName || `Dog ${index + 1}`;
              return (
                <fieldset key={index} className="booking-dog">
                  <legend className="sr-only">{dogLabel}</legend>
                  {dogs > 1 && <div className="booking-dog-heading">
                    <strong>{dogLabel}</strong>
                    <button type="button" className="text-link"
                      aria-label={dogName ? `Remove ${dogName} (Dog ${index + 1})` : `Remove ${dogLabel}`}
                      onClick={() => changeDogs(index)}><BookingIcon name="remove" />Remove</button>
                  </div>}
                  <div className="booking-dog-fields">
                    <label>Dog Name<input ref={input => { dogNameInputs.current[index] = input; }}
                      aria-describedby={dogs > 1 ? `dog-position-${index}` : undefined}
                      name={index === 0 ? "dogName" : undefined} maxLength={80} autoComplete="off" required value={dog.dogName}
                      onChange={event => updateDog(index, "dogName", event.target.value)} /></label>
                    <label>Weight
                      <span className="booking-weight">
                        <input name={index === 0 ? "dogWeight" : undefined} type="number" inputMode="decimal" min={0.1} max={20} step={0.1} autoComplete="off" required
                          placeholder="Max 20" aria-label="Dog Weight in pounds, maximum 20 pounds"
                          aria-describedby={dogs > 1 ? `dog-label-${index}` : undefined} value={dog.dogWeight}
                          onChange={event => updateDog(index, "dogWeight", event.target.value)} />
                        <span aria-hidden="true">lb</span>
                      </span>
                    </label>
                    <label><span>Age <span className="booking-optional">(Optional)</span></span>
                      <input name={index === 0 ? "dogAge" : undefined} maxLength={dogAgeLimit} autoComplete="off"
                        placeholder="e.g. 8 months" aria-describedby={dogs > 1 ? `dog-label-${index}` : undefined}
                        value={dog.dogAge ?? ""} onChange={event => updateDog(index, "dogAge", event.target.value)} />
                    </label>
                    <label><span>Breed <span className="booking-optional">(Optional)</span></span>
                      <input name={index === 0 ? "dogBreed" : undefined} maxLength={dogBreedLimit} autoComplete="off"
                        placeholder="e.g. Terrier mix" aria-describedby={dogs > 1 ? `dog-label-${index}` : undefined}
                        value={dog.dogBreed ?? ""} onChange={event => updateDog(index, "dogBreed", event.target.value)} />
                    </label>
                  </div>
                  <span hidden id={`dog-position-${index}`}>Dog {index + 1} of {dogs}.</span>
                  {dogs > 1 && <span hidden id={`dog-label-${index}`}>{dogLabel}</span>}
                  <div className="booking-crate" role="radiogroup" aria-label={`Is ${dogName || (dogs > 1 ? dogLabel : "your dog")} crate-trained?`}>
                    <span>Crate-Trained?</span>
                    <div>
                      {["yes", "no"].map(value => <label key={value}>
                        <input name={index === 0 ? "crateTrained" : `crateTrained-${index}`} type="radio" autoComplete="off" value={value} required checked={dog.crateTrained === value}
                          onChange={event => {
                            respond(event.currentTarget.parentElement?.querySelector("span"), "tap");
                            updateDog(index, "crateTrained", value);
                          }} />
                        {dog.crateTrained === value && <BookingIcon name="check" />}<span>{value === "yes" ? "Yes" : "No"}</span>
                      </label>)}
                    </div>
                  </div>
                </fieldset>
              );
            })}
            <button type="button" className="text-link booking-add" disabled={!validDogCount(dogs + 1)} onClick={() => changeDogs()}>
              <BookingIcon name="add" />Add Another Dog
            </button>
            <p ref={dogCountStatus} className="sr-only" role="status" aria-live="polite" aria-atomic="true" />
            <div className="booking-contact">
              <h4>Contact Details</h4>
              <label>Email Address<input name="email" type="email" autoComplete="email" maxLength={254} required
                value={email} onChange={event => { setEmail(event.target.value); setMessage(""); }} /></label>
              <label><span>Mobile Number <span className="booking-optional">(Optional)</span></span>
                <input name="customerPhone" type="tel" autoComplete="tel" maxLength={32}
                  placeholder={bookingPhoneExample} value={customerPhone} aria-describedby="booking-mobile-help"
                  onChange={event => { setCustomerPhone(event.target.value); setMessage(""); }} /></label>
              <p id="booking-mobile-help">For texts about this booking.</p>
              <div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
            </div>
        </fieldset>}
        <div className="booking-review">
          {destination ? <>
            <p id="request-next-step">Rover handles rates, payment, and confirmation.
              {stay.ongoing ? " Choose Repeat Weekly on Rover." : stay.visits && " Use the listed dates for this series."}</p>
            <p>{destination.directions}</p>
          </> : <>
            <BookingPriceSummary count={stay.ongoing?.length ?? duration} dogs={dogs} price={price} nights={stay.service === "boarding"} weekly={Boolean(stay.ongoing)} />
            <p id="request-next-step">We’ll email you to confirm your dates. Pay after approval.</p>
          </>}
          {message && <p ref={error} tabIndex={-1} role="alert">{message}</p>}
          <button className="button" type="submit" disabled={pending || busy}
            aria-describedby={destination ? "request-next-step" : "booking-request-summary request-next-step"}>
            {busy ? "Copying…" : pending ? "Sending Request…" : destination?.button ?? "Send Request"}
            {!busy && !pending && <BookingIcon name="arrow" />}
          </button>
        </div>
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
