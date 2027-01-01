import Link from "next/link";
import { visitDecisionBlocks } from "@/lib/visit-decisions";
import { awaitingVisits, ReplyStatus, visitHref } from "./visit-review";
import { CopyBookingMessage } from "@/components/copy-booking-message";
import { availabilityCopy, bookingAvailability } from "@/lib/booking-availability";
import { siteAvailability } from "@/lib/site-content";
import { readRates } from "@/lib/site-editor";
import { dollarAmount, suggestedTotal } from "@/lib/booking-payment";
import { readBookingRequests, type BookingRequest } from "@/lib/booking-requests";
import { bookingChannelLabel, bookingReference } from "@/lib/booking-channels";
import { bookingDogNames, bookingDogs, confirmationHandoff, describeLocalTime } from "@/lib/booking-details";
import { serviceLabel } from "@/lib/google-bookings";
import { bookingDateWithYear, bookingHasFuture, omahaToday, recurringWeekdayNames, type BookingStay } from "@/lib/availability";
import { configuredChannels, readAlertSettings } from "@/lib/owner-alerts";
import { gmailPilotConfigured, readGmailPilotRuns } from "@/lib/gmail-booking-pilot";
import { googleServiceEmail, readGoogleSettings } from "@/lib/google-calendar";
import { decideBooking, saveGoogleCalendar, saveOwnerAlerts, sendGmailPreviewSample } from "./booking-actions";

import { BookingChangeControls } from "./booking-change-controls";
import { BookingTextControls } from "./booking-text-controls";
import { bookingVoiceInbox } from "./booking-voice-link";
import { EditCapacityLink } from "./boarding-timeline";

function BookingReferenceSearch({ reference }: { reference?: string }) {
  return <form action="/admin" method="get" className="admin-form">
    <input type="hidden" name="section" value="bookings" />
    <label>Booking Reference<input name="ref" maxLength={16} placeholder="ODD-…" defaultValue={reference} required /></label>
    <button className="admin-secondary" type="submit">Find Request</button>
  </form>;
}

function BookingChannel({ request }: { request: BookingRequest }) {
  return <p className="admin-help">
    Reference <strong>{bookingReference(request.id)}</strong> · Requested by {bookingChannelLabel[request.channel ?? "website"]}
  </p>;
}

function BookingDecisionFollowUp({ request }: { request: BookingRequest }) {
  if (request.status === "pending") return null;
  const email = request.confirmationEmail;
  const approved = request.status === "approved";
  const reply = request.status === "declined" ?
    "We couldn’t accept your Omaha Dog Den request " + bookingReference(request.id) + "." :
    "Your Omaha Dog Den booking " + bookingReference(request.id) + (approved ? " is confirmed." : " has been cancelled.");
  const note = approved ? email?.sentAt ? " Your handoff and calendar details were emailed." : " We’ll email your handoff and calendar details." :
    " If you’d like to request different dates, let us know.";
  const channel = request.channel;
  const decision = request.review && (!email?.change || email.change === "declined") ?
    visitDecisionBlocks(request.review).map(block => [block.heading, ...block.lines].join("\n")).join("\n\n") : "";
  return <>
    {decision && <p><Link className="text-link" href={visitHref(request.id, request.first)}>View Visit Decisions</Link></p>}
    {email && <p className="admin-help">{email.sentAt ? "Decision email accepted by the email provider." : "Decision email delivery is unconfirmed."}</p>}
    {(channel === "text" || channel === "nextdoor") && <details>
      <summary>Reply {channel === "text" ? "by Text" : "on Nextdoor"}</summary>
      <CopyBookingMessage message={decision ? "Omaha Dog Den · " + bookingReference(request.id) + "\n" + decision : reply + note} label="Decision Message to Copy" />
      {channel === "text" && !request.customerPhone &&
        <a className="text-link" href={bookingVoiceInbox()} target="_blank" rel="noopener noreferrer">Open Google Voice Inbox</a>}
      {channel === "nextdoor" && <a className="text-link" href="https://nextdoor.com/inbox"
        target="_blank" rel="noopener noreferrer">Open Nextdoor Inbox</a>}
    </details>}
  </>;
}

