import Link from "next/link";
import { bookingDateText, type DailySlots } from "@/lib/availability";
import type { ScheduleDay, ScheduleHandoff, ScheduleStay } from "@/lib/admin-schedule";
import { boardingTimeline } from "@/lib/boarding-timeline";
import { omahaTimeZone } from "@/lib/booking-details";

const columnDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const handoffClock = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", minute: "2-digit" });

function EndpointTime({ visit }: { visit?: ScheduleHandoff }) {
  const label = visit?.stay.source === "Rover" ? visit.label?.replace(/ · Rover calendar$/, "") : undefined;
  return <small>{label ?? (visit?.time === undefined ? "Time Unlisted" : handoffClock.format(visit.time))}</small>;
}

export function OpenSpots({ slots, date, today }: { slots?: DailySlots; date: string; today: string }) {
  if (date < today) return <span className="admin-help">Past Date</span>;
  if (!slots) return <span className="admin-help">Open Spots Unavailable</span>;
  if ("shared" in slots) return <span><strong>{slots.shared}</strong> Shared Spots Open</span>;
  return <>
    <span>{slots.boarding === undefined ? "Boarding Unavailable" : <><strong>{slots.boarding}</strong> Boarding Open</>}</span>
    <span>{slots.daycare === undefined ? "Daycare Unavailable" : <><strong>{slots.daycare}</strong> Daycare Open</>}</span>
  </>;
}

export function EditCapacityLink({ date, short = false }: { date: string; short?: boolean }) {
  return <Link className={short ? "boarding-capacity-link" : "text-link"} href={"/admin?section=calendar&edit=capacity&date=" + date + "#edit-day-capacity"}>
    Edit Capacity<span className="sr-only"> for {bookingDateText(date)}</span>
  </Link>;
}

function BoardingName({ stay }: { stay: ScheduleStay }) {
  return stay.source === "Website"
    ? <Link className="text-link" href={"/admin?section=bookings&request=" + stay.id}>{stay.name}</Link>
    : <strong>{stay.name}</strong>;
}

function PickupMarker({ stay, column, lane, visit, showName }: {
  stay: ScheduleStay; column: number; lane: number; visit: ScheduleHandoff; showName?: boolean;
}) {
  return <div className="boarding-pickup" style={{ gridColumn: column, gridRow: lane + 2 }}>
    <span>Pickup{showName && <> · <BoardingName stay={stay} /></>}</span>
    {!showName && <span className="sr-only"> for {stay.name}</span>}
    <EndpointTime visit={visit} />
    {stay.dates && <span className="sr-only"> on {bookingDateText(stay.dates.last)}</span>}
  </div>;
}

export function BoardingTimeline({ days, slots, today }: {
  days: ScheduleDay[]; slots?: Record<string, DailySlots>; today: string;
}) {
  const { bars, pickupsOnly } = boardingTimeline(days);
  const lanes = Math.max(0, ...bars.map(bar => bar.lane + 1));
  return <section id="capacity-by-day" aria-labelledby="boarding-timeline-title" className="boarding-timeline">
    <h3 id="boarding-timeline-title">Boarding Stays</h3>
    <p className="admin-help boarding-scroll-hint">Scroll across for the full week, or <a className="text-link" href="#calendar-agenda">go to the daily agenda</a>.</p>
    <div className="boarding-scroll" role="region" aria-labelledby="boarding-timeline-title" tabIndex={0}>
      <div className="boarding-grid">
        {days.map(day => (
          <div className="boarding-day" key={day.date}>
            <a className="boarding-date" href={"#schedule-" + day.date} aria-current={day.date === today ? "date" : undefined}>
              <time dateTime={day.date}>{columnDate.format(new Date(day.date + "T00:00:00Z"))}</time>
              <OpenSpots slots={slots?.[day.date]} date={day.date} today={today} />
            </a>
            {day.date >= today && <EditCapacityLink date={day.date} short />}
          </div>
        ))}
        {bars.map(({ stay, start, end, lane, dropoff, pickup }) => {
          const { dates } = stay;
          const detachedPickup = Boolean(pickup && pickup.column > end);
          const continuesFrom = dates.first < days[0].date;
          const continuesTo = (dates.occupiedThrough ?? dates.last) > days.at(-1)!.date;
          const pickupAfterBar = dates.last > days[end - 1].date;
          return <div className="boarding-segment" key={stay.source + ":" + stay.id}
            data-continues-from={continuesFrom || undefined}
            data-continues-to={(continuesTo || detachedPickup) || undefined}
            style={{ gridColumn: start + " / " + (end + 1), gridRow: lane + 2 }}>
            <div className="boarding-name"><BoardingName stay={stay} /><span>{stay.source}</span></div>
            <div className="boarding-ends">
              <span>{continuesFrom ? "← Continued" : "Drop-Off"}
                {!continuesFrom && <EndpointTime visit={dropoff?.visit} />}
                <span className="sr-only"> · {bookingDateText(dates.first)}</span>
              </span>
              {!detachedPickup && <span>
                {continuesTo ? "Continues →" : "Pickup"}
                {pickupAfterBar && !continuesTo && " " + columnDate.format(new Date(dates.last + "T00:00:00Z"))}
                {!pickupAfterBar && <EndpointTime visit={pickup?.visit} />}
                <span className="sr-only"> · {bookingDateText(dates.last)}</span>
              </span>}
            </div>
          </div>;
        })}
        {bars.map(({ stay, end, lane, pickup }) => pickup && pickup.column > end && <PickupMarker
          key={stay.source + ":" + stay.id} stay={stay} column={pickup.column} lane={lane} visit={pickup.visit} />)}
        {pickupsOnly.map(({ stay, column, visit }, index) => <PickupMarker key={stay.source + ":" + stay.id}
          stay={stay} column={column} lane={lanes + index} visit={visit} showName />)}
      </div>
    </div>
    {!bars.length && !pickupsOnly.length && <p className="admin-help">No confirmed boarding stays shown this week.</p>}
  </section>;
}
