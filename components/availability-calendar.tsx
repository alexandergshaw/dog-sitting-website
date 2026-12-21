"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkBookingStay, loadBookingMonth, type StayCheck } from "@/app/request-actions";
import { advanceBookingDate, bookingDateText as dateText, bookingDateWithYear, bookingWeekday as weekday, datesInRange, finalCalendarDate, initialAvailabilityRange, isCalendarDay, maxCapacity, slotsForService, stayLength, weeklyDaycareLimit, weeklyVisitDates, type BookingStay, type CareService, type DailySlots } from "@/lib/availability";
import { BookingPriceSummary } from "./booking-price-summary";
import { BookingRequestForm } from "./booking-request-form";
import { BookingTimeFields } from "./booking-time-fields";
import { allowedTimes, bookingTimeIssue, emptyTimes, takeHandoffDraft,
  type BookingChannel, type HandoffDraft, type HandoffTimes } from "@/lib/booking-handoff";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const compactRange = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const compactRangeWithYear = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const labels = { daycare: "Doggy Daycare", boarding: "Overnight Boarding" } as const;

function stayText({ first, last }: BookingStay, today: string) {
  const showYear = last.slice(0, 4) !== today.slice(0, 4);
  const format = showYear ? bookingDateWithYear : dateText;
  return first === last ? format(first) : format(first) + " – " + format(last);
}

async function verifyStay(stay: BookingStay): Promise<StayCheck> {
  try {
    return await checkBookingStay(stay);
  } catch {
    return { status: "unavailable" };
  }
}

