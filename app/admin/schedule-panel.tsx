import Link from "next/link";
import type { ReactNode } from "react";
import { scheduleWeek, type ScheduleHandoff, type ScheduleStay } from "@/lib/admin-schedule";
import { readAdminSchedule } from "@/lib/admin-schedule-data";
import { awaitingVisits, ReplyStatus, visitHref, VisitReviewPanel } from "./visit-review";
import { bookingDateText, bookingOccursOn, bookingHasFuture, omahaToday } from "@/lib/availability";
import { bookingDogNames, omahaTimestamp } from "@/lib/booking-details";
import { readScheduleDrives, scheduleDriveAssigned } from "@/lib/schedule-drives";
import { loadScheduleObligations, scheduleDate } from "@/lib/schedule-obligations";
import { siteAvailability } from "@/lib/site-content";
import { saveScheduleDrive } from "./schedule-actions";
import { BoardingTimeline, EditCapacityLink, OpenSpots } from "./boarding-timeline";
import { BookingChangeControls, OngoingVisitControls } from "./booking-change-controls";
import { AddObligation, Obligation, obligationTime } from "./schedule-obligation-controls";

const dateRange = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function scheduleHref(date: string) {
  return "/admin?section=calendar&date=" + date;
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

export async function CareCalendar({ date, reviewId, notice, capacity, hours, sources }: {
  date?: string; reviewId?: string; notice?: string; capacity: ReactNode; hours: ReactNode; sources: ReactNode;
}) {
  const today = omahaToday();
  const displayedWeek = scheduleWeek(date, today);
  const [{ week, days, skippedRover, website, requests, change, approval, rover, incomplete }, drives, obligations, availability] = await Promise.all([
    readAdminSchedule(date, today),
    readScheduleDrives().catch(() => null),
    loadScheduleObligations().catch(() => null),
    siteAvailability(today, true, { first: displayedWeek.start, last: displayedWeek.end }).catch(() => null),
  ]);
  const slots = availability?.canRequest ? availability.slots : undefined;
  const weekObligations = obligations?.items.filter(item => week.dates.includes(item.date)) ?? [];
  const selectedDate = scheduleDate(date ?? "", today) ?? today;
  const assigned = (visit: ScheduleHandoff) => scheduleDriveAssigned(drives?.data, visit);
  const myDrives = days.flatMap(day => [
    ...day.handoffs.filter(assigned).map(visit => ({
      id: visit.id, title: (visit.kind === "dropoff" ? "Drop-Off" : "Pickup") + " · " + visit.stay.name,
      time: visit.time, label: visit.label,
    })),
    ...weekObligations.filter(item => item.date === day.date && item.kind === "Drive").map(item => ({
      id: item.id, title: item.title, time: item.start ? omahaTimestamp(item.date + "T" + item.start) : undefined,
      label: obligationTime(item),
    })),
  ].sort((a, b) => (a.time ?? Number.MAX_SAFE_INTEGER) - (b.time ?? Number.MAX_SAFE_INTEGER))
    .map(item => ({ ...item, date: day.date })));
  const managementDays = new Map<string, string>();
  for (const day of [...days.filter(day => day.date >= today), ...days.filter(day => day.date < today)]) {
    for (const stay of day.stays) {
      if (stay.source === "Website" && !managementDays.has(stay.id)) managementDays.set(stay.id, day.date);
    }
  }

  return (
    <section id="care-calendar" className="admin-schedule" aria-labelledby="schedule-title">
      <div className="schedule-heading">
        <div>
          <h2 id="schedule-title">Care Calendar</h2>
          <p>{dateRange.formatRange(new Date(week.start + "T00:00:00Z"), new Date(week.end + "T00:00:00Z"))} · Omaha time</p>
        </div>
        <nav aria-label="Schedule Week">
          {week.previous && <Link className="text-link" href={scheduleHref(week.previous) + "#care-calendar"}>Previous Week</Link>}
          <Link className="text-link" href={scheduleHref(today) + "#schedule-" + today}>Today</Link>
          {week.next && <Link className="text-link" href={scheduleHref(week.next) + "#care-calendar"}>Next Week</Link>}
        </nav>
      </div>
      <form action="/admin#care-calendar" className="calendar-jump">
        <input type="hidden" name="section" value="calendar" />
        <label>Jump to Date<input name="date" type="date" defaultValue={selectedDate} required /></label>
        <button className="admin-secondary" type="submit">Go</button>
      </form>
      {!website && <p role="status">Website bookings couldn’t be loaded. Try refreshing this page.</p>}
      {!rover && <p role="status">Rover bookings couldn’t be loaded from Google Calendar. Try refreshing this page.</p>}
      {rover && !rover.settings.roverCalendarId && <p>Connect your Rover feed in <Link className="text-link" href={scheduleHref(selectedDate) + "&edit=sources#calendar-sources"}>Google Calendar</Link> to include Rover bookings.</p>}
      {rover?.settings.roverCalendarId && !rover.settings.confirmedText &&
        <p className="admin-help">Rover entries come from Google Calendar. Check their status in Rover if your feed includes requests.</p>}
      {skippedRover > 0 && <p role="status">Some Rover stays couldn’t be read. Check the original events in Google Calendar.</p>}
      <BoardingTimeline days={days} slots={slots} today={today} />
      <div className="calendar-settings-row">{capacity}{hours}{sources}</div>
      <VisitReviewPanel requests={requests} reviewId={reviewId} approval={approval} today={today} date={selectedDate} />
      <section className="calendar-agenda" id="calendar-agenda" aria-labelledby="calendar-agenda-title">
        <h3 id="calendar-agenda-title">Daily Agenda</h3>
        {!drives && <p role="status">Drive assignments couldn’t be loaded. Try refreshing before marking a drive.</p>}
        {obligations ? <AddObligation id={obligations.draft} date={selectedDate} /> :
          <p role="status">Obligations couldn’t be loaded. Try refreshing this page.</p>}

        {(drives || myDrives.length > 0) && <details className="schedule-drives" open={myDrives.length > 0}>
          <summary>My Drives This Week ({myDrives.length})</summary>
          {myDrives.length === 0 ? <p>No drives scheduled.</p> :
            <ul>{myDrives.map(item => <li key={item.id}>
              <a className="text-link" href={"#schedule-" + item.date}>{bookingDateText(item.date)} · {item.title}</a>
              {item.label && <span>{item.label}</span>}
            </li>)}</ul>}
        </details>}
        <div className="schedule-agenda">
          {days.map(day => {
            const driveCount = day.handoffs.filter(assigned).length;
            const daycare = day.stays.filter(stay => stay.service === "daycare");
            const boarding = day.stays.filter(stay => stay.service === "boarding");
            const manages = requests.filter(request => managementDays.get(request.id) === day.date &&
              (bookingHasFuture(request, today) || change?.id === request.id));
            const items = weekObligations.filter(item => item.date === day.date);
            const waiting = requests.filter(request => awaitingVisits(request) &&
              (bookingOccursOn(request, day.date) || Object.values(request.offers ?? {}).includes(day.date)));
            const tasks = [
              waiting.length ? waiting.length + (waiting.length === 1 ? " request" : " requests") : "",
              boarding.length ? boarding.length + " boarding" : "",
              daycare.length ? daycare.length + " daycare" : "",
              day.handoffs.length ? day.handoffs.length + (day.handoffs.length === 1 ? " handoff" : " handoffs") : "",
              driveCount ? driveCount + (driveCount === 1 ? " drive" : " drives") : "",
              items.length ? items.length + (items.length === 1 ? " obligation" : " obligations") : "",
            ].filter(Boolean);
            return (
              <details key={day.date} className="schedule-day-disclosure" open={day.date === selectedDate}>
                <summary id={"schedule-title-" + day.date}>
                  <time dateTime={day.date}>{bookingDateText(day.date)}</time>
                  {day.date === today && <span className="schedule-drive-tag">Today</span>}
                  {tasks.length > 0 && <span className="admin-help">{tasks.join(" · ")}</span>}
                </summary>
                <section id={"schedule-" + day.date} className="schedule-day" tabIndex={-1}
                  aria-labelledby={"schedule-title-" + day.date}>
                  <div className="calendar-day-meta">
                    <OpenSpots slots={slots?.[day.date]} date={day.date} today={today} />
                    {day.date >= today && <EditCapacityLink date={day.date} />}
                  </div>
                  {notice && date && day.date === selectedDate && <p role="status" className="admin-status">{notice}</p>}
                  {waiting.map(request => <p key={request.id}>
                    <Link className="text-link" href={visitHref(request.id, day.date)}>
                      {bookingDogNames(request.details!)} · Review Visits
                    </Link>{request.offers?.[day.date] || Object.values(request.offers ?? {}).includes(day.date)
                      ? <ReplyStatus request={request} date={day.date} /> : " · Pending"}
                  </p>)}
                  {day.stays.length === 0 && day.handoffs.length === 0 ? waiting.length ? null :
                    <p>{(incomplete || day.date < today) ? "No recorded care or handoffs in the available data." : "No scheduled care or handoffs."}</p> :
                    <div className="schedule-day-columns">
                      <div>
                        <h4>Dogs in Care</h4>
                        {daycare.length > 0 && <>
                          <h5>Daycare</h5>
                          <ul>{daycare.map(stay => <li key={stay.source + stay.id} className="schedule-stay">
                            <StayLabel stay={stay} />
                            {stay.occurrence && <OngoingVisitControls id={stay.id} dog={stay.name} date={day.date} today={today}
                              {...stay.occurrence} change={change} approval={approval} />}
                          </li>)}</ul>
                        </>}
                        {boarding.length > 0 && <>
                          <h5>Boarding</h5>
                          <ul>{boarding.map(stay => <li key={stay.source + stay.id} className="schedule-stay">
                            <StayLabel stay={stay} />
                            {stay.dates && <small>
                              {stay.dates.first === day.date ? "Arrives Today" : "From Yesterday"}
                              {stay.dates.last === day.date && " · Pickup Today"}
                            </small>}
                          </li>)}</ul>
                        </>}
                        {day.stays.length === 0 && <p>Handoffs only</p>}
                      </div>
                      <div>
                        <h4>Drop-Offs and Pickups</h4>
                        {day.handoffs.length > 0 ?
                          <ul className="schedule-handoffs">{day.handoffs.map(visit => <Handoff key={visit.id} visit={visit} date={day.date}
                            assigned={assigned(visit)} editable={Boolean(drives)} />)}</ul> : <p>No handoffs</p>}
                      </div>
                    </div>}
                  {manages.length > 0 && <div className="schedule-booking-controls">
                    {manages.map(request => <BookingChangeControls key={request.id} request={request} date={day.date}
                      change={change} approval={approval} />)}
                  </div>}
                  {items.length > 0 && <div>
                    <h4>Obligations</h4>
                    <ul className="schedule-obligations">{items.map(item => <Obligation key={item.id + item.revision} obligation={item} />)}</ul>
                  </div>}
                </section>
              </details>
            );
          })}
        </div>
      </section>
    </section>
  );
}
