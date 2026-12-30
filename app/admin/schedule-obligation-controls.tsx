import { obligationKinds, type ScheduleObligation } from "@/lib/schedule-obligations";
import { saveScheduleObligation } from "./schedule-actions";

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" });

export function obligationTime({ start, end }: ScheduleObligation) {
  const time = (value: string) => new Date("2000-01-01T" + value + ":00Z");
  return start ? end ? clock.formatRange(time(start), time(end)) : clock.format(time(start)) : "No Time Set";
}

function Target({ id, date, revision = "" }: { id: string; date: string; revision?: string }) {
  return <>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="originalDate" value={date} />
    <input type="hidden" name="revision" value={revision} />
  </>;
}

function ObligationForm({ id, date, obligation }: { id: string; date: string; obligation?: ScheduleObligation }) {
  return <form className="admin-form schedule-obligation-form" action={saveScheduleObligation}>
    <Target id={id} date={date} revision={obligation?.revision} />
    <label>Title<input name="title" maxLength={120} defaultValue={obligation?.title} required /></label>
    <div className="admin-counts">
      <label>Date<input type="date" name="date" defaultValue={date} required /></label>
      <label>Type<select name="kind" defaultValue={obligation?.kind ?? "Other"}>
        {obligationKinds.map(kind => <option key={kind}>{kind}</option>)}
      </select></label>
    </div>
    <fieldset className="admin-counts">
      <legend>Omaha Time (Optional)</legend>
      <label>Start<input type="time" name="start" defaultValue={obligation?.start} /></label>
      <label>End<input type="time" name="end" defaultValue={obligation?.end} /></label>
    </fieldset>
    <button className="button" type="submit" name="intent" value="save">Save Obligation</button>
  </form>;
}

export function AddObligation({ id, date }: { id: string; date: string }) {
  return <details className="schedule-drives">
    <summary>Add Obligation</summary>
    <p className="admin-help">Use this for private tasks that don’t reserve a care spot or notify a customer.</p>
    <ObligationForm id={id} date={date} />
  </details>;
}

export function Obligation({ obligation }: { obligation: ScheduleObligation }) {
  return <li className="schedule-obligation">
    <strong>{obligation.title}</strong>
    <p className="schedule-source">{obligationTime(obligation)} · {obligation.kind}</p>
    <details>
      <summary aria-label={"Edit Obligation — " + obligation.title}>Edit Obligation</summary>
      <ObligationForm id={obligation.id} date={obligation.date} obligation={obligation} />
      <form action={saveScheduleObligation}>
        <Target id={obligation.id} date={obligation.date} revision={obligation.revision} />
        <button type="submit" className="admin-secondary" name="intent" value="remove">Remove Obligation</button>
      </form>
    </details>
  </li>;
}