export function AvailabilityCalendar({ today, slots, publishedAt, canRequest, rates, prices }: {
  today: string;
  slots: Record<string, DailySlots>;
  publishedAt: number;
  canRequest: boolean;
  rates: Record<CareService, string>;
  prices: Record<CareService, number | null>;
}) {
  const router = useRouter();
  const [year, month] = today.split("-").map(Number);
  const [offset, setOffset] = useState(0);
  const [monthAttempt, setMonthAttempt] = useState(0);
  const [loadedMonth, setLoadedMonth] = useState<{ key: string; canRequest: boolean; slots: Record<string, DailySlots> }>();
  const [stay, setStay] = useState<BookingStay>({ service: "boarding", first: "", last: "" });
  const [checkedStay, setCheckedStay] = useState<BookingStay | null>(null);
  const [times, setTimes] = useState(emptyTimes);
  const [timeIssue, setTimeIssue] = useState<ReturnType<typeof bookingTimeIssue>>(null);
  const [channel, setChannel] = useState<BookingChannel>("website");
  const [weekly, setWeekly] = useState(false);
  const [neverEnds, setNeverEnds] = useState(false);
  const [daysSelected, setDaysSelected] = useState<number[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [pickEnd, setPickEnd] = useState(false);
  const [step, setStep] = useState<"dates" | "details">("dates");
  const [checking, setChecking] = useState(false);
  const [checkingDogCount, setCheckingDogCount] = useState(false);
  const [dogCountStatus, setDogCountStatus] = useState("");
  const [check, setCheck] = useState<StayCheck | null>(null);
  const [changed, setChanged] = useState(false);
  const [draftKey, setDraftKey] = useState(0);
  const [restored, setRestored] = useState<HandoffDraft | null>(null);
  const [expiredSnapshot, setExpiredSnapshot] = useState<number>();
  const [refreshing, refreshInTransition] = useTransition();
  const datesHeading = useRef<HTMLHeadingElement>(null);
  const dateForm = useRef<HTMLFormElement>(null);
  const checkResult = useRef<HTMLDivElement>(null);
  const editFocus = useRef(false);
  const requestSending = useRef(false);
  const requestReceived = useRef(false);
  const checkInFlight = useRef(false);
  const departingStay = useRef<{ stay: BookingStay; times: HandoffTimes } | null>(null);
  const expired = expiredSnapshot === publishedAt;
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const visibleMonth = first.toISOString().slice(0, 7);
  const initialMonth = visibleMonth <= initialAvailabilityRange(today).last.slice(0, 7);
  const monthKey = [visibleMonth, publishedAt, monthAttempt].join("/");
  const currentMonth = loadedMonth?.key === monthKey ? loadedMonth : undefined;
  const monthSlots = initialMonth ? slots : currentMonth?.slots;
  const availabilityReady = Boolean((initialMonth ? canRequest : currentMonth?.canRequest) && !expired);
  const monthLoading = !initialMonth && !currentMonth;
  const hasOpenDates = availabilityReady && Object.entries(monthSlots ?? {}).some(([date, day]) =>
    date.startsWith(visibleMonth) && (slotsForService(day, stay.service) ?? 0) > 0);
  const weeklyMode = weekly && stay.service === "daycare";
  const hasRange = !weeklyMode && isCalendarDay(stay.first) && isCalendarDay(stay.last) && stay.first >= today && stay.first < stay.last;
  const displayRange = hasRange ? (stay.last.slice(0, 4) === today.slice(0, 4) ? compactRange : compactRangeWithYear)
    .formatRange(new Date(stay.first + "T00:00:00Z"), new Date(stay.last + "T00:00:00Z")) : "";
  const dogs = stay.dogs ?? 1;
  const weeklyThrough = isCalendarDay(stay.first) ? advanceBookingDate(stay.first, weeklyDaycareLimit - 1) : undefined;
  const ongoing = weeklyMode && neverEnds ? [...daysSelected].sort((a, b) => a - b) : undefined;
  const seriesStart = ongoing && weeklyThrough ? weeklyVisitDates(stay.first, weeklyThrough, ongoing)[0] : stay.first;
  const visits = ongoing && seriesStart ? weeklyVisitDates(seriesStart, advanceBookingDate(seriesStart, weeklyDaycareLimit - 1), ongoing) :
    weeklyMode && !ongoing && weeklyThrough && stay.last <= weeklyThrough ?
      datesInRange(stay.first, stay.last, today).filter(date => daysSelected.includes(weekday(date)) && !skipped.includes(date)) : [];
  const visitWeekdays = new Set(visits.map(weekday));
  const selection: BookingStay = weeklyMode ? {
    service: "daycare", first: visits[0] ?? "", last: visits.at(-1) ?? "", visits, dogs, ...(ongoing && { ongoing }),
  } : stay;
  const length = stayLength(selection, today);
  const selectedTimes = allowedTimes(ongoing, times);

  useEffect(() => {
    if (initialMonth) return;
    let active = true;
    const unavailable = { canRequest: false, slots: {} };
    void loadBookingMonth(visibleMonth).catch(() => unavailable).then(result => {
      if (active) setLoadedMonth({ ...result, key: monthKey });
    });
    return () => { active = false; };
  }, [initialMonth, monthKey, visibleMonth]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const refreshTimer = setInterval(refresh, availabilityReady ? 120_000 : 25_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(refreshTimer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [availabilityReady, router]);

  useEffect(() => {
    const expiryTimer = setTimeout(() => setExpiredSnapshot(publishedAt), 180_000);
    return () => clearTimeout(expiryTimer);
  }, [publishedAt]);

  useEffect(() => {
    function chooseService() {
      const service = window.location.hash === "#availability-daycare" ? "daycare" :
        window.location.hash === "#availability-boarding" ? "boarding" : null;
      if (!service) return;
      // Let Next update its own URL too. Reusing its internal history state
      // can restore the service hash after hydration and swallow a repeat click.
      window.history.replaceState(null, "", "#availability");
      document.getElementById("availability")?.focus({ preventScroll: true });
      if (checkInFlight.current || requestSending.current) return;
      if (requestReceived.current) {
        requestReceived.current = false;
        setRestored(null);
        setTimes(emptyTimes);
        setChannel("website");
        setDraftKey(key => key + 1);
      }
      if (step === "details") {
        editFocus.current = true;
        setStep("dates");
      }
      setStay(previous => ({ ...previous, service }));
      setTimeIssue(null);
      setCheck(null);
      setDogCountStatus("");
      setChanged(false);
      setSkipped([]);
    }
    // Native links also work when the visitor clicks before React is ready.
    const initialLink = window.setTimeout(chooseService, 0);
    window.addEventListener("hashchange", chooseService);
    return () => {
      window.clearTimeout(initialLink);
      window.removeEventListener("hashchange", chooseService);
    };
  }, [step]);

  useEffect(() => {
    if (step === "dates" && editFocus.current) {
      datesHeading.current?.focus();
      editFocus.current = false;
    }
  }, [step]);

  useEffect(() => {
    if (check) checkResult.current?.focus();
  }, [check]);

  useEffect(() => {
    if (step === "dates" && timeIssue && !checking) {
      dateForm.current?.querySelector<HTMLSelectElement>(`select[name="${timeIssue.field}"]`)?.focus();
    }
  }, [timeIssue, step, checking]);

  function updateStay(next: BookingStay) {
    setStay(next);
    setTimeIssue(null);
    setCheck(null);
    setChanged(false);
    setSkipped([]);
  }

  function showDateMonth(date: string) {
    if (!isCalendarDay(date) || date < today) return;
    const [nextYear, nextMonth] = date.split("-").map(Number);
    setOffset((nextYear - year) * 12 + nextMonth - month);
  }

  function startDate(date: string) {
    const defaultEnd = weeklyMode && isCalendarDay(date) ? advanceBookingDate(date, 27) : date;
    showDateMonth(date);
    updateStay({ ...stay, first: date, last: stay.service === "daycare" ? defaultEnd : "" });
    if (weeklyMode && isCalendarDay(date) && !daysSelected.length) setDaysSelected([weekday(date)]);
    setPickEnd(Boolean(date));
  }

  const checkDates = useCallback(async (selected: BookingStay, schedule: HandoffTimes, method: BookingChannel) => {
    if (checkInFlight.current) return;
    const issue = bookingTimeIssue(selected, schedule, method);
    setTimeIssue(issue);
    if (issue) return;
    checkInFlight.current = true;
    setChannel(method);
    setChecking(true);
    setCheck(null);
    setChanged(false);
    try {
      const result = await verifyStay(selected);
      if (result.status === "available") {
        setTimes(schedule);
        setCheckedStay(selected);
        setStep("details");
      } else setCheck(result);
    } finally {
      checkInFlight.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    function restoreHandoff(returnedStay?: typeof departingStay.current) {
      if (checkInFlight.current) return;
      const draft = takeHandoffDraft(today);
      if (!draft) {
        if (returnedStay) {
          setStep("dates");
          void checkDates(returnedStay.stay, returnedStay.times, "rover");
        }
        return;
      }
      const selected = draft.stay;
      const schedule = allowedTimes(selected.ongoing, draft.times);
      setTimes(schedule);
      setChannel(draft.channel);
      const selectedDays = [...new Set(selected.visits?.map(weekday))];
      setRestored(draft);
      setDraftKey(key => key + 1);
      setStay({ service: selected.service, first: selected.first, last: selected.last, dogs: selected.dogs });
      setWeekly(Boolean(selected.visits));
      setNeverEnds(Boolean(selected.ongoing));
      setDaysSelected(selectedDays);
      setSkipped(selected.visits ? datesInRange(selected.first, selected.last, today)
        .filter(date => selectedDays.includes(weekday(date)) && !selected.visits?.includes(date)) : []);
      setStep("dates");
      setCheckedStay(null);
      void checkDates(selected, schedule, draft.channel);
    }

    const restoreTimer = window.setTimeout(() => restoreHandoff(), 0);
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const returned = departingStay.current;
      departingStay.current = null;
      restoreHandoff(returned);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(restoreTimer);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [checkDates, today]);

  function editDates(recheck = false) {
    editFocus.current = true;
    setPickEnd(false);
    setCheck(null);
    setDogCountStatus("");
    setChanged(recheck);
    setStep("dates");
    if (recheck) router.refresh();
  }

  function changeDogCount(count: number) {
    setStay(previous => ({ ...previous, dogs: count }));
    setCheck(null);
    setChanged(false);
  }

  async function verifyDogCount(delta: 1 | -1, applyDraft: () => void) {
    if (!checkedStay || checkInFlight.current || requestSending.current) return;
    const count = (checkedStay.dogs ?? 1) + delta;
    if (count < 1 || count > maxCapacity) return;
    const next = { ...checkedStay, dogs: count };
    checkInFlight.current = true;
    setCheckingDogCount(true);
    setDogCountStatus(`Checking availability for ${count} ${count === 1 ? "dog" : "dogs"}…`);
    try {
      const result = await verifyStay(next);
      if (result.status === "available") {
        applyDraft();
        changeDogCount(count);
        setCheckedStay(next);
        setDogCountStatus(`Dates available for ${count} ${count === 1 ? "dog" : "dogs"}.`);
        return;
      }
      if (result.status === "blocked") {
        const conflict = result.conflicts[0];
        const detail = conflict?.reason === "insufficient" ? `Only ${conflict.available} ${conflict.available === 1 ? "spot" : "spots"} on ${dateText(conflict.date)}.` :
          conflict?.reason === "full" ? `${dateText(conflict.date)} is full.` :
            conflict ? `${dateText(conflict.date)} is closed for online booking.` : "";
        setDogCountStatus(`These dates can’t fit ${count} ${count === 1 ? "dog" : "dogs"}. ${detail}`.trimEnd());
      } else {
        setDogCountStatus("We couldn’t check the new dog count. Your current details are still here. Try again.");
      }
    } finally {
      checkInFlight.current = false;
      setCheckingDogCount(false);
    }
  }

  function chooseFrequency(next: boolean) {
    if (next === weeklyMode) return;
    setWeekly(next);
    setNeverEnds(false);
    const first = stay.first;
    updateStay({ ...stay, last: next && isCalendarDay(first) ? advanceBookingDate(first, 27) : first });
    if (next && isCalendarDay(first) && !daysSelected.length) setDaysSelected([weekday(first)]);
  }

  const days = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
  const cells = Array.from({ length: first.getUTCDay() + days }, (_, index) => {
    const day = index - first.getUTCDay() + 1;
    return day > 0 ? new Date(Date.UTC(year, month - 1 + offset, day)).toISOString().slice(0, 10) : "";
  });
  return (
    <>
      {step === "dates" && <div className="availability-calendar">
        <h3 ref={datesHeading} tabIndex={-1}>Choose Care, Dates and Times</h3>
        <form ref={dateForm} className="booking-date-form" onSubmit={event => {
          event.preventDefault();
          if (length) void checkDates(selection, selectedTimes, channel);
        }}>
          <fieldset disabled={checking} className="booking-date-fields">
            <legend className="sr-only">Service, Dates and Times</legend>
            <div className="booking-preferences">
              <div className="booking-service-options" role="group" aria-label="Care Service">
                {(Object.keys(labels) as CareService[]).map(service => (
                  <button key={service} type="button" aria-pressed={stay.service === service}
                    onClick={() => updateStay({ ...stay, service })}>
                    <strong>{labels[service]}</strong><small>{rates[service]}</small>
                  </button>
                ))}
              </div>
              {stay.service === "daycare" && <div className="booking-frequency" role="group" aria-label="Daycare Frequency">
                <button type="button" aria-pressed={!weeklyMode} onClick={() => chooseFrequency(false)}>One-Time</button>
                <button type="button" aria-pressed={weeklyMode} onClick={() => chooseFrequency(true)}>Repeat Weekly</button>
              </div>}
              <div className="booking-dog-count" role="group" aria-label="Number of Dogs">
                <strong>Number of Dogs</strong>
                <div className="booking-dog-controls">
                  <button type="button" aria-label="Remove a Dog" disabled={dogs === 1} onClick={() => changeDogCount(dogs - 1)}>−</button>
                  <span className="booking-dog-number" role="status" aria-atomic="true">
                    {dogs}<span className="sr-only"> {dogs === 1 ? "dog" : "dogs"}</span>
                  </span>
                  <button type="button" aria-label="Add a Dog" disabled={dogs === maxCapacity} onClick={() => changeDogCount(dogs + 1)}>+</button>
                </div>
              </div>
              <div className="booking-dates">
                <label>{weeklyMode ? "Starts On" : stay.service === "boarding" ? "Drop-Off Date" : "First Day"}
                  <input type="date" min={today} required value={stay.first}
                    onChange={event => startDate(event.target.value)} />
                </label>
                {!ongoing && <label>{weeklyMode ? "Repeats Through" : stay.service === "boarding" ? "Pickup Date" : "Last Day"}
                  <input type="date" min={stay.first || today} max={weeklyMode ? weeklyThrough : undefined} required value={stay.last}
                    onChange={event => { updateStay({ ...stay, last: event.target.value }); showDateMonth(event.target.value); setPickEnd(false); }} />
                </label>}
              </div>
              {weeklyMode && <fieldset className="booking-weekdays">
                <legend>Which Days Each Week?</legend>
                <div>
                  {weekdayNames.map((name, index) => <label key={name}>
                    <input type="checkbox" checked={daysSelected.includes(index)} onChange={event => {
                      setDaysSelected(event.target.checked ? [...daysSelected, index] : daysSelected.filter(day => day !== index));
                      setTimeIssue(null);
                      setSkipped([]);
                      setCheck(null);
                      setChanged(false);
                    }} />
                    <span className="sr-only">{name}</span><span aria-hidden="true">{weekdays[index]}</span>
                  </label>)}
                </div>
                <label className="booking-never-ends"><input type="checkbox" checked={neverEnds} onChange={event => {
                  setNeverEnds(event.target.checked);
                  setPickEnd(false);
                  updateStay(stay);
                }} /><span>Never Ends</span></label>
                <small>{ongoing ? "We check the first eight weeks. After approval, care repeats until cancelled." : "Up to eight weeks."}</small>
              </fieldset>}
              <BookingTimeFields times={selectedTimes} ongoing={ongoing} weekly={weeklyMode} issue={timeIssue}
                onChange={next => { setTimes(next); setTimeIssue(null); }}
                onRover={length && !selectedTimes.dropoffTime && !selectedTimes.pickupTime
                  ? () => void checkDates(selection, selectedTimes, "rover") : undefined} />
            </div>
            <div className="booking-month-panel">
              <div className="calendar-heading">
                <button type="button" onClick={() => setOffset(offset - 1)} disabled={offset === 0} aria-label="Previous Month">‹</button>
                <h4 aria-live="polite">{monthLabel.format(first)}</h4>
                <button type="button" onClick={() => setOffset(offset + 1)} disabled={visibleMonth === finalCalendarDate.slice(0, 7)} aria-label="Next Month">›</button>
              </div>
              {weeklyMode && visits.length > 0 && <div className="calendar-series-summary" role="status" aria-atomic="true">
                <span className="calendar-series-mark" aria-hidden="true">↻</span>
                <div>
                  <strong>Weekly Daycare Series</strong>
                  <span>{ongoing ? "Never Ends" : `${visits.length} ${visits.length === 1 ? "visit" : "visits"}`} · {weekdays.filter((_, index) => visitWeekdays.has(index)).join(" · ")}</span>
                </div>
              </div>}
              {hasRange && <p className="calendar-range-summary" role="status" aria-atomic="true">
                <strong>{displayRange}</strong>
              </p>}
              <div className="calendar-grid" role="group" aria-label="Day-by-Day Availability" aria-describedby="calendar-availability-help">
                {weekdays.map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
                {cells.map((date, index) => {
                  if (!date) return <span aria-hidden="true" key={`blank-${index}`} />;
                  const past = date < today;
                  const count = past || !availabilityReady ? undefined : slotsForService(monthSlots?.[date], stay.service);
                  const seriesPosition = weeklyMode ? visits.indexOf(date) + 1 : 0;
                  const seriesVisit = seriesPosition > 0 || Boolean(ongoing && visits.length && date >= selection.first && ongoing.includes(weekday(date)));
                  const contiguous = hasRange && date >= stay.first && date <= stay.last;
                  const rangePosition = contiguous ? date === stay.first ? "start" : date === stay.last ? "end" : "inside" : undefined;
                  const rangeBefore = contiguous && date > stay.first && index % 7 !== 0 && Boolean(cells[index - 1]);
                  const rangeAfter = contiguous && date < stay.last && index % 7 !== 6 && Boolean(cells[index + 1]);
                  const edge = weeklyMode ? seriesVisit : date === stay.first || date === stay.last;
                  const day = Number(date.slice(-2));
                  const slotText = !availabilityReady ? "—" : count === undefined ? "Closed" :
                    count === 0 ? "Full" : count;
                  const extra = !availabilityReady ? ", availability unavailable" :
                    count && count < dogs ? `, too few for ${dogs} dogs` : "";
                  // Keep the visible day and status separate for label matching as well as layout.
                  const seriesLabel = ongoing && seriesVisit ? ", visit in your ongoing weekly series" :
                    seriesPosition ? `, visit ${seriesPosition} of ${visits.length} in your weekly series` : "";
                  const rangeLabel = rangePosition === "start" ? ", start of your selected range" :
                    rangePosition === "end" ? ", end of your selected range" : contiguous ? ", in your selected range" : "";
                  const content = <>
                    <time dateTime={date}>{day}{seriesVisit && <span className="calendar-series-mark" aria-hidden="true">↻</span>}</time>
                    {!past && <>{" "}<small>{slotText}</small></>}</>;
                  return past ? <span className="calendar-day calendar-past" key={date}>{content}</span> :
                    <button className="calendar-day calendar-open" key={date} type="button"
                      disabled={!count} data-availability={!availabilityReady ? "unknown" :
                        count === undefined ? "closed" : count === 0 ? "full" : "open"}
                      data-series-visit={seriesVisit || undefined}
                      data-range-position={rangePosition} data-range-before={rangeBefore || undefined}
                      data-range-after={rangeAfter || undefined} aria-pressed={edge || contiguous}
                      aria-label={`${day} ${slotText}${count ? " open spots" : ""}, ${bookingDateWithYear(date)}${seriesLabel}${rangeLabel}${extra}`}
                      onClick={() => {
                        if (!ongoing && pickEnd && date >= stay.first) {
                          updateStay({ ...stay, last: date });
                          setPickEnd(false);
                        } else startDate(date);
                      }}>{content}</button>;
                })}
              </div>
              <p id="calendar-availability-help" className="calendar-key">
                <span>Numbers below dates show open spots</span>
                {weeklyMode && visits.length > 0 && <span>↻ Weekly visit</span>}
              </p>
            </div>
          </fieldset>
          {weeklyMode && visits.length > 0 && <details className="booking-visit-list" open>
            <summary>{ongoing ? "First Eight Weeks" : "Series Dates"}</summary>
            <p>{visits.map(visits.at(-1)!.slice(0, 4) === today.slice(0, 4) ? dateText : bookingDateWithYear).join(" · ")}</p>
          </details>}
          {weeklyMode && visits.length === 1 && <p className="calendar-note">Pick at least two visits, or choose One-Time.</p>}
          {skipped.length > 0 && weeklyMode && <p className="calendar-note">Skipped {skipped.map(dateText).join(", ")}.{" "}
            <button type="button" className="text-link" disabled={checking} onClick={() => { setSkipped([]); setCheck(null); setTimeIssue(null); }}>
              Include Skipped Dates
            </button>
          </p>}
          {stay.service === "boarding" && stay.first && stay.first === stay.last &&
            <p className="calendar-note">Choose a pickup date after drop-off for an overnight stay.</p>}
          <div role="status">
            {changed && <p>Availability changed. Check your dates again. Your details are still here.</p>}
            {!availabilityReady && <p>{refreshing || monthLoading ? "Checking availability…" : "Availability couldn’t load. Try again in a moment."}</p>}
            {availabilityReady && !hasOpenDates && !check && !changed && <p>No dates are open for this service this month.</p>}
          </div>
          {!availabilityReady && !monthLoading && <button className="text-link booking-alt" type="button" disabled={refreshing || checking}
            onClick={() => initialMonth || expired ? refreshInTransition(() => router.refresh()) : setMonthAttempt(attempt => attempt + 1)}>Retry Availability</button>}
          {check && <div ref={checkResult} role="group" aria-label="Date Check Result" aria-describedby="date-check-message"
            tabIndex={-1} className="booking-check-result">
            <div id="date-check-message">
              {check.status === "blocked" && <ul className="booking-conflicts">
                {check.conflicts.map(conflict => <li key={conflict.date}>
                  {dateText(conflict.date)} {conflict.reason === "insufficient" ?
                    `has ${conflict.available} ${conflict.available === 1 ? "spot" : "spots"} for ${dogs} dogs.` :
                    conflict.reason === "full" ? "is full." : "is closed for online booking."}
                </li>)}
              </ul>}
              {check.status === "invalid" && <p>Choose a valid start and end date for this service.</p>}
              {check.status === "unavailable" && <p>We couldn’t verify these dates. Try checking them again.</p>}
            </div>
          </div>}
          {check?.status === "blocked" && check.next && <button className="text-link booking-alt" type="button"
            disabled={checking} onClick={() => { if (check.next) { updateStay(check.next); void checkDates(check.next, selectedTimes, channel); } }}>
            Check {stayText(check.next, today)} Instead
          </button>}
          {weeklyMode && !ongoing && check?.status === "blocked" && visits.length - check.conflicts.length >= 2 &&
            <button className="text-link booking-alt" type="button" disabled={checking} onClick={() => {
              const conflicts = check.conflicts.map(item => item.date);
              const remaining = visits.filter(date => !conflicts.includes(date));
              setSkipped([...skipped, ...conflicts]);
              void checkDates({ service: "daycare", first: remaining[0], last: remaining.at(-1)!, visits: remaining, dogs }, selectedTimes, channel);
            }}>Skip These Dates and Check Again</button>}
          <div className="booking-check" data-ready={Boolean(length && !check && !changed) || undefined}>
            <div className="booking-check-summary" role="status" aria-atomic="true">
              {length && !weeklyMode && <p className={hasRange ? "booking-total desktop-copy" : "booking-total"}>{stayText(selection, today)}</p>}
              {length && <BookingPriceSummary count={ongoing?.length ?? length} dogs={dogs} price={prices[stay.service]} nights={stay.service === "boarding"} weekly={Boolean(ongoing)} />}
            </div>
            <button className="button" type="submit" disabled={!length || checking}>
              {checking ? "Checking Dates…" : "Check These Dates"}
            </button>
          </div>
        </form>
      </div>}
      <BookingRequestForm key={draftKey} stay={step === "details" ? checkedStay : null} restored={restored}
        times={times} channel={channel} onChannelChange={method => {
          setChannel(method);
          if (method !== "rover" && (!times.dropoffTime || !times.pickupTime)) {
            editDates();
            setTimeIssue({ field: "dropoffTime", message: "Choose drop-off and pickup times to request here." });
          }
        }}
        duration={checkedStay ? stayLength(checkedStay, today) ?? 1 : 1}
        price={prices[step === "details" && checkedStay ? checkedStay.service : stay.service]} onEditDates={editDates}
        onDepart={selected => { departingStay.current = { stay: selected, times }; }}
        checkingDogCount={checkingDogCount} dogCountStatus={dogCountStatus} onDogCountChange={verifyDogCount}
        onClearDogCountStatus={() => setDogCountStatus("")}
        onPending={pending => { requestSending.current = pending; }}
        onReceipt={received => {
          requestReceived.current = received;
          if (!received) {
            setTimes(emptyTimes);
            setChannel("website");
          }
        }} />
    </>
  );
}
