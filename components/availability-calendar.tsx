"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkBookingStay, loadBookingMonth, type StayCheck } from "@/app/request-actions";
import { advanceBookingDate, bookingDateText as dateText, bookingDateWithYear, bookingWeekday as weekday, datesInRange, finalCalendarDate, initialAvailabilityRange, isCalendarDay, slotsForService, stayLength, weeklyDaycareLimit, weeklyVisitDates, type BookingStay, type CareService, type DailySlots } from "@/lib/availability";
import { BookingPriceSummary, estimateText } from "./booking-price-summary";
import { BookingRequestForm } from "./booking-request-form";
import { BookingDateField, BookingTimeFields } from "./booking-time-fields";
import { BookingIcon } from "./booking-icon";
import { respond } from "./interaction-motion";
import type { BookingHours } from "@/lib/booking-hours";
import { calendarCheck, dateGuidance, limitingConflict } from "@/lib/booking-date-check";
import { allowedTimes, bookingTimeIssue, emptyTimes,
  type BookingChannel, type DogDraft, type HandoffTimes } from "@/lib/booking-handoff";
import { draftFromSettings, type SavedDogs } from "@/lib/saved-booking-details";
import { useSavedDogs } from "./saved-booking-details";

const monthLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const labels = { daycare: "Doggy Daycare", boarding: "Overnight Boarding" } as const;
const defaultChannel: BookingChannel = "text";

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

