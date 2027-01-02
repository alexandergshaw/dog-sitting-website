"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DenIllustration } from "./den-illustration";
import { listenForIllustrationLinks } from "./illustration-motion";
import { advanceBookingDate, bookingDateText as dateText, bookingDateWithYear, bookingWeekday as weekday, finalCalendarDate, isCalendarDay, omahaToday, validDogCount, stayLength, ongoingPreviewDays, weeklyVisitDates, type BookingStay, type CareService } from "@/lib/availability";
import { BookingPriceSummary, estimateText } from "./booking-price-summary";
import { BookingRequestForm } from "./booking-request-form";
import { BookingDateField, BookingTimeFields } from "./booking-time-fields";
import { BookingIcon } from "./booking-icon";
import { respond } from "./interaction-motion";
import type { BookingHours } from "@/lib/booking-hours";
import { dateGuidance } from "@/lib/booking-date-check";
import { allowedTimes, bookingTimeIssue, emptyTimes,
  type BookingChannel, type DogDraft, type HandoffTimes } from "@/lib/booking-handoff";
import { draftFromSettings, type SavedDogs } from "@/lib/saved-booking-details";
import { useSavedDogs } from "./saved-booking-details";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const labels = { daycare: "Doggy Daycare", boarding: "Overnight Boarding" } as const;
const defaultChannel: BookingChannel = "text";

const visitPageSize = 120;

function DatePaw() {
  return <svg className="calendar-paw" aria-hidden="true" focusable="false" viewBox="0 0 100 100">
    <g>
      <ellipse cx="34" cy="16" rx="10.5" ry="14" transform="rotate(-10 34 16)" />
      <ellipse cx="61" cy="15" rx="10" ry="14" transform="rotate(9 61 15)" />
    </g>
    <g>
      <ellipse cx="12.5" cy="34" rx="9" ry="13" transform="rotate(-20 12.5 34)" />
      <ellipse cx="84" cy="29" rx="10" ry="13" transform="rotate(26 84 29)" />
    </g>
    <path d="M48 34 C68 32 68 44 82 52 C105 71 89 95 69 91 Q53 88 38 94 C14 101 3 76 19 59 C31 47 31 37 48 34Z" />
  </svg>;
}

