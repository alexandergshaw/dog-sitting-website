import Link from "next/link";
import { dayBoardingRoster, type ScheduleStay } from "@/lib/admin-schedule";
import { readAdminScheduleDays } from "@/lib/admin-schedule-data";
import { bookingDateText, datesInRange, lastPublicDay, type DailySlots } from "@/lib/availability";
import { shiftDay } from "@/lib/google-bookings";
import { siteAvailability } from "@/lib/site-content";

function calendarHref(date: string, fragment: string) {
  return "/admin?section=calendar&date=" + date + "#" + fragment;
}

function OpenSpots({ slots, date, today }: { slots?: DailySlots; date: string; today: string }) {
  if (!slots) return <p className="admin-help">{date > lastPublicDay(today) ? "Outside the public booking window." : "Open spots unavailable."}</p>;
  if ("shared" in slots) return <p><strong>{slots.shared}</strong> Shared Spots Open</p>;
  return <p>
    {slots.boarding === undefined ? "Boarding unavailable" : <><strong>{slots.boarding}</strong> Boarding Open</>}
    {" · "}
    {slots.daycare === undefined ? "Daycare unavailable" : <><strong>{slots.daycare}</strong> Daycare Open</>}
  </p>;
}

function Roster({ title, stays, date, boarding = false }: { title: string; stays: ScheduleStay[]; date: string; boarding?: boolean }) {
  if (stays.length === 0) return null;
  return <div>
    <h4>{title}</h4>
    <ul>{stays.map(stay => <li key={stay.source + stay.id}>
      {stay.source === "Website" ?
        <Link className="text-link" href={"/admin?section=bookings&request=" + stay.id}>{stay.name}</Link> :
        <strong>{stay.name}</strong>}
      <span>{stay.source}{stay.dogs && stay.dogs > 1 ? " · " + stay.dogs + " dogs" : ""}</span>
      {boarding && stay.dates && <small>{stay.dates.last === date ? "Pickup Today" : "Pickup " + bookingDateText(stay.dates.last)}</small>}
    </li>)}</ul>
  </div>;
}

export async function CapacityByDay({ first, today }: { first: string; today: string }) {
  const end = shiftDay(first, 6);
  const limit = shiftDay(today, 730);
  const dates = datesInRange(first, end > limit ? limit : end, today);
  if (!dates.length) return null;
  const [schedule, availability] = await Promise.all([
    readAdminScheduleDays(dates),
    siteAvailability(today, true).catch(() => null),
  ]);
  const previous = shiftDay(first, -7);
  const next = shiftDay(first, 7);
  return <section id="capacity-by-day" className="capacity-by-day" aria-labelledby="capacity-by-day-title">
    <div className="schedule-heading">
      <h2 id="capacity-by-day-title">Capacity by Day</h2>
      <nav aria-label="Capacity Dates">
        {first > today && <Link className="text-link" href={calendarHref(previous < today ? today : previous, "capacity-by-day")}>Previous 7 Days</Link>}
        <Link className="text-link" href={calendarHref(today, "capacity-by-day")}>Today</Link>
        {next <= limit && <Link className="text-link" href={calendarHref(next, "capacity-by-day")}>Next 7 Days</Link>}
      </nav>
    </div>
    <p className="admin-help">Open spots include saved limits and booked slots. The roster shows confirmed website and Rover stays in Omaha time.</p>
    {schedule.incomplete && <p role="status">Some bookings may be missing from this roster. Check the source calendar before changing capacity.</p>}
    <div className="capacity-day-grid">
      {schedule.days.map(day => {
        const { carryovers, arrivals, daycare, extraPickups } = dayBoardingRoster(day);
        return <article key={day.date} className="capacity-day" aria-labelledby={"capacity-title-" + day.date}>
          <h3 id={"capacity-title-" + day.date}><time dateTime={day.date}>{bookingDateText(day.date)}</time></h3>
          <OpenSpots slots={availability?.canRequest ? availability.slots[day.date] : undefined} date={day.date} today={today} />
          <Roster title="Boarding From Yesterday" stays={carryovers} date={day.date} boarding />
          <Roster title="Boarding Arrivals" stays={arrivals} date={day.date} boarding />
          <Roster title="Boarding Pickups" stays={extraPickups} date={day.date} />
          <Roster title="Daycare Today" stays={daycare} date={day.date} />
          {!day.stays.length && !extraPickups.length && <p className="admin-help">No confirmed stays shown.</p>}
          <div className="capacity-day-actions">
            <Link className="text-link" href={calendarHref(day.date, "edit-day-capacity")}>Edit Capacity<span className="sr-only"> for {bookingDateText(day.date)}</span></Link>
            <Link className="text-link" href={"/admin?section=schedule&date=" + day.date + "#schedule-" + day.date}>
              View Schedule<span className="sr-only"> for {bookingDateText(day.date)}</span>
            </Link>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
