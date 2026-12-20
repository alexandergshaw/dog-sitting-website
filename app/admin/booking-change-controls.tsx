import type { BookingRequest, readBookingRequests } from "@/lib/booking-requests";
import { bookingDogNames } from "@/lib/booking-details";
import { serviceLabel } from "@/lib/google-bookings";
import { changeApprovedBooking } from "./booking-actions";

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
      {request.details && <form key={request.details.dropoff + request.details.pickup} className="admin-form" action={changeApprovedBooking}>
        <BookingChangeTarget id={request.id} date={date} />
        <fieldset className="admin-counts">
          <legend>{request.visits ? "Handoff Times for Every Visit" : "Handoff Times in Omaha"}</legend>
          <label>Drop-Off<input type="time" name="dropoffTime" defaultValue={request.details.dropoff.slice(-5)} required /></label>
          <label>Pickup<input type="time" name="pickupTime" defaultValue={request.details.pickup.slice(-5)} required /></label>
        </fieldset>
        <p className="admin-help">This updates Google Calendar and sends the customer a booking update.</p>
        <button className="button" name="intent" value="reschedule" type="submit">Save Handoff Times</button>
      </form>}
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
