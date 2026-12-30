"use client";

import { useActionState, useState } from "react";
import { advanceBookingDate, bookingDateWithYear, finalCalendarDate, ongoingPreviewDays, weeklyVisitDates } from "@/lib/availability";
import { dollarAmount } from "@/lib/booking-payment";
import { decideVisits } from "./booking-actions";
import styles from "./visit-review.module.css";

type Props = {
  id: string; days: string[]; ongoing?: number[]; today: string; perVisit?: number;
  offers?: Record<string, string>; open: Record<string, number>; dogs: number;
};

export function VisitDecisionForm({ id, days, ongoing, today, perVisit, offers, open, dogs }: Props) {
  const [error, submit, busy] = useActionState(decideVisits, "");
  const [dates, setDates] = useState(days);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [customTotal, setCustomTotal] = useState<string>();
  const [agreed, setAgreed] = useState(false);
  const actions = Object.values(choices);
  const approved = actions.filter(action => action === "approve" || action === "accept").length;
  const declined = actions.filter(action => action === "decline").length;
  const suggested = actions.length - approved - declined;
  const available = dates.filter(day => !Object.hasOwn(choices, day) && !offers?.[day] && day >= today && open[day] >= dogs);
  const last = dates.at(-1)!;
  const next = ongoing ? weeklyVisitDates(advanceBookingDate(last, 1), advanceBookingDate(last, ongoingPreviewDays), ongoing) : [];
  function choose(date: string, value: string) {
    const changed = { ...choices };
    if (value === "hold") delete changed[date];
    else changed[date] = value;
    if ([choices[date], value].some(action => action === "approve" || action === "accept")) setCustomTotal(undefined);
    if ([choices[date], value].includes("accept")) setAgreed(false);
    setChoices(changed);
  }
  return <form className="admin-form" action={submit}>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="choices" value={JSON.stringify(choices)} />
    <p>Only approved visits reserve spots. Suggestions need a reply and your confirmation.
      {ongoing && " Later weeks stay pending."}</p>
    {dates.length > 1 && <div className={styles.tools}>
      <button type="button" className="admin-secondary" disabled={busy || !available.length}
        onClick={() => {
          setCustomTotal(undefined);
          setChoices({ ...choices, ...Object.fromEntries(available.map(day => [day, "approve"])) });
        }}>Approve Open Dates ({available.length})</button>
      <button type="button" className="admin-secondary" disabled={busy || !actions.length}
        onClick={() => { setChoices({}); setCustomTotal(undefined); setAgreed(false); }}>Reset Decisions</button>
    </div>}
    <div className={styles.rows}>
      {dates.map(date => {
        const offer = offers?.[date];
        const target = offer ?? date;
        const action = choices[date] ?? "hold";
        const suggest = !["hold", "approve", "accept", "decline"].includes(action);
        const count = open[target];
        return <div key={date} className={styles.row} data-choice={action === "hold" ? undefined : "chosen"}>
          <div>
            <strong>{bookingDateWithYear(date)}</strong>
            {offer && <span>Suggested → {bookingDateWithYear(offer)}</span>}
            <span>{target < today ? "Past date" : count == null ? "Capacity checked on approval" :
              count + " open" + (count < dogs ? " · Too few spots" : "")}</span>
          </div>
          <select aria-label={"Decision for " + date} value={suggest ? "suggest" : action} disabled={busy}
            onChange={event => choose(date, event.target.value === "suggest" ? "" : event.target.value)}>
            <option value="hold">Keep Pending</option>
            {offer ? <option value="accept" disabled={target < today}>Confirm Suggested Date</option> :
              <option value="approve" disabled={target < today}>Approve</option>}
            <option value="decline">Decline</option>
            <option value="suggest">Suggest Date</option>
          </select>
          {suggest && <label>Alternate Date
            <input type="date" aria-label={"Alternate for " + date} min={today}
              max={advanceBookingDate(finalCalendarDate, -1)} value={action} disabled={busy} required
              onChange={event => choose(date, event.target.value)} />
          </label>}
        </div>;
      })}
    </div>
    {next.length > 0 && <button type="button" className="admin-secondary" disabled={busy}
      onClick={() => setDates([...dates, ...next])}>Show More Weeks</button>}
    <strong role="status">{approved} approved · {declined} declined · {suggested} suggested · {dates.length - actions.length} pending</strong>
    {actions.includes("accept") && <label className="admin-inline-check">
      <input type="checkbox" name="agreed" value="yes" checked={agreed} required disabled={busy}
        onChange={event => setAgreed(event.target.checked)} />
      The customer agreed to the suggested dates I’m confirming.
    </label>}
    {approved > 0 && <label>Approved Visits Total ($)
      <input inputMode="decimal" name="paymentTotal" pattern="[0-9]{1,8}([.][0-9]{1,2})?"
        placeholder="Quote later" readOnly={busy} value={customTotal ?? dollarAmount(perVisit == null ? undefined : perVisit * approved)}
        onChange={event => setCustomTotal(event.target.value)} />
    </label>}
    <label>Personal Note (Optional)
      <textarea name="confirmationNote" rows={2} maxLength={500} value={note} readOnly={busy}
        onChange={event => setNote(event.target.value)} />
    </label>
    {error && <p role="alert" className="admin-status">{error}</p>}
    <button className="button" disabled={busy || !actions.length}>{busy ? "Saving…" : "Send Decisions"}</button>
    <span className="admin-help">Sends one email with the decisions and any dates still pending.</span>
  </form>;
}

export function RetryVisitApproval({ id }: { id: string }) {
  const [error, submit, busy] = useActionState(decideVisits, "");
  return <form className="admin-form" action={submit}>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="intent" value="retry" />
    <p>Approval in progress. If interrupted, wait one minute and retry these same decisions.</p>
    {error && <p role="alert">{error}</p>}
    <button className="button" disabled={busy}>Retry Visit Approval</button>
  </form>;
}
