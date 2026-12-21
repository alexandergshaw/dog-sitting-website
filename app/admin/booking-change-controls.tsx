import type { BookingRequest, readBookingRequests } from "@/lib/booking-requests";
import { bookingDogNames } from "@/lib/booking-details";
import { serviceLabel } from "@/lib/google-bookings";
import { changeApprovedBooking, changeOngoingVisit } from "./booking-actions";
import { bookingDateText } from "@/lib/availability";
import { visitRevision, type VisitTimes } from "@/lib/booking-visit";

type Queue = Awaited<ReturnType<typeof readBookingRequests>>["data"];

function BookingChangeTarget({ id, date }: { id: string; date?: string }) {
  return <>
    <input type="hidden" name="id" value={id} />
    {date && <input type="hidden" name="scheduleDate" value={date} />}
  </>;
}

function bookingDogNamesOrService(request: BookingRequest) {
  return request.details ? bookingDogNames(request.details) : serviceLabel[request.service];
}

export function BookingChangeControls({ request, change, approval, date }: {
  request: BookingRequest; change?: Queue["change"]; approval?: Queue["approval"]; date?: string;
}) {
  if (change?.id === request.id && change.visit) {
    const day = change.visit.from.dropoff.slice(0, 10);
    return date ? null : <a className="text-link" href={"/admin?section=calendar&date=" + day + "#schedule-" + day}>Retry Visit Sync in Care Calendar</a>;
  }
  return change?.id === request.id ? (
    <form action={changeApprovedBooking}>
      <BookingChangeTarget id={request.id} date={date} />
      <div className="actions">
        <button className="button" name="intent" value="retry-change" type="submit">Retry Booking Update</button>
        {change.details && <button className="admin-secondary" name="intent" value="cancel-booking"
          type="submit">Cancel Booking</button>}
      </div>
    </form>
  ) : !change && !approval && (
    <details>
      <summary>{date ? "Manage " + bookingDogNamesOrService(request) : "Manage Booking"}</summary>
      {request.details && Object.keys(request.visitExceptions ?? {}).length === 0 && <form key={request.details.dropoff + request.details.pickup} className="admin-form" action={changeApprovedBooking}>
        <BookingChangeTarget id={request.id} date={date} />
        <fieldset className="admin-counts">
          <legend>{request.visits ? "Handoff Times for Every Visit" : "Handoff Times in Omaha"}</legend>
          <label>Drop-Off<input type="time" name="dropoffTime" defaultValue={request.details.dropoff.slice(-5)} required /></label>
          <label>Pickup<input type="time" name="pickupTime" defaultValue={request.details.pickup.slice(-5)} required /></label>
        </fieldset>
        <p className="admin-help">This updates Google Calendar and sends the customer a booking update.</p>
        <button className="button" name="intent" value="reschedule" type="submit">Save Handoff Times</button>
      </form>}
      {Boolean(Object.keys(request.visitExceptions ?? {}).length) &&
        <p className="admin-help">Use the Care Calendar to change visit times after a series has individual adjustments.</p>}
      <form action={changeApprovedBooking}>
        <BookingChangeTarget id={request.id} date={date} />
        <p>{request.visits ? "Cancel the full series, remove its visits from Google Calendar, and email the customer." :
          "Cancel this booking, remove it from Google Calendar, and email the customer."}</p>
        <button className="admin-secondary" name="intent" value="cancel-booking" type="submit">
          {request.visits ? "Cancel Series" : "Cancel Booking"}
        </button>
      </form>
    </details>
  );
}

export function OngoingVisitControls({ id, dog, date, today, original, times, version, change, approval }: {
  id: string; dog: string; date: string; today: string; original: string; times: VisitTimes;
  change?: Queue["change"]; approval?: Queue["approval"]; version: number;
}) {
  const retry = change?.id === id && change.visit?.original === original;
  const fields = <>
    <BookingChangeTarget id={id} date={date} />
    <input type="hidden" name="original" value={original} />
    <input type="hidden" name="expected" value={visitRevision(times, version)} />
  </>;
  if (retry) return <form className="schedule-visit-controls" action={changeOngoingVisit}>
    {fields}
    <button className="admin-secondary" name="intent" value="retry-visit">Retry Visit Sync</button>
  </form>;
  if (approval || change || date < today) return null;
  return <details className="schedule-visit-controls">
    <summary>Manage Visit for {dog}</summary>
    {original !== date && <p className="admin-help">Moved from {bookingDateText(original)}.</p>}
    <form key={visitRevision(times, version)} className="admin-form" action={changeOngoingVisit}>
      {fields}
      <label>Visit Date<input type="date" name="visitDate" min={today} defaultValue={date} required /></label>
      <fieldset className="admin-counts">
        <legend>Handoff Times in Omaha</legend>
        <label>Drop-Off<input type="time" name="dropoffTime" defaultValue={times.dropoff.slice(-5)} required /></label>
        <label>Pickup<input type="time" name="pickupTime" defaultValue={times.pickup.slice(-5)} required /></label>
      </fieldset>
      <button className="button" name="intent" value="move">Reschedule This Visit</button>
    </form>
    <details>
      <summary>Skip This Visit</summary>
      <form action={changeOngoingVisit}>
        {fields}
        <p className="admin-help">Skip daycare and both handoffs on {bookingDateText(date)}.</p>
        <button className="admin-secondary" name="intent" value="skip">Confirm Skip</button>
      </form>
    </details>
  </details>;
}
