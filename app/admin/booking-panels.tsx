import { readBookingRequests } from "@/lib/booking-requests";
import { serviceLabel } from "@/lib/google-bookings";
import { googleServiceEmail, readGoogleSettings } from "@/lib/google-calendar";
import { decideBooking, saveGoogleCalendar } from "./booking-actions";

function replyTo(email: string) {
  const separator = email.lastIndexOf("@");
  return "mailto:" + encodeURIComponent(email.slice(0, separator)) + "@" + encodeURIComponent(email.slice(separator + 1));
}

export async function GoogleCalendarAdmin() {
  const email = googleServiceEmail();
  if (!email) return <p>Google Calendar hasn’t been connected. Add the dedicated service account in the Vercel project settings to continue.</p>;
  const result = await readGoogleSettings().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { data: settings, revision } = result;
  return (
    <form action={saveGoogleCalendar} className="admin-form">
      <h2>Google Calendar Connection</h2>
      <p className="admin-help">Share the booking calendar with <strong>{email}</strong> and allow it to make changes to events.</p>
      <input type="hidden" name="revision" value={revision} />
      <label>Website Bookings Calendar ID
        <input name="bookingCalendarId" type="text" maxLength={255} defaultValue={settings.bookingCalendarId} required />
      </label>
      <label>Rover Calendar ID (Optional)
        <input name="roverCalendarId" type="text" maxLength={255} defaultValue={settings.roverCalendarId} />
      </label>
      <p className="admin-help">Use the same ID if Rover syncs into the website bookings calendar. A separate calendar only needs event viewing access. You can find each ID in Google Calendar under Integrate Calendar.</p>
      <fieldset className="admin-form admin-rover-settings">
        <legend>Rover Event Titles</legend>
        <label>Boarding Text<input name="boardingText" type="text" maxLength={80} defaultValue={settings.boardingText} /></label>
        <label>Daycare Text<input name="daycareText" type="text" maxLength={80} defaultValue={settings.daycareText} /></label>
        <label>Confirmed Booking Text (Optional)
          <input name="confirmedText" type="text" maxLength={80} defaultValue={settings.confirmedText} />
        </label>
        <p className="admin-help">Use title text that identifies each service. The site skips Rover requests and meet-and-greets and counts the dogs listed in standard Rover titles. Leave confirmed booking text blank unless you need another filter.</p>
        <label className="admin-inline-check">
          <input name="oneDogPerBooking" type="checkbox" defaultChecked={settings.oneDogPerBooking} />
          Assume One Dog When a Rover Title Gives No Count
        </label>
        <p className="admin-help">Enable this only if your synced bookings without a dog count are for one dog. Dates with an unclear count prompt visitors to email.</p>
      </fieldset>
      <button className="button" type="submit">Test and Save Google Calendar</button>
    </form>
  );
}

export async function BookingsAdmin() {
  const result = await readBookingRequests().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { requests, approval } = result.data;
  const pending = requests.filter((request) => request.status === "pending");
  const decided = requests.filter((request) => request.status !== "pending");
  return (
    <section className="admin-bookings" aria-labelledby="booking-requests-title">
      <h2 id="booking-requests-title">Booking Requests</h2>
      <p>Approving a request reserves the dates in Google Calendar. Reply to the requester by email.</p>
      {pending.length === 0 && <p>No pending requests.</p>}
      {approval && <p role="status" className="admin-status">An approval is in progress. If it was interrupted, retry that request first.</p>}
      {pending.map((request) => (
        <article key={request.id} className="admin-panel">
          <h3>{serviceLabel[request.service]}</h3>
          <p>{request.first}{request.last !== request.first && " through " + request.last} · {request.dogs} {request.dogs === 1 ? "dog" : "dogs"}</p>
          <p><a className="text-link" href={replyTo(request.email)}>{request.email}</a></p>
          <form action={decideBooking} className="actions">
            <input type="hidden" name="id" value={request.id} />
            <button className="button" type="submit" name="intent" value="approve" disabled={Boolean(approval && approval.id !== request.id)}>
              {approval?.id === request.id ? "Retry Approval" : "Approve Booking"}
            </button>
            {approval?.id === request.id
              ? <button className="admin-secondary" type="submit" name="intent" value="cancel">Resolve as Declined if No Calendar Event Remains</button>
              : <button className="admin-secondary" type="submit" name="intent" value="decline">Decline Request</button>}
          </form>
        </article>
      ))}
      {decided.length > 0 && (
        <details>
          <summary>Recent Decisions ({decided.length})</summary>
          <ul>
            {decided.map((request) => (
              <li key={request.id}>
                {request.first} · {serviceLabel[request.service]} · {request.email} · {request.status === "approved" ? "Approved" : "Declined"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