export function AvailabilityCalendar({ today, slots, limits, publishedAt, canRequest, rates, prices, hours }: {
  hours: BookingHours | null;
  today: string;
  slots: Record<string, DailySlots>;
  limits: DailySlots | null;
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
  const [verified, setVerified] = useState<{ stay: BookingStay; dogLimit: number } | null>(null);
  const checkedStay = verified?.stay ?? null;
  const [times, setTimes] = useState(emptyTimes);
  const [timeIssue, setTimeIssue] = useState<ReturnType<typeof bookingTimeIssue>>(null);
  const [channel, setChannel] = useState<BookingChannel>(defaultChannel);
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
  const [changed, setChanged] = useState<"availability" | "hours" | false>(false);
  const [draftKey, setDraftKey] = useState(0);
  const shortcut = useSavedDogs();
  const [reuse, setReuse] = useState<SavedDogs | null>(null);
  const [initialDogs, setInitialDogs] = useState<DogDraft[]>([]);
  const [notice, setNotice] = useState<{ saved: SavedDogs | null; message: string } | { saved: SavedDogs; capacity: true }>();
  const preset = JSON.stringify(shortcut.saved);
  const reusing = Boolean(reuse && JSON.stringify(reuse) === preset);
  const activeReuse = useRef<SavedDogs | null>(null);
  useLayoutEffect(() => { activeReuse.current = reuse; }, [reuse]);
  if (notice && JSON.stringify(notice.saved) !== preset) setNotice(undefined);
  if (reuse && !reusing) {
    // A different tab forgot or replaced the preset. Drop unconfirmed
    // selections, but leave a request already being edited alone.
    setReuse(null);
    if (!verified) {
      setStay({ ...stay, dogs: 1 });
      setCheck(null);
      setNotice({ saved: shortcut.saved, message: "Saved settings changed or expired. Check the number of dogs." });
    }
  }
  const [expiredSnapshot, setExpiredSnapshot] = useState<number>();
  const [refreshing, refreshInTransition] = useTransition();
  const datesHeading = useRef<HTMLHeadingElement>(null);
  const dateForm = useRef<HTMLFormElement>(null);
  const checkResult = useRef<HTMLDivElement>(null);
  const calendarGuide = useRef<HTMLDivElement>(null);
  const focusAfterCorrection = useRef(false);
  const editFocus = useRef(false);
  const requestSending = useRef(false);
  const requestReceived = useRef(false);
  const checkInFlight = useRef(false);
  const expired = expiredSnapshot === publishedAt;
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const visibleMonth = first.toISOString().slice(0, 7);
  const initialMonth = visibleMonth <= initialAvailabilityRange(today).last.slice(0, 7);
  const monthKey = [visibleMonth, publishedAt, monthAttempt].join("/");
  const currentMonth = loadedMonth?.key === monthKey ? loadedMonth : undefined;
  const [lastCheck, setLastCheck] = useState<{ publishedAt: number; openings: Record<string, DailySlots> }>();
  const checkedSlots = lastCheck?.publishedAt === publishedAt ? lastCheck.openings : undefined;
  const monthSlots = { ...(initialMonth ? slots : currentMonth?.slots), ...checkedSlots };
  const availabilityReady = Boolean((initialMonth ? canRequest : currentMonth?.canRequest) && !expired);
  const monthLoading = !initialMonth && !currentMonth;
  const hasOpenDates = availabilityReady && Object.entries(monthSlots ?? {}).some(([date, day]) =>
    date.startsWith(visibleMonth) && (slotsForService(day, stay.service) ?? 0) >= (stay.dogs ?? 1));
  const weeklyMode = weekly && stay.service === "daycare";
  const hasRange = !weeklyMode && isCalendarDay(stay.first) && isCalendarDay(stay.last) && stay.first >= today && stay.first < stay.last;
  const dogs = stay.dogs ?? 1;
  const weeklyThrough = isCalendarDay(stay.first) ? advanceBookingDate(stay.first, weeklyDaycareLimit - 1) : undefined;
  const ongoing = weeklyMode && neverEnds ? [...daysSelected].sort((a, b) => a - b) : undefined;
  const seriesStart = ongoing && weeklyThrough ? weeklyVisitDates(stay.first, weeklyThrough, ongoing)[0] : stay.first;
  // A weekday can be switched off and back on. Keep its skipped dates in the
  // draft, but only count or restore the ones in the current selection.
  const scheduled = weeklyMode && !ongoing && weeklyThrough && stay.last <= weeklyThrough ?
    datesInRange(stay.first, stay.last, today).filter(date => daysSelected.includes(weekday(date))) : [];
  const activeSkips = skipped.filter(date => scheduled.includes(date));
  const visits = ongoing && seriesStart ? weeklyVisitDates(seriesStart, advanceBookingDate(seriesStart, weeklyDaycareLimit - 1), ongoing) :
    scheduled.filter(date => !skipped.includes(date));
  const visitWeekdays = new Set(visits.map(weekday));
  const selection: BookingStay = weeklyMode ? {
    service: "daycare", first: visits[0] ?? "", last: visits.at(-1) ?? "", visits, dogs, ...(ongoing && { ongoing }),
  } : stay;
  const length = stayLength(selection, today);
  const selectedTimes = allowedTimes(ongoing, times, hours);
  // A boarding start needs capacity on both the arrival day and the earliest possible pickup day.
  const firstNight = stay.service === "boarding" && !stay.last && isCalendarDay(stay.first) && stay.first >= today
    ? { ...stay, last: advanceBookingDate(stay.first, 1) } : null;
  const preview = (length || firstNight) && !expired ? calendarCheck(firstNight ?? selection, today, canRequest ? slots : undefined,
    currentMonth?.canRequest ? { month: visibleMonth, slots: currentMonth.slots } : undefined, checkedSlots) : null;
  // Only fetch if a stay extends outside loaded coverage. Time edits don't change this key.
  const lookup = step === "dates" && (length || firstNight) && !preview && !check && !expired && !monthLoading
    ? JSON.stringify(firstNight ?? selection) : "";
  const [remote, setRemote] = useState<{ key: string; publishedAt: number; result: StayCheck }>();
  const result = check ?? preview ?? (remote?.key === lookup && remote.publishedAt === publishedAt ? remote.result : null);
  const conflict = result?.status === "blocked" ? result : null;
  const serviceLimit = slotsForService(limits ?? undefined, stay.service) ??
    Math.max(0, ...Object.values(monthSlots ?? {}).map(day => slotsForService(day, stay.service) ?? 0));
  // A date override can raise or lower the usual limit. Don't add dogs while
  // the full stay is unresolved, or remove a guest's dogs after an edit.
  const dogLimit = length || firstNight ? (result?.status === "available" ? result.dogLimit : 0) :
    availabilityReady ? serviceLimit : 0;
  const shortcutStatus = notice && ("message" in notice ? notice.message : notice.saved.dogs.length > dogLimit
    ? "Your saved group exceeds the current limit. Choose individual dogs on the next step or try other dates." : "");
  const canAddDog = dogs < dogLimit;
  const dogSummary = `${dogs} ${dogs === 1 ? "dog" : "dogs"} selected.`;
  const dogHelp = dogLimit ? `${dogSummary} Maximum ${dogLimit} for ${length || firstNight ? "these dates" : labels[stay.service]}.` :
    `${dogSummary} ${conflict ? "Change the dates or reduce the number of dogs." : "No additional spots verified."}`;
  const estimate = length ? estimateText(ongoing?.length ?? length, dogs, prices[stay.service], Boolean(ongoing)) : "";
  // Only direct edits own the next response. A background refresh or another
  // tab forgetting saved dogs must update the values without playing anything.
  const beforeEdit = useRef<{ dogs: number; estimate: string; marks?: Set<Element> } | null>(null);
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
    const form = dateForm.current;
    if (!before || !form) return;
    // Cells are keyed by date. Only greet visits added by this edit.
    ripple.current.splice(0).forEach(stop => stop());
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
  const alternative = conflict?.next;
  const canSkip = weeklyMode && !ongoing && conflict && visits.length - conflict.conflicts.length >= 2;
  const canContinue = Boolean(length && hours && !conflict && result?.status !== "invalid");
  const guidance = dateGuidance(stay, today, weeklyMode, Boolean(ongoing), daysSelected.length, length);

  useEffect(() => {
    if (!lookup) return;
    let active = true;
    const timer = setTimeout(async () => {
      const result = await verifyStay(JSON.parse(lookup));
      if (active) setRemote({ key: lookup, publishedAt, result });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [lookup, publishedAt]);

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
      if (requestReceived.current || service !== stay.service) setSkipped([]);
      if (requestReceived.current) {
        requestReceived.current = false;
        setVerified(null);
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
      setCheck(null);
      setDogCountStatus("");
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

  useEffect(() => {
    if (check) checkResult.current?.focus();
  }, [check]);

  // The action that was just activated can disappear. Focus the updated guidance
  // once, before paint, without stealing focus on background availability updates.
  useLayoutEffect(() => {
    if (!focusAfterCorrection.current) return;
    focusAfterCorrection.current = false;
    calendarGuide.current?.focus();
  });

  useEffect(() => {
    if (step === "dates" && timeIssue && !checking) {
      dateForm.current?.querySelector<HTMLSelectElement>(`select[name="${timeIssue.field}"]`)?.focus();
    }
  }, [timeIssue, step, checking]);

  function updateStay(next: BookingStay, {
    showVisits = next.first !== stay.first || next.last !== stay.last, resetSeries = false,
  } = {}) {
    markEdit(showVisits && next.service === "daycare");
    setStay(next);
    setTimeIssue(null);
    setCheck(null);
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

  async function checkDates(selected: BookingStay, schedule: HandoffTimes, method: BookingChannel) {
    if (checkInFlight.current) return;
    const permitted = allowedTimes(selected.ongoing, schedule, hours);
    const issue = bookingTimeIssue(selected, permitted, method);
    setTimeIssue(issue);
    if (issue) return;
    checkInFlight.current = true;
    setChannel(method);
    setChecking(true);
    setCheck(null);
    setChanged(false);
    try {
      const result = await verifyStay(selected);
      if ("openings" in result) setLastCheck({ publishedAt, openings: result.openings });
      // Openings belong to the dates, but both success and conflict results
      // belong to the group that was checked. It may have changed mid-flight.
      const group = !verified && reusing ? reuse : null;
      if (group && (activeReuse.current !== group || !shortcut.current(group) ||
        group.dogs.length !== (selected.dogs ?? 1))) return;
      if (result.status === "available") {
        if (group) {
          setInitialDogs(group.dogs.map(draftFromSettings));
          setDraftKey(key => key + 1);
        }
        setTimes(permitted);
        setVerified({ stay: selected, dogLimit: result.dogLimit });
        setStep("details");
      } else setCheck(result);
    } finally {
      checkInFlight.current = false;
      setChecking(false);
    }
  }

  function reuseDogs(button: HTMLButtonElement) {
    const saved = shortcut.saved && shortcut.current(shortcut.saved);
    if (!saved) {
      setNotice({ saved: null, message: "Saved settings changed or expired." });
      return;
    }
    if (saved.dogs.length > dogLimit) {
      setNotice({ saved, capacity: true });
      return;
    }
    respond(button.querySelector("svg"), "tick");
    changeDogCount(saved.dogs.length);
    setReuse(saved);
  }

  function editDates(recheck: "availability" | "hours" | false = false) {
    editFocus.current = true;
    setPickEnd(false);
    setCheck(null);
    setDogCountStatus("");
    setChanged(recheck);
    setStep("dates");
    if (recheck) router.refresh();
  }

  function changeDogCount(count: number) {
    markEdit();
    setReuse(null);
    setNotice(undefined);
    setStay(previous => ({ ...previous, dogs: count }));
    setCheck(null);
    setChanged(false);
  }

  async function verifyDogCount(delta: 1 | -1, applyDraft: () => void) {
    if (!verified || !checkedStay || checkInFlight.current || requestSending.current) return;
    const count = (checkedStay.dogs ?? 1) + delta;
    if (count < 1 || (delta > 0 && count > verified.dogLimit)) return;
    const next = { ...checkedStay, dogs: count };
    checkInFlight.current = true;
    setCheckingDogCount(true);
    setDogCountStatus(`Checking availability for ${count} ${count === 1 ? "dog" : "dogs"}…`);
    try {
      const result = await verifyStay(next);
      if ("openings" in result) setLastCheck({ publishedAt, openings: result.openings });
      if (result.status === "available") {
        applyDraft();
        changeDogCount(count);
        setVerified({ stay: next, dogLimit: result.dogLimit });
        setDogCountStatus(`Dates available for ${count} ${count === 1 ? "dog" : "dogs"}.`);
        return;
      }
      if (result.status === "blocked") {
        const { conflict, limit } = limitingConflict(result.conflicts);
        // Keep removals possible if capacity fell by more than one spot.
        if (delta < 0) {
          applyDraft();
          changeDogCount(count);
        }
        setVerified({ stay: delta < 0 ? next : checkedStay, dogLimit: limit });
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
        <div className="booking-care-heading">
          <h3 ref={datesHeading} tabIndex={-1}>Choose Care<span>, Dates and Times</span></h3>
          <small><BookingIcon name="paw" />20 lb max per dog</small>
        </div>
        <form ref={dateForm} className="booking-date-form" onSubmit={event => {
          event.preventDefault();
          if (canContinue) void checkDates(selection, selectedTimes, channel);
        }}>
          <fieldset disabled={checking} className="booking-date-fields">
            <legend className="sr-only">Service, Dates and Times</legend>
            {!verified && (shortcut.saved || shortcutStatus) && <div className="booking-return">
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
                <span id="dog-count-help" hidden>{dogHelp}</span>
                <span className="sr-only" aria-live="polite" aria-atomic="true">
                  <span key={dogs}>{dogSummary}{dogs === dogLimit ? " Maximum reached." : ""}</span>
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
                      setCheck(null);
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
              <div className="calendar-grid" role="group" aria-label="Day-by-Day Availability"
                aria-describedby={conflict || check ? "date-check-message" : "calendar-status"}>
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
                  const extra = count && count < dogs ? `, too few for ${dogs} dogs` : "";
                  const availabilityText = count ? `${count} open ${count === 1 ? "spot" : "spots"}` :
                    availabilityReady ? slotText : "availability unavailable";
                  const seriesLabel = ongoing && seriesVisit ? ", visit in your ongoing weekly series" :
                    seriesPosition ? `, visit ${seriesPosition} of ${visits.length} in your weekly series` : "";
                  const rangeLabel = rangePosition === "start" ? ", start of your selected range" :
                    rangePosition === "end" ? ", end of your selected range" : contiguous ? ", in your selected range" : "";
                  const content = <>
                    <time dateTime={date}>{day}{seriesVisit && <span className="calendar-series-mark" aria-hidden="true">↻</span>}</time>
                    {!past && <>{" "}<small>{slotText}</small></>}</>;
                  return past ? <span className="calendar-day calendar-past" key={date}>{content}</span> :
                    <button className="calendar-day calendar-open" key={date} type="button"
                      disabled={!count || count < dogs} data-availability={!availabilityReady ? "unknown" :
                        count === undefined ? "closed" : count === 0 ? "full" : "open"}
                      data-conflict={conflict?.conflicts.some(item => item.date === date) || undefined}
                      data-series-visit={seriesVisit || undefined}
                      data-range-position={rangePosition} data-range-before={rangeBefore || undefined}
                      data-range-after={rangeAfter || undefined} aria-pressed={edge || contiguous}
                      aria-label={`${date.slice(0, 4)}, ${dateText(date)}: ${availabilityText}${seriesLabel}${rangeLabel}${extra}`}
                      onClick={event => {
                        if (!weeklyMode) respond(event.currentTarget.querySelector("time"), "tap");
                        if (!ongoing && pickEnd && date >= stay.first && !(stay.service === "boarding" && date === stay.first)) {
                          updateStay({ ...stay, last: date });
                          setPickEnd(false);
                        } else startDate(date);
                      }}>{content}</button>;
                })}
              </div>
              <p id="calendar-availability-help" className="calendar-key">
                <span><BookingIcon name="info" />Open spots shown below each date</span>
                {weeklyMode && visits.length > 0 && <span>↻ Weekly visit</span>}
              </p>
              <div className="booking-calendar-guide" id="calendar-guidance" ref={calendarGuide}
                role="group" aria-label="Calendar Guidance" tabIndex={-1}
                aria-describedby={conflict || check ? "date-check-message" : "calendar-status"}>
                <div id="calendar-status" role="status" aria-atomic="true">
                  {changed === "availability" && <p>Availability changed. Check your dates again. Your details are still here.</p>}
                  {changed === "hours" && <p>Booking hours changed. Choose an available time. Your other details are still here.</p>}
                  {!availabilityReady && <p>{refreshing || monthLoading ? "Checking availability…" : "Availability couldn’t load. Please retry."}</p>}
                  {availabilityReady && !hasOpenDates && !conflict && <p>No dates fit {dogs === 1 ? "one dog" : dogs + " dogs"} this month. {dogs > 1 ? "Reduce the dog count or try another month." : "Try another month."}</p>}
                  {availabilityReady && hasOpenDates && !changed && !conflict && !check && <p>
                    {length && !result ? "Checking your dates…" : result?.status === "unavailable" ?
                      "We couldn’t check the full stay. Continue to retry." : result?.status === "invalid" ?
                        "Choose a valid start and end date." : guidance}
                  </p>}
                  {(conflict || check) && <div ref={checkResult} role="group" aria-label="Date Check Result"
                    aria-describedby="date-check-message" tabIndex={-1} className="booking-check-result">
                    <div id="date-check-message">
                      {conflict && <>
                        <ul className="booking-conflicts">
                          {conflict.conflicts.map(item => <li key={item.date}>
                            {dateText(item.date)} {item.reason === "insufficient" ?
                              `has ${item.available} ${item.available === 1 ? "spot" : "spots"} for ${dogs} dogs.` :
                              item.reason === "full" ? "is full." : "is closed for online booking."}
                          </li>)}
                        </ul>
                        {firstNight ? <p>Choose a different drop-off day for overnight care.</p> :
                          !alternative && !canSkip && <p>{weeklyMode ? "Change your repeat days or dates." : "Choose a different date range."}</p>}
                      </>}
                      {check?.status === "invalid" && <p>Choose a valid start and end date for this service.</p>}
                      {check?.status === "unavailable" && <p>We couldn’t verify these dates. Continue to retry.</p>}
                    </div>
                  </div>}
                </div>
                {alternative && <button className="text-link" type="button" onClick={() => {
                  focusAfterCorrection.current = true;
                  updateStay(alternative); setPickEnd(false); showDateMonth(alternative.first);
                }}>Use {stayText(alternative, today)}</button>}
                {canSkip &&
                  <button className="text-link" type="button" onClick={() => {
                    focusAfterCorrection.current = true;
                    markEdit();
                    setSkipped([...skipped, ...conflict.conflicts.map(item => item.date)]);
                    setCheck(null); setPickEnd(false); setTimeIssue(null);
                  }}>Skip {conflict.conflicts.length === 1 ? "This Visit" : "These Visits"}</button>}
                {activeSkips.length > 0 && <button type="button" className="text-link"
                  onClick={() => {
                    focusAfterCorrection.current = true;
                    markEdit(true);
                    setSkipped(skipped.filter(date => !activeSkips.includes(date)));
                    setCheck(null); setTimeIssue(null);
                  }}>Restore {activeSkips.length} Skipped {activeSkips.length === 1 ? "Visit" : "Visits"}</button>}
                {!availabilityReady && !monthLoading && <button className="text-link" type="button" disabled={refreshing}
                  onClick={() => {
                    focusAfterCorrection.current = true;
                    if (initialMonth || expired) refreshInTransition(() => router.refresh());
                    else setMonthAttempt(attempt => attempt + 1);
                  }}>Retry Availability</button>}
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
                lastDate={!ongoing && <BookingDateField today={today} min={stay.first || today}
                  max={weeklyMode ? weeklyThrough : undefined} value={stay.last}
                  label={weeklyMode ? "Repeats Through" : stay.service === "boarding" ? "Pickup Date" : "Last Day"}
                  onChange={last => { updateStay({ ...stay, last }); showDateMonth(last); setPickEnd(false); }} />}
                onChange={next => { setTimes(next); setTimeIssue(null); if (changed === "hours") setChanged(false); }}
                onRover={canContinue && !selectedTimes.dropoffTime && !selectedTimes.pickupTime
                  ? () => void checkDates(selection, selectedTimes, "rover") : undefined} />
              {!hours && <p role="alert">Booking hours couldn’t load.{" "}
                <button type="button" className="text-link" disabled={refreshing}
                  onClick={() => refreshInTransition(() => router.refresh())}>Retry</button>
              </p>}
              {weeklyMode && <small className="booking-repeat-note">{ongoing
                ? "We check the first eight weeks. After approval, care repeats until cancelled." : "Up to eight weeks."}</small>}
              {weeklyMode && visits.length > 0 && <details className="booking-visit-list">
                <summary>{ongoing ? "First Eight Weeks" : "Series Dates"} · {visits.length} {visits.length === 1 ? "visit" : "visits"}
                  {" · "}{weekdays.filter((_, index) => visitWeekdays.has(index)).join(", ")}</summary>
                <p>{visits.map(visits.at(-1)!.slice(0, 4) === today.slice(0, 4) ? dateText : bookingDateWithYear).join(" · ")}</p>
              </details>}
              <div className="booking-check">
                <div className="booking-check-summary">
                  {length ? <BookingPriceSummary count={ongoing?.length ?? length} dogs={dogs} price={prices[stay.service]} nights={stay.service === "boarding"} weekly={Boolean(ongoing)} />
                    : <span className="booking-date-prompt">Estimated Total —</span>}
                </div>
                <span className="sr-only" id="booking-estimate" aria-live="polite" aria-atomic="true">{estimate}</span>
                <button className="button" type="submit" aria-describedby="booking-estimate" disabled={!canContinue || checking}>
                  {checking ? "Checking Dates…" : "Continue"}
                  {!checking && <BookingIcon name="arrow" />}
                </button>
              </div>
            </div>
          </fieldset>
        </form>
      </div>}
      <BookingRequestForm key={draftKey} stay={step === "details" ? checkedStay : null} initialDogs={initialDogs} shortcut={shortcut}
        times={times} hours={hours} channel={channel} onChannelChange={method => {
          setChannel(method);
          if (method !== "rover" && (!times.dropoffTime || !times.pickupTime)) {
            editDates();
            setTimeIssue({ field: "dropoffTime", message: "Choose drop-off and pickup times to request here." });
          }
        }}
        duration={checkedStay ? stayLength(checkedStay, today) ?? 1 : 1}
        price={prices[step === "details" && checkedStay ? checkedStay.service : stay.service]} onEditDates={editDates}
        dogLimit={verified?.dogLimit ?? 0} checkingDogCount={checkingDogCount} dogCountStatus={dogCountStatus} onDogCountChange={verifyDogCount}
        onClearDogCountStatus={() => setDogCountStatus("")}
        onPending={pending => { requestSending.current = pending; }}
        onReceipt={received => {
          requestReceived.current = received;
          if (!received) {
            setStay({ service: stay.service, first: "", last: "" });
            setVerified(null);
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