function replyTo(email: string) {
  const separator = email.lastIndexOf("@");
  return "mailto:" + encodeURIComponent(email.slice(0, separator)) + "@" + encodeURIComponent(email.slice(separator + 1));
}

function dateReply(request: BookingRequest) {
  const subject = "Omaha Dog Den · " + bookingReference(request.id);
  const body = "Thanks for your request! I’m checking my schedule. Do you have any flexibility on dates?";
  return replyTo(request.email) + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}

function BookingDateSummary({ booking }: { booking: BookingStay }) {
  if (booking.visits) return (
    <details className="booking-visit-list" open>
      <summary>{booking.ongoing ? "Never Ends · " + recurringWeekdayNames(booking.ongoing) : booking.visits.length === 1 ? "1 Daycare Visit" : booking.visits.length + " Weekly Daycare Visits"}</summary>
      {booking.ongoing && <p>Approval checks one year of calendar availability and later website commitments and capacity overrides. The schedule repeats until cancelled.</p>}
      <p>{booking.visits.map(bookingDateWithYear).join(" · ")}</p>
    </details>
  );
  return <p>{booking.first}{booking.last !== booking.first && " through " + booking.last}</p>;
}

export async function GoogleCalendarAdmin({ date }: { date?: string }) {
  const email = googleServiceEmail();
  if (!email) return <p>Google Calendar hasn’t been connected. Add the dedicated service account in the Vercel project settings to continue.</p>;
  const result = await readGoogleSettings().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { data: settings, revision } = result;
  return (
    <form action={saveGoogleCalendar} className="admin-form">
      <h2>Google Calendar Connection</h2>
      {date && <input type="hidden" name="date" value={date} />}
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
        <p className="admin-help">Enable this only if your synced bookings without a dog count are for one dog. Guests can still request any date. Resolve unclear counts before approval.</p>
      </fieldset>
      <button className="button" type="submit">Test and Save Google Calendar</button>
    </form>
  );
}

export async function AlertsAdmin() {
  const result = await readAlertSettings().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { data: settings, revision } = result;
  const channels = configuredChannels({ ...settings, email: true, text: true });
  const pilot = gmailPilotConfigured() ? await readGmailPilotRuns().catch(() => null) : null;
  return (<>
    <form key={revision} action={saveOwnerAlerts} className="admin-form">
      <h2>Owner Booking Alerts</h2>
      <input type="hidden" name="revision" value={revision} />
      <fieldset className="admin-form">
        <legend>Delivery</legend>
        <label className="admin-inline-check">
          <input name="emailAlerts" type="checkbox" defaultChecked={settings.email} /> Email Alerts
        </label>
        <label>Owner Email Address<input name="emailTo" type="email" maxLength={254} defaultValue={settings.emailTo} /></label>
        {!channels.includes("email") && <p className="admin-help">Email delivery needs a verified sender and email provider connection.</p>}
        <label className="admin-inline-check">
          <input name="textAlerts" type="checkbox" defaultChecked={settings.text} /> Text Alerts
        </label>
        <label>Owner Mobile Number<input name="phone" type="tel" maxLength={16} defaultValue={settings.phone}
          placeholder="+14025550100" /></label>
        {!channels.includes("text") && <p className="admin-help">Text delivery needs a messaging provider connection.</p>}
      </fieldset>
      <label>Minutes Before Drop-Off
        <input type="number" name="leadMinutes" min={1} max={43200} step={1} defaultValue={settings.leadMinutes} required />
      </label>
      <label className="admin-inline-check">
        <input name="briefing" type="checkbox" defaultChecked={settings.briefing !== false} /> Email a Daily Briefing During the 7 AM Omaha Hour
      </label>
      <p className="admin-help">The briefing goes to the saved owner email address. Quiet days are skipped.</p>
      <Link className="text-link" href="/admin?section=operations#operations-delivery">View Scheduler and Test Delivery</Link>
      {!process.env.DOG_DEN_ALERT_JOB_SECRET && <p className="admin-help">Automatic reminders need a scheduled alert job.</p>}
      <button className="button" type="submit">Save Owner Alerts</button>
    </form>
    {pilot && <section className="admin-panel" aria-labelledby="gmail-pilot-title">
      <h2 id="gmail-pilot-title">Gmail Live Calendar Pilot</h2>
      <p>Send a fictional booking to your inbox. Verify that Gmail shows the live panel before submitting the registration sample to Google.</p>
      <form action={sendGmailPreviewSample} className="actions">
        <button className="button" type="submit" name="destination" value="inbox" disabled={pilot.data.inbox?.accepted}>
          Send Inbox Preview
        </button>
      </form>
      {pilot.data.inbox?.accepted && !pilot.data.google?.accepted && (
        <form action={sendGmailPreviewSample} className="admin-form">
          <label className="admin-inline-check"><input type="checkbox" name="previewRendered" required />
            I verified that Gmail showed the live availability panel.
          </label>
          <button className="button" type="submit" name="destination" value="google">Send Registration Sample to Google</button>
        </form>
      )}
    </section>}
  </>);
}

