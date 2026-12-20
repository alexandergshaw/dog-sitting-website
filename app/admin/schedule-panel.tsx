import Link from "next/link";
import type { ScheduleHandoff, ScheduleStay } from "@/lib/admin-schedule";
import { readAdminSchedule } from "@/lib/admin-schedule-data";
import { bookingDateText, omahaToday } from "@/lib/availability";
import { serviceLabel } from "@/lib/google-bookings";
import { readScheduleDrives } from "@/lib/schedule-drives";
import { saveScheduleDrive } from "./schedule-actions";

const dateRange = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function scheduleHref(date: string) {
  return "/admin?section=schedule&date=" + date;
}

function StayLabel({ stay }: { stay: ScheduleStay }) {
  return (
    <>
      {stay.source === "Website" ?
        <Link className="text-link schedule-dog" href={"/admin?section=bookings&request=" + stay.id}>{stay.name}</Link> :
        <strong>{stay.name}</strong>}
      <span className="schedule-source">{stay.source}{stay.dogs !== undefined && stay.dogs > 1 ? " · " + stay.dogs + " dogs" : ""}</span>
    </>
  );
}

function Handoff({ visit, date, assigned, editable }: {
  visit: ScheduleHandoff; date: string; assigned: boolean; editable: boolean;
}) {
  const title = visit.kind === "dropoff" ? "Drop-Off" : "Pickup";
  return (
    <li className="schedule-handoff" data-drive={assigned || undefined}>
      <div>
        <strong>{title}</strong>{assigned && <span className="schedule-drive-tag">My Drive</span>}
        <p>{visit.label ?? (visit.stay.source === "Rover" ? "Time not provided · Check Rover" : "Time not recorded")}</p>
        <div className="schedule-stay"><StayLabel stay={visit.stay} /></div>
      </div>
      {editable && <form action={saveScheduleDrive}>
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="id" value={visit.id} />
        <button type="submit" name="intent" value={assigned ? "clear" : "assign"} className="admin-secondary"
          aria-label={`${assigned ? "Remove Drive" : "Mark My Drive"} for ${visit.stay.name} ${title}`}>
          {assigned ? "Remove Drive" : "Mark My Drive"}
        </button>
      </form>}
    </li>
  );
}

export async function ScheduleAdmin({ date }: { date?: string }) {
  const today = omahaToday();
  const [{ week, days, skippedRover, website, rover, incomplete }, drives] = await Promise.all([
    readAdminSchedule(date, today),
    readScheduleDrives().catch(() => null),
  ]);
  const myDrives = days.flatMap(day => day.handoffs.filter(visit => drives?.data[visit.id]).map(visit => ({ date: day.date, visit })));

  return (
    <section className="admin-schedule" aria-labelledby="schedule-title">
      <div className="schedule-heading">
        <div>
          <h2 id="schedule-title">Care Schedule</h2>
          <p>{dateRange.formatRange(new Date(week.start + "T00:00:00Z"), new Date(week.end + "T00:00:00Z"))} · Omaha time</p>
        </div>
        <nav aria-label="Schedule Week">
          {week.previous && <Link className="text-link" href={scheduleHref(week.previous)}>Previous Week</Link>}
          <Link className="text-link" href={scheduleHref(today) + "#schedule-" + today}>Today</Link>
          {week.next && <Link className="text-link" href={scheduleHref(week.next)}>Next Week</Link>}
        </nav>
      </div>
      <p className="admin-help">Use Mark My Drive on a drop-off or pickup to add it to your driving list.</p>
      {!website && <p role="status">Website bookings couldn’t be loaded. Try refreshing this page.</p>}
      {!rover && <p role="status">Rover bookings couldn’t be loaded from Google Calendar. Try refreshing this page.</p>}
      {rover && !rover.settings.roverCalendarId && <p>Connect your Rover feed in <Link className="text-link" href="/admin?section=google">Google Calendar</Link> to include Rover bookings.</p>}
      {rover?.settings.roverCalendarId && !rover.settings.confirmedText &&
        <p className="admin-help">Rover entries come from Google Calendar. Check their status in Rover if your feed includes requests.</p>}
      {skippedRover > 0 && <p role="status">Some Rover stays couldn’t be read. Check the original events in Google Calendar.</p>}
      {!drives && <p role="status">Drive assignments couldn’t be loaded. Try refreshing before marking a drive.</p>}

      {drives && <details className="schedule-drives" open={myDrives.length > 0}>
        <summary>My Drives This Week ({myDrives.length})</summary>
        {myDrives.length === 0 ? <p>No handoffs marked as drives.</p> :
          <ul>{myDrives.map(({ date, visit }) => <li key={visit.id}>
            <a className="text-link" href={"#schedule-" + date}>{bookingDateText(date)} · {visit.kind === "dropoff" ? "Drop-Off" : "Pickup"} · {visit.stay.name}</a>
            {visit.label && <span>{visit.label}</span>}
          </li>)}</ul>}
      </details>}
      <nav aria-label="Days This Week" className="schedule-days">
        {days.map(day => {
          const count = day.handoffs.filter(event => drives?.data[event.id]).length;
          return <a key={day.date} href={"#schedule-" + day.date} aria-current={day.date === today ? "date" : undefined}>
            <time dateTime={day.date}>{bookingDateText(day.date)}</time>
            <span>{day.stays.length} {day.stays.length === 1 ? "stay" : "stays"} · {day.handoffs.length} {day.handoffs.length === 1 ? "handoff" : "handoffs"}</span>
            {count > 0 && <span className="schedule-drive-tag">{count} {count === 1 ? "drive" : "drives"}</span>}
          </a>;
        })}
      </nav>

      <div className="schedule-agenda">
        {days.map(day => (
          <section key={day.date} id={"schedule-" + day.date} className="schedule-day" tabIndex={-1}
            aria-labelledby={"schedule-title-" + day.date}>
            <h3 id={"schedule-title-" + day.date}><time dateTime={day.date}>{bookingDateText(day.date)}</time>{day.date === today && <span>Today</span>}</h3>
            {day.stays.length === 0 && day.handoffs.length === 0 ?
              <p>{(incomplete || day.date < today) ? "No recorded care or handoffs in the available data." : "No scheduled care or handoffs."}</p> :
              <div className="schedule-day-columns">
                <div>
                  <h4>Dogs in Care</h4>
                  {(["daycare", "boarding"] as const).map(service => {
                    const stays = day.stays.filter(stay => stay.service === service);
                    if (!stays.length) return null;
                    return <div key={service}>
                      <h5>{serviceLabel[service]}</h5>
                      <ul>{stays.map(stay => <li key={stay.source + stay.id} className="schedule-stay"><StayLabel stay={stay} /></li>)}</ul>
                    </div>;
                  })}
                  {day.stays.length === 0 && <p>Handoffs only</p>}
                </div>
                <div>
                  <h4>Drop-Offs and Pickups</h4>
                  {day.handoffs.length > 0 ?
                    <ul className="schedule-handoffs">{day.handoffs.map(visit => <Handoff key={visit.id} visit={visit} date={day.date}
                      assigned={Boolean(drives?.data[visit.id])} editable={Boolean(drives)} />)}</ul> : <p>No handoffs</p>}
                </div>
              </div>}
          </section>
        ))}
      </div>
    </section>
  );
}