export function AvailabilityCalendar({ today, rates, prices, hours }: {
  hours: BookingHours | null;
  today: string;
  rates: Record<CareService, string>;
  prices: Record<CareService, number | null>;
}) {
  const router = useRouter();
  const [year, month] = today.split("-").map(Number);
  const [offset, setOffset] = useState(0);
  const [stay, setStay] = useState<BookingStay>({ service: "boarding", first: "", last: "" });
  const [draftStay, setDraftStay] = useState<BookingStay | null>(null);
  const [times, setTimes] = useState(emptyTimes);
  const [timeIssue, setTimeIssue] = useState<ReturnType<typeof bookingTimeIssue>>(null);
  const [channel, setChannel] = useState<BookingChannel>(defaultChannel);
  const [weekly, setWeekly] = useState(false);
  const [neverEnds, setNeverEnds] = useState(false);
  const [daysSelected, setDaysSelected] = useState<number[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const firstAddedVisit = useRef<number | null>(null);
  const [visibleVisits, setVisibleVisits] = useState(visitPageSize);
  const [pickEnd, setPickEnd] = useState(false);
  const [step, setStep] = useState<"dates" | "details">("dates");
  const [changed, setChanged] = useState<"hours" | false>(false);
  const [draftKey, setDraftKey] = useState(0);
  const shortcut = useSavedDogs();
  const [reuse, setReuse] = useState<SavedDogs | null>(null);
  const [initialDogs, setInitialDogs] = useState<DogDraft[]>([]);
  const [notice, setNotice] = useState<{ saved: SavedDogs | null; message: string }>();
  const preset = JSON.stringify(shortcut.saved);
  const reusing = Boolean(reuse && JSON.stringify(reuse) === preset);
  if (notice && JSON.stringify(notice.saved) !== preset) setNotice(undefined);
  if (reuse && !reusing) {
    // A different tab forgot or replaced the preset. Drop unconfirmed
    // selections, but leave a request already being edited alone.
    setReuse(null);
    if (!draftStay) {
      setStay({ ...stay, dogs: 1 });
      setNotice({ saved: shortcut.saved, message: "Saved settings changed or expired. Check the number of dogs." });
    }
  }
  const [refreshing, refreshInTransition] = useTransition();
  const datesHeading = useRef<HTMLHeadingElement>(null);
  const dateForm = useRef<HTMLFormElement>(null);
  const calendarGuide = useRef<HTMLDivElement>(null);
  const focusAfterCorrection = useRef(false);
  const editFocus = useRef(false);
  const requestSending = useRef(false);
  const requestReceived = useRef(false);
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const visibleMonth = first.toISOString().slice(0, 7);
  const weeklyMode = weekly && stay.service === "daycare";
  const hasRange = !weeklyMode && isCalendarDay(stay.first) && isCalendarDay(stay.last) && stay.first >= today && stay.first < stay.last;
  const dogs = stay.dogs ?? 1;
  const ongoing = weeklyMode && neverEnds ? [...daysSelected].sort((a, b) => a - b) : undefined;
  const seriesStart = ongoing && isCalendarDay(stay.first)
    ? weeklyVisitDates(stay.first, advanceBookingDate(stay.first, 6), ongoing)[0] : stay.first;
  // A weekday can be switched off and back on. Keep its skipped dates in the
  // draft, but only count or restore the ones in the current selection.
  const scheduled = useMemo(() => weeklyMode && !neverEnds && stay.first >= today ?
    weeklyVisitDates(stay.first, stay.last, daysSelected) : [],
  [weeklyMode, neverEnds, stay.first, stay.last, daysSelected, today]);
  const skipSet = useMemo(() => new Set(skipped), [skipped]);
  const activeSkips = weeklyMode && !ongoing ? skipped.filter(date =>
    date >= stay.first && date <= stay.last && daysSelected.includes(weekday(date))) : [];
  const visits = ongoing && seriesStart ? weeklyVisitDates(seriesStart, advanceBookingDate(seriesStart, ongoingPreviewDays - 1), ongoing) :
    scheduled.filter(date => !skipSet.has(date));
  const visitWeekdays = new Set(visits.map(weekday));
  const selection: BookingStay = weeklyMode ? {
    service: "daycare", first: visits[0] ?? "", last: visits.at(-1) ?? "", visits, dogs, ...(ongoing && { ongoing }),
  } : stay;
  const length = stayLength(selection, today);
  const selectedTimes = allowedTimes(ongoing, times, hours);
  const shortcutStatus = notice?.message;
  const canAddDog = validDogCount(dogs + 1);
  const dogSummary = `${dogs} ${dogs === 1 ? "dog" : "dogs"} selected.`;
  const estimate = length ? estimateText(ongoing?.length ?? length, dogs, prices[stay.service], Boolean(ongoing)) : "";
  // Only direct edits own the next response. A background refresh or another
  // tab forgetting saved dogs must update the values without playing anything.
  const beforeEdit = useRef<{ dogs: number; estimate: string; marks?: Set<Element> } | null>(null);
  const pressedDay = useRef<HTMLButtonElement | null>(null);
  const ripple = useRef<Array<() => void>>([]);
  useLayoutEffect(() => () => {
    ripple.current.splice(0).forEach(stop => stop());
  }, [visibleMonth, step]);
  function markEdit(showVisits = false) {
    const marks = showVisits ? new Set(dateForm.current?.querySelectorAll(".calendar-series-mark")) : undefined;
    beforeEdit.current = { dogs, estimate, marks };
  }
  useLayoutEffect(() => {
    const before = beforeEdit.current;
    beforeEdit.current = null;
    const pressed = pressedDay.current;
    pressedDay.current = null;
    const form = dateForm.current;
    if (!before || !form) return;
    // Cells are keyed by date. Only greet visits added by this edit.
    ripple.current.splice(0).forEach(stop => stop());
    // Wait for React to put the paw in the pressed cell. Never bounce the
    // number, a restored month, or the other dates filled in by a series.
    const paw = pressed?.querySelector<SVGSVGElement>(".calendar-paw");
    if (paw && form.contains(paw) && !window.matchMedia?.("(forced-colors: active)").matches) {
      const pad = respond(paw.querySelector("path"), "tap");
      if (pad) ripple.current.push(pad);
      paw.querySelectorAll("g").forEach((pair, i) => {
        const stop = respond(pair, "toes", { delay: i * 32 });
        if (stop) ripple.current.push(stop);
      });
    }
    const previous = before.marks;
    if (weeklyMode && previous) {
      const added = Array.from(form.querySelectorAll(".calendar-open:enabled .calendar-series-mark"))
        .filter(mark => !previous.has(mark));
      added.slice(0, 5).forEach((mark, i) => {
        const stop = respond(mark, "series", { delay: i * 28 });
        if (stop) ripple.current.push(stop);
      });
    }
    if (dogs !== before.dogs) {
      const row = form.querySelector(".booking-paws");
      if (row) respond(row.lastElementChild, dogs > before.dogs ? "paw" : "tap", { group: row });
    }
    if (estimate !== before.estimate) respond(form.querySelector(".booking-price strong + strong"), "settle");
  });
  const canContinue = Boolean(length && hours);
  const guidance = dateGuidance(stay, today, weeklyMode, Boolean(ongoing), daysSelected.length, length);

  useEffect(listenForIllustrationLinks, []);

  // A tab left open overnight needs a new local day, never a slot lookup.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && today !== omahaToday()) router.refresh();
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [today, router]);

  useEffect(() => {
    function chooseService() {
      const service = window.location.hash === "#availability-daycare" ? "daycare" :
        window.location.hash === "#availability-boarding" ? "boarding" : null;
      if (!service) return;
      // Let Next update its own URL too. Reusing its internal history state
      // can restore the service hash after hydration and swallow a repeat click.
      window.history.replaceState(null, "", "#availability");
      document.getElementById("availability")?.focus({ preventScroll: true });
      if (requestSending.current) return;
      if (requestReceived.current || service !== stay.service) setSkipped([]);
      if (requestReceived.current) {
        requestReceived.current = false;
        setDraftStay(null);
        setInitialDogs([]);
        setReuse(null);
        setNotice(undefined);
        setStay({ service, first: "", last: "" });
        setWeekly(false);
        setNeverEnds(false);
        setDaysSelected([]);
        setPickEnd(false);
        setTimes(emptyTimes);
        setChannel(defaultChannel);
        setDraftKey(key => key + 1);
      }
      if (step === "details") {
        editFocus.current = true;
        setStep("dates");
      }
      setStay(previous => ({ ...previous, service }));
      setTimeIssue(null);
      setChanged(false);
    }
    // Native links also work when the visitor clicks before React is ready.
    const initialLink = window.setTimeout(chooseService, 0);
    window.addEventListener("hashchange", chooseService);
    return () => {
      window.clearTimeout(initialLink);
      window.removeEventListener("hashchange", chooseService);
    };
  }, [step, stay.service]);

  useEffect(() => {
    if (step === "dates" && editFocus.current) {
      datesHeading.current?.focus();
      editFocus.current = false;
    }
  }, [step]);

  useLayoutEffect(() => {
    const index = firstAddedVisit.current;
    if (index === null) return;
    firstAddedVisit.current = null;
    dateForm.current?.querySelectorAll<HTMLButtonElement>(".booking-visit-options button")[index]?.focus();
  }, [visibleVisits]);

  // Keep focus on guidance after an activated control disappears.
  useLayoutEffect(() => {
    if (!focusAfterCorrection.current) return;
    focusAfterCorrection.current = false;
    calendarGuide.current?.focus();
  });

  useEffect(() => {
    if (step === "dates" && timeIssue) {
      dateForm.current?.querySelector<HTMLSelectElement>(`select[name="${timeIssue.field}"]`)?.focus();
    }
  }, [timeIssue, step]);

  function updateStay(next: BookingStay, {
    showVisits = next.first !== stay.first || next.last !== stay.last, resetSeries = false,
  } = {}) {
    markEdit(showVisits && next.service === "daycare");
    setStay(next);
    if (resetSeries || next.first !== stay.first) setVisibleVisits(visitPageSize);
    setTimeIssue(null);
    setChanged(false);
    if (resetSeries || next.service !== stay.service || !next.first) {
      setSkipped([]);
    } else if (skipped.length && next.last >= next.first) {
      setSkipped(skipped.filter(date => date >= next.first && date <= next.last));
    }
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

  function continueToDetails(selected: BookingStay, schedule: HandoffTimes, method: BookingChannel) {
    const permitted = allowedTimes(selected.ongoing, schedule, hours);
    const issue = bookingTimeIssue(selected, permitted, method);
    setTimeIssue(issue);
    if (issue) return;
    if (!draftStay && reusing && reuse) {
      if (!shortcut.current(reuse) || reuse.dogs.length !== (selected.dogs ?? 1)) {
        changeDogCount(1);
        setNotice({ saved: shortcut.saved, message: "Saved settings changed or expired. Check the number of dogs." });
        return;
      }
      setInitialDogs(reuse.dogs.map(draftFromSettings));
      setDraftKey(key => key + 1);
    }
    setChannel(method);
    setTimes(permitted);
    setChanged(false);
    setDraftStay(selected);
    setStep("details");
  }

  function reuseDogs(button: HTMLButtonElement) {
    const saved = shortcut.saved && shortcut.current(shortcut.saved);
    if (!saved) {
      setNotice({ saved: null, message: "Saved settings changed or expired." });
      return;
    }
    respond(button.querySelector("svg"), "tick");
    changeDogCount(saved.dogs.length);
    setReuse(saved);
  }

  function editDates(recheck: "hours" | false = false) {
    editFocus.current = true;
    setPickEnd(false);
    setChanged(recheck);
    setStep("dates");
    if (recheck) router.refresh();
  }

  function changeDogCount(count: number) {
    markEdit();
    setReuse(null);
    setNotice(undefined);
    setStay(previous => ({ ...previous, dogs: count }));
    setChanged(false);
  }

  function editGroup(delta: 1 | -1) {
    if (!draftStay || requestSending.current) return;
    const count = (draftStay.dogs ?? 1) + delta;
    if (!validDogCount(count)) return;
    changeDogCount(count);
    setDraftStay({ ...draftStay, dogs: count });
  }

  function toggleVisit(date: string) {
    markEdit(true);
    setSkipped(current => current.includes(date) ? current.filter(item => item !== date) : [...current, date]);
    setPickEnd(false);
    setTimeIssue(null);
  }

  function chooseFrequency(next: boolean) {
    if (next === weeklyMode) return;
    setWeekly(next);
    setNeverEnds(false);
    const first = stay.first;
    updateStay({ ...stay, last: next && isCalendarDay(first) ? advanceBookingDate(first, 27) : first },
      { showVisits: next, resetSeries: true });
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
        <DenIllustration scene="welcome" />
        <div className="booking-care-heading">
          <h3 ref={datesHeading} tabIndex={-1}>Choose Care<span>, Dates and Times</span></h3>
          <small><BookingIcon name="paw" />20 lb max per dog</small>
        </div>
        <form ref={dateForm} className="booking-date-form" onSubmit={event => {
          event.preventDefault();
          if (canContinue) continueToDetails(selection, selectedTimes, channel);
        }}>
          <fieldset className="booking-date-fields">
            <legend className="sr-only">Service, Dates and Times</legend>
            {!draftStay && (shortcut.saved || shortcutStatus) && <div className="booking-return">
              {shortcut.saved && <div className="booking-saved-actions">
                <button type="button" className="button" aria-pressed={reusing} aria-describedby="rebook-status"
                  onClick={event => reusing ? changeDogCount(1) : reuseDogs(event.currentTarget)}>
                  <BookingIcon name={reusing ? "check" : "bookmark"} />Book Again
                </button>
                <button type="button" className="text-link" aria-label="Forget Saved Details" onClick={() => {
                  if (reusing) changeDogCount(1);
                  setNotice(shortcut.forget());
                }}>Forget</button>
              </div>}
              <p role="status" id="rebook-status">{shortcutStatus || (reusing
                ? "Review the saved weights and crate answers on the next step."
                : "Reuse dog count, weights and crate training. Choose new dates and times.")}</p>
            </div>}
            <div className="booking-preferences">
              <div className="booking-service-options" role="group" aria-label="Care Service">
                {(Object.keys(labels) as CareService[]).map(service => (
                  <button key={service} type="button" aria-pressed={stay.service === service}
                    onClick={event => {
                      if (service !== stay.service) {
                        const icon = event.currentTarget.querySelector("svg");
                        if (icon && getComputedStyle(icon).display !== "none") respond(icon, "tick");
                        else respond(event.currentTarget.querySelector("strong"), "settle");
                      }
                      updateStay({ ...stay, service });
                    }}>
                    <BookingIcon name={service} />
                    <strong>{labels[service]}</strong><small>{rates[service]}</small>
                    <span aria-hidden="true"><BookingIcon name="check" /></span>
                  </button>
                ))}
              </div>
              {stay.service === "daycare" ? <div className="booking-frequency" role="group" aria-label="Daycare Frequency">
                <button type="button" aria-pressed={!weeklyMode} onClick={event => {
                  if (weeklyMode) respond(event.currentTarget.querySelector("svg"), "tick");
                  chooseFrequency(false);
                }}><BookingIcon name="once" />One-Time</button>
                <button type="button" aria-pressed={weeklyMode} aria-label="Repeat Weekly" onClick={event => {
                  if (!weeklyMode) respond(event.currentTarget.querySelector("svg"), "tick");
                  chooseFrequency(true);
                }}>
                  <BookingIcon name="repeat" /><span><span className="booking-repeat-prefix">Repeat </span>Weekly</span>
                </button>
              </div> : <div className="booking-nights"><BookingIcon name={length ? "time" : "date"} />
                {length ? `${length} ${length === 1 ? "night" : "nights"}` : "Choose dates"}
              </div>}
              <div className="booking-dog-count" role="group" aria-label="Number of Dogs">
                <div className="booking-dog-controls">
                  <button type="button" aria-label="Remove a Dog" aria-describedby="dog-count-help" aria-disabled={dogs === 1}
                    onClick={() => { if (dogs > 1) changeDogCount(dogs - 1); }}>−</button>
                  <span className="booking-dog-number" aria-hidden="true">
                    <span className="booking-paws" aria-hidden="true">
                      {Array.from({ length: dogs }, (_, i) => <BookingIcon key={i} name="paw" />)}
                    </span>
                    <span>{dogs} {dogs === 1 ? "Dog" : "Dogs"}</span>
                  </span>
                  <button type="button" aria-label="Add a Dog" aria-describedby="dog-count-help" aria-disabled={!canAddDog}
                    onClick={() => { if (canAddDog) changeDogCount(dogs + 1); }}>+</button>
                </div>
                <span id="dog-count-help" hidden>{dogSummary}</span>
                <span className="sr-only" aria-live="polite" aria-atomic="true">
                  <span key={dogs}>{dogSummary}</span>
                </span>
              </div>
            </div>
            <div className="booking-month-panel">
              {weeklyMode && <div className="booking-weekdays" role="group" aria-labelledby="repeat-on">
                <div className="booking-weekly-header">
                  <strong id="repeat-on">Repeat On</strong>
                  <label className="booking-never-ends"><input type="checkbox" checked={neverEnds} onChange={event => {
                    setNeverEnds(event.target.checked);
                    setPickEnd(false);
                    updateStay(stay, { showVisits: event.target.checked, resetSeries: true });
                  }} /><span>Never Ends</span></label>
                </div>
                <div className="booking-weekday-options">
                  {weekdayNames.map((name, index) => <label key={name}>
                    <input type="checkbox" checked={daysSelected.includes(index)} onChange={event => {
                      markEdit(event.target.checked);
                      respond(event.currentTarget.parentElement?.lastElementChild, "tap");
                      setDaysSelected(event.target.checked ? [...daysSelected, index] : daysSelected.filter(day => day !== index));
                      setTimeIssue(null);
                      setChanged(false);
                    }} />
                    <span className="sr-only">{name}</span><span aria-hidden="true">{weekdays[index]}</span>
                  </label>)}
                </div>
              </div>}
              <div className="calendar-heading">
                <button type="button" onClick={event => {
                  respond(event.currentTarget.nextElementSibling, "previous");
                  setOffset(offset - 1);
                }} disabled={offset === 0} aria-label="Previous Month"><BookingIcon name="previous" /></button>
                <h4 aria-live="polite">{monthLabel.format(first)}</h4>
                <button type="button" onClick={event => {
                  respond(event.currentTarget.previousElementSibling, "next");
                  setOffset(offset + 1);
                }} disabled={visibleMonth === finalCalendarDate.slice(0, 7)} aria-label="Next Month"><BookingIcon name="next" /></button>
              </div>
              <div className="calendar-grid" role="group" aria-label="Choose Your Dates" aria-describedby="calendar-status">
                {weekdays.map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
                {cells.map((date, index) => {
                  if (!date) return <span aria-hidden="true" key={`blank-${index}`} />;
                  const past = date < today;
                  const seriesPosition = weeklyMode ? visits.indexOf(date) + 1 : 0;
                  const seriesVisit = seriesPosition > 0 || Boolean(ongoing && visits.length && date >= selection.first && ongoing.includes(weekday(date)));
                  const contiguous = hasRange && date >= stay.first && date <= stay.last;
                  const rangePosition = contiguous ? date === stay.first ? "start" : date === stay.last ? "end" : "inside" : undefined;
                  const rangeBefore = contiguous && date > stay.first && index % 7 !== 0 && Boolean(cells[index - 1]);
                  const rangeAfter = contiguous && date < stay.last && index % 7 !== 6 && Boolean(cells[index + 1]);
                  const edge = weeklyMode ? seriesVisit : date === stay.first || date === stay.last;
                  const day = Number(date.slice(-2));
                  const canToggle = !pickEnd && scheduled.includes(date);
                  const omitted = activeSkips.includes(date);
                  const seriesLabel = ongoing && seriesVisit ? ", visit in your ongoing weekly series" :
                    seriesPosition ? `, visit ${seriesPosition} of ${visits.length} in your weekly series` : "";
                  const rangeLabel = rangePosition === "start" ? ", start of your selected range" :
                    rangePosition === "end" ? ", end of your selected range" : contiguous ? ", in your selected range" : "";
                  const paw = edge && !past && !omitted;
                  const content = <time dateTime={date} className={paw ? "calendar-print" : undefined}>
                    {paw ? <><DatePaw /><span className="calendar-digit">{day}</span></> : day}
                    {seriesVisit && <span className="calendar-series-mark" aria-hidden="true">↻</span>}
                  </time>;
                  return past ? <span className="calendar-day calendar-past" key={date}>{content}</span> :
                    <button className="calendar-day calendar-open" key={date} type="button"
                      aria-current={date === today ? "date" : undefined}
                      data-skipped={omitted || undefined}
                      data-series-visit={seriesVisit || undefined}
                      data-range-position={rangePosition} data-range-before={rangeBefore || undefined}
                      data-range-after={rangeAfter || undefined} aria-pressed={edge || contiguous}
                      aria-label={`${date.slice(0, 4)}, ${dateText(date)}${seriesLabel}${rangeLabel}${omitted ? ", skipped" : ""}`}
                      onClick={event => {
                        pressedDay.current = paw ? null : event.currentTarget;
                        if (canToggle) {
                          toggleVisit(date);
                          return;
                        }
                        if (!ongoing && pickEnd && date >= stay.first && !(stay.service === "boarding" && date === stay.first)) {
                          updateStay({ ...stay, last: date });
                          setPickEnd(false);
                        } else startDate(date);
                      }}>{content}</button>;
                })}
              </div>
              {weeklyMode && visits.length > 0 && <p className="calendar-key">↻ Weekly visit</p>}
              <div className="booking-calendar-guide" id="calendar-guidance" ref={calendarGuide}
                role="group" aria-label="Calendar Guidance" tabIndex={-1}
                aria-describedby="calendar-status">
                <div id="calendar-status" role="status" aria-atomic="true">
                  {changed === "hours" && <p>Booking hours changed. Choose an available time. Your other details are still here.</p>}
                  {!changed && <p>{guidance}</p>}
                </div>
                {activeSkips.length > 0 && <button type="button" className="text-link"
                  onClick={() => {
                    focusAfterCorrection.current = true;
                    markEdit(true);
                    setSkipped(skipped.filter(date => !activeSkips.includes(date)));
                    setTimeIssue(null);
                  }}>Restore {activeSkips.length} Skipped {activeSkips.length === 1 ? "Visit" : "Visits"}</button>}
                {(stay.first || stay.last) && <button className="text-link" type="button" onClick={() => {
                  focusAfterCorrection.current = true;
                  updateStay({ ...stay, first: "", last: "" }); setPickEnd(false);
                }}>Clear Dates</button>}
              </div>
            </div>
            <div className="booking-schedule">
              <BookingTimeFields times={selectedTimes} hours={hours} ongoing={ongoing} weekly={weeklyMode} issue={timeIssue}
                firstDate={<BookingDateField today={today} min={today} value={stay.first} onChange={startDate}
                  label={weeklyMode ? "Starts On" : stay.service === "boarding" ? "Drop-Off Date" : "First Day"} />}
                lastDate={!ongoing && <BookingDateField pickup={!weeklyMode} today={today} min={stay.first || today}
                  value={stay.last}
                  label={weeklyMode ? "Repeats Through" : stay.service === "boarding" ? "Pickup Date" : "Last Day"}
                  onChange={last => { updateStay({ ...stay, last }); showDateMonth(last); setPickEnd(false); }} />}
                onChange={next => { setTimes(next); setTimeIssue(null); if (changed === "hours") setChanged(false); }}
                onRover={canContinue && !selectedTimes.dropoffTime && !selectedTimes.pickupTime
                  ? () => continueToDetails(selection, selectedTimes, "rover") : undefined} />
              {!hours && <p role="alert">Booking hours couldn’t load.{" "}
                <button type="button" className="text-link" disabled={refreshing}
                  onClick={() => refreshInTransition(() => router.refresh())}>Retry</button>
              </p>}
              {ongoing && <small className="booking-repeat-note">After approval, care repeats until cancelled.</small>}
              {weeklyMode && (scheduled.length > 0 || visits.length > 0) && <details className="booking-visit-list">
                <summary>{ongoing ? "First Eight Weeks" : "Series Dates"} · {visits.length} {visits.length === 1 ? "visit" : "visits"}
                  {" · "}{weekdays.filter((_, index) => visitWeekdays.has(index)).join(", ")}</summary>
                {ongoing ? <p>{visits.map(visits.at(-1)!.slice(0, 4) === today.slice(0, 4) ? dateText : bookingDateWithYear).join(" · ")}</p> :
                  <ul className="booking-visit-options">
                    {scheduled.slice(0, visibleVisits).map(date => {
                      const skipped = skipSet.has(date);
                      const action = skipped ? "Restore" : "Skip";
                      return <li key={date}>
                        <time dateTime={date}>{bookingDateWithYear(date)}{skipped && " · Skipped"}</time>
                        <button type="button" className="text-link" aria-label={action + " " + date}
                          onClick={() => toggleVisit(date)}>{action}</button>
                      </li>;
                    })}
                    {scheduled.length > visibleVisits && <li><button type="button" className="text-link"
                      onClick={() => {
                        firstAddedVisit.current = visibleVisits;
                        setVisibleVisits(count => count + visitPageSize);
                      }}>Show More Visits</button></li>}
                  </ul>}
              </details>}
              <div className="booking-check">
                <div className="booking-check-summary">
                  {length ? <BookingPriceSummary count={ongoing?.length ?? length} dogs={dogs} price={prices[stay.service]} nights={stay.service === "boarding"} weekly={Boolean(ongoing)} />
                    : <span className="booking-date-prompt">Estimated Total —</span>}
                </div>
                <span className="sr-only" id="booking-estimate" aria-live="polite" aria-atomic="true">{estimate}</span>
                <button className="button" type="submit" aria-describedby="booking-estimate" disabled={!canContinue}>
                  Continue<BookingIcon name="arrow" />
                </button>
              </div>
            </div>
          </fieldset>
        </form>
      </div>}
      <BookingRequestForm key={draftKey} stay={step === "details" ? draftStay : null} initialDogs={initialDogs} shortcut={shortcut}
        times={times} hours={hours} channel={channel} onChannelChange={method => {
          setChannel(method);
          if (method !== "rover" && (!times.dropoffTime || !times.pickupTime)) {
            editDates();
            setTimeIssue({ field: "dropoffTime", message: "Choose drop-off and pickup times to request here." });
          }
        }}
        duration={draftStay ? stayLength(draftStay, today) ?? 1 : 1}
        price={prices[step === "details" && draftStay ? draftStay.service : stay.service]} onEditDates={editDates}
        onDogCountChange={editGroup}
        onPending={pending => { requestSending.current = pending; }}
        onReceipt={received => {
          requestReceived.current = received;
          if (!received) {
            setStay({ service: stay.service, first: "", last: "" });
            setDraftStay(null);
            setInitialDogs([]);
            setReuse(null);
            setNotice(undefined);
            setWeekly(false);
            setNeverEnds(false);
            setDaysSelected([]);
            setSkipped([]);
            setTimes(emptyTimes);
            setChannel(defaultChannel);
          }
        }} />
    </>
  );
}