async function readBookingReviewAvailability(request: BookingRequest, today: string) {
  const current = await siteAvailability(today, true, request).catch(() => null);
  return current?.canRequest ? bookingAvailability(request, today, current.slots, Date.now()) : null;
}

export async function BookingsAdmin({ requestId: initialId, reference }: { requestId?: string; reference?: string }) {
  const result = await readBookingRequests().catch(() => null);
  if (!result) return <p role="status">The private store couldn’t be reached. Please try again.</p>;
  const { requests, approval, change } = result.data;
  const matches = reference ? requests.filter(request => bookingReference(request.id) === reference.trim().toUpperCase()) : [];
  const requestId = initialId ?? (matches.length === 1 ? matches[0].id : undefined);
  const today = omahaToday();
  const selected = requests.find(request => request.id === requestId);
  const pending = requests.filter(request => request.status === "pending" && (!requestId || request.id === requestId));
  const rates = pending.length ? await readRates().then(result => result.data).catch(() => null) : null;
  const snapshot = selected?.status === "pending" ? await readBookingReviewAvailability(selected, today) : null;
  const calendar = selected && availabilityCopy(snapshot, selected.dogs, selected.includeDateYear);
  const needsReview = !snapshot || calendar?.rows.some(row => row.reviewDate);
  const upcoming = requests.filter(request => request.status === "approved" && (!requestId || request.id === requestId) && (bookingHasFuture(request, today) || change?.id === request.id));
  const decided = requests.filter(request => request.status === "reviewed" || request.status === "declined" || request.status === "cancelled" ||
    request.status === "approved" && !upcoming.includes(request));
  return (
    <section className="admin-bookings" aria-labelledby="booking-requests-title">
      <h2 id="booking-requests-title">Booking Requests</h2>
      <p>Approval reserves the stay in Google Calendar and emails the customer their handoffs. Declining emails the decision.</p>
      {!requestId && <BookingReferenceSearch reference={reference} />}
      {reference && !requestId && <p role="status">{matches.length > 1 ? "More than one request matches that reference." : "No request matches that reference."}</p>}
      {requestId && <p><Link className="text-link" href="/admin?section=bookings">View All Bookings</Link></p>}
      {requestId && !selected && <p>This request is no longer in the booking queue.</p>}
      {selected && selected.status !== "pending" && <p>This request is {selected.status}.</p>}
      {!requestId && pending.length === 0 && <p>No pending requests.</p>}
      {approval && <p role="status" className="admin-status">An approval is in progress. If it was interrupted, retry that request first.</p>}
      {change && <p role="status" className="admin-status">A booking update is in progress. If it was interrupted, retry that update first.</p>}
      {pending.map((request) => (
        <article key={request.id} className="admin-panel">
          <h3>{request.details ? bookingDogNames(request.details) + " · " : ""}{serviceLabel[request.service]}</h3>
          <BookingChannel request={request} />
          <BookingDateSummary booking={request} />
          <p>{request.dogs} {request.dogs === 1 ? "dog" : "dogs"}</p>
          <p><a className="text-link" href={replyTo(request.email)}>{request.email}</a></p>
          <BookingTextControls key={request.customerPhone} id={request.id} phone={request.customerPhone} anchor={Boolean(requestId)} />
          {request.details && <dl className="admin-booking-details">
            {bookingDogs(request.details).map((dog, index) => (
              <div key={index}><dt>{dog.dogName}</dt><dd>{dog.weight} lb · Crate-Trained {dog.crateTrained ? "Yes" : "No"}
                {dog.age && " · Age: " + dog.age}{dog.breed && " · Breed: " + dog.breed}</dd></div>
            ))}
            <div><dt>Drop-Off</dt><dd>{describeLocalTime(request.details.dropoff)} Omaha time</dd></div>
            <div><dt>Pickup</dt><dd>{describeLocalTime(request.details.pickup)} Omaha time</dd></div>
            <div><dt>Request Email</dt><dd>{request.ownerNotifiedAt ? "Sent to the owner" :
              request.requestEmail ? "Waiting for delivery confirmation" : "Saved in this queue"}</dd></div>
          </dl>}
          {calendar ? (
            <section aria-label="Current Availability">
              <h4>Current Availability</h4>
              <p>{snapshot ? calendar.caption : request.first < today ? "The requested start date has passed." : <>
                Availability couldn’t be verified. Refresh to retry or{" "}
                <Link className="text-link" href="/admin?section=calendar&edit=sources#calendar-sources">check the calendar connection</Link>.
              </>}</p>
              {calendar.rows.length > 0 && <ul className="admin-availability-rows">
                {calendar.rows.map(row => <li key={row.dates}>
                  <strong>{row.dates}</strong> · {row.spots} · {row.reviewDate
                    ? <><strong>{row.fit}</strong> · <EditCapacityLink date={row.reviewDate} /></>
                    : row.fit}
                </li>)}
              </ul>}
              {needsReview && <div className="admin-status">
                Request pending. <a className="text-link" href={dateReply(request)}>Email About Dates</a>
              </div>}
            </section>
          ) : <p><Link className="text-link" href={"/admin?section=bookings&request=" + request.id}>Review Live Availability</Link></p>}
          {awaitingVisits(request) && <p><Link className="text-link" href={visitHref(request.id, request.first)}>
            Review Visits in Care Calendar</Link><ReplyStatus request={request} /></p>}
          {!request.offers && request.visits?.length !== 1 && !(approval?.id === request.id && approval.review) &&
          <form action={decideBooking} className="admin-form">
            {request.details && (!approval || approval.id === request.id) && <details>
              <summary>Preview Customer Confirmation</summary>
              <p><strong>Booking Confirmed for {bookingDogNames(request.details)}</strong></p>
              {request.visits && <p>The same times apply to each visit.</p>}
              {([["Drop-off", request.details.dropoff], ["Pickup", request.details.pickup]] as const).map(([label, time]) => {
                const { date, scheduled, window } = confirmationHandoff(time);
                return <p key={label}>{label} · {!request.visits && bookingDateWithYear(date) + " · "}<strong>{scheduled}</strong>
                  <br />Window · {window}</p>;
              })}
              <p>The email includes an Add to Calendar button and a reply address.</p>
              {approval?.id === request.id && approval.note && <p>{approval.note}</p>}
            </details>}
            {request.details && (!approval || approval.id === request.id) && (
              <label>{request.ongoing ? "Weekly Total" : "Booking Total"} ($)
                <input name="paymentTotal" inputMode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,2})?"
                  title="Enter a dollar amount like 40.50" placeholder="Quote later"
                  readOnly={approval?.id === request.id}
                  defaultValue={dollarAmount(approval ? approval.totalCents : suggestedTotal(request, rates))} />
                <span className="admin-help">{approval ? "The original total is saved for this retry." :
                  "Approval includes a Pay with Venmo button. Leave blank to quote later or enter 0 for free care."}</span>
              </label>
            )}
            {approval?.id !== request.id &&
              <label>Personal Note (Optional)<textarea name="confirmationNote" rows={3} maxLength={500} /></label>}
            <input type="hidden" name="id" value={request.id} />
            <button className="button" type="submit" name="intent" value="approve" disabled={Boolean(change || (approval && approval.id !== request.id))}>
              {approval?.id === request.id ? "Retry Approval" : "Approve Booking & Send Confirmation"}
            </button>
            {approval?.id === request.id
              ? <button className="admin-secondary" type="submit" name="intent" value="cancel">Resolve as Declined if No Calendar Event Remains</button>
              : <button className="admin-secondary" type="submit" name="intent" value="decline" formNoValidate>Decline &amp; Email Customer</button>}
          </form>}
        </article>
      ))}
      {upcoming.length > 0 && <section aria-labelledby="approved-bookings-title">
        <h3 id="approved-bookings-title">Upcoming Approved Bookings</h3>
        {upcoming.map(request => (
          <article className="admin-panel" key={request.id}>
            <h3>{request.details ? bookingDogNames(request.details) : serviceLabel[request.service]}</h3>
            <BookingChannel request={request} />
            <p>{serviceLabel[request.service]}</p>
            <BookingDateSummary booking={request} />
            <p><a className="text-link" href={replyTo(request.email)}>{request.email}</a></p>
            <BookingTextControls key={request.customerPhone} id={request.id} phone={request.customerPhone} anchor={Boolean(requestId)} />
            <BookingDecisionFollowUp request={request} />
            {request.details && <p><a className="text-link" href={"/api/booking-calendar/" + request.id} download>
              Download Calendar File for Email
            </a></p>}
            {(request.visits ? request.alerts?.slice(-2) :
              request.alerts?.filter(alert => alert.key.endsWith(":" + request.details?.dropoff)))?.map(alert => (
              <p className="admin-help" key={alert.key}>
                {alert.key.startsWith("email:") ? "Email reminder: " : "Text reminder: "}
                {alert.state === "sent" ? "Accepted by provider." : alert.state === "failed" ? "Rejected by provider." :
                  alert.state === "retry" ? "Waiting to retry." : "Delivery unconfirmed."}
              </p>
            ))}
            <BookingChangeControls request={request} change={change} approval={approval} />
          </article>
        ))}
      </section>}
      {selected && decided.includes(selected) && <article className="admin-panel">
        <h3>{selected.details ? bookingDogNames(selected.details) : serviceLabel[selected.service]}</h3>
        <BookingChannel request={selected} />
        <BookingDateSummary booking={selected} />
        <p><a className="text-link" href={replyTo(selected.email)}>{selected.email}</a></p>
        <BookingTextControls key={selected.customerPhone} id={selected.id} phone={selected.customerPhone} anchor />
        <BookingDecisionFollowUp request={selected} />
      </article>}
      {!requestId && decided.length > 0 && (
        <details>
          <summary>Recent Decisions ({decided.length})</summary>
          <ul>
            {decided.map((request) => (
              <li key={request.id}>
                <Link className="text-link" href={"/admin?section=bookings&request=" + request.id}>
                  {request.first} · {serviceLabel[request.service]} · {request.email}
                </Link> · {request.status === "approved" ? "Approved" :
                  request.status === "cancelled" ? "Cancelled" : request.status === "reviewed" ? "Reviewed" : "Declined"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
