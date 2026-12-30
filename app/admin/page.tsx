import type { Metadata } from "next";
import Link from "next/link";
import { SitePhoto } from "@/components/site-photo";
import { adminConfigured, adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured } from "@/lib/admin-store";
import { scheduleDate } from "@/lib/schedule-obligations";
import { datesInRange, omahaToday } from "@/lib/availability";
import { readBookingHours, readCalendar, readCalendarDefault, readPhotoLibrary } from "@/lib/site-content";
import { timeOptions } from "@/lib/booking-hours";
import { defaultPhotos, photoIsPublic, photoPlacements } from "@/lib/site-photos";
import { deletePhoto, saveBookingHours, saveCalendar, saveCalendarDefault, savePhotos, signIn, signOut } from "./actions";
import { CalendarFields } from "./calendar-fields";
import { PhotoUpload } from "./photo-upload";
import { CareCalendar } from "./schedule-panel";
import { BookingOperationsAdmin } from "./operations-panel";
import { AlertsAdmin, BookingsAdmin, GoogleCalendarAdmin } from "./booking-panels";
import { AppearanceAdmin, BrandAdmin, RatesAdmin, ReviewsAdmin, TypographyAdmin } from "./site-panels";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const notices: Record<string, string> = {
  "invalid-key": "That access key didn’t match. Copy it from your Vercel project settings.",
  signin: "Sign in to make changes.",
  storage: "The private store couldn’t be reached. Please try again.",
  "invalid-date": "Choose a date starting today. A capacity override can cover up to 366 days.",
  "invalid-count": "Enter whole numbers from 0 to 100 for total and booked slots.",
  "invalid-hours": "Use 15-minute increments. Each range must run from earliest to latest and allow pickup after drop-off for daycare.",
  conflict: "Someone saved a change after this page opened. Review the latest values and try again.",
  "invalid-photo": "Choose photos from the current library.",
  "invalid-upload": "Choose a still JPEG, PNG, or WebP and add a description.",
  "photo-limit": "The library holds up to 50 uploads. Remove a hidden upload to make room.",
  uploaded: "Photo uploaded. Choose where to display it below, then save your selections.",
  saved: "Changes saved.",
  "invalid-rates": "Enter a price between 0 and 9999.99 or select Ask for a Quote for each service.",
  "invalid-review": "Enter a reviewer name, review text, and a valid HTTPS source link if you have one.",
  "review-limit": "Remove a review before adding another.",
  "invalid-appearance": "Choose a valid color and corner radius, and include every homepage section.",
  "invalid-brand-upload": "Choose a still JPEG, PNG, or WebP file up to 3 MB.",
  "invalid-typography": "Choose a text block and enter a valid font size from 12 to 110 pixels.",
  removed: "Photo removed from the library.",
  "invalid-google": "Enter valid Google Calendar IDs and short matching text.",
  "google-error": "Google Calendar could not be verified. Check the calendar IDs and sharing permissions.",
  "google-saved": "The Google calendars were verified and saved.",
  approved: "Booking approved and recorded in Google Calendar.",
  "visits-reopened": "Google Calendar removed the event. All dates are pending again. Review the visits before sending.",
  "visits-saved": "Daycare decisions saved.",
  "invalid-visits": "Review these dates individually in the Care Calendar.",
  declined: "Booking request declined.",
  missing: "That booking request is no longer pending.",
  "connect-google": "Connect the website booking calendar before approving requests.",
  "no-capacity": "There are no longer enough verified slots for these dates.",
  approving: "An approval is already in progress. Retry the highlighted request after a minute.",
  "booking-error": "The booking outcome could not be verified. Retry the same request after a minute.",
  "booking-change-error": "The booking update could not be verified. Retry the same update after a minute.",
  "booking-rescheduled": "Drop-off and pickup windows updated in Google Calendar.",
  "booking-cancelled": "Booking cancelled and removed from Google Calendar.",
  "visit-moved": "This daycare visit and both handoff windows were updated in Google Calendar.",
  "visit-skipped": "This daycare visit and both handoff windows were skipped in Google Calendar.",
  "visit-unchanged": "The visit already uses these times.",
  "visit-changed": "This visit has changed. Refresh the Care Calendar or retry its pending sync.",
  "visit-sync-error": "This visit’s Google Calendar update could not be verified. Check the visit and retry any pending sync.",
  "visit-overlap": "This series already has a visit on the selected date.",
  "visit-elapsed": "Choose a visit and drop-off time that are still upcoming.",
  "visit-series-times": "Use the Care Calendar to adjust visit times in a series with individual changes.",
  "invalid-confirmation-note": "Use up to 500 characters for your note to the customer.",
  "invalid-payment-total": "Enter a dollar amount with up to two decimal places, or leave it blank for follow-up.",
  "invalid-handoff": "Choose valid Omaha drop-off and pickup times. Pickup must be after drop-off.",
  "gmail-unavailable": "The Gmail calendar preview pilot isn’t configured.",
  "gmail-test-first": "Send the inbox preview first and verify that Gmail shows the live panel.",
  "gmail-sent": "The email provider accepted the Gmail pilot message.",
  "gmail-already-sent": "The email provider already accepted this pilot message.",
  "gmail-delivery-unconfirmed": "Delivery couldn’t be confirmed. Check the target inbox before trying again.",
  "invalid-alerts": "Enter a valid address or international phone number for each selected channel, and a lead time from 1 to 43,200 minutes.",
  "elapsed-dropoff": "The requested drop-off time has passed.",
  "calendar-busy": "A calendar change or booking approval is in progress. Try again shortly.",
  "calendar-has-bookings": "Keep using the current website calendar while it has upcoming approved bookings.",
  "calendar-cancelled": "No active Google Calendar event remains. The request was declined.",
  "calendar-changed": "The Google Calendar event changed during approval. Restore its original dates or cancel it in Google Calendar, then retry here.",
  "calendar-event-remains": "The booking still has an active Google Calendar event. Cancel it there first, or retry approval to confirm it here.",
  "calendar-access": "The event couldn’t be verified. Check write access to the website booking calendar, then retry this request.",
  "drive-saved": "Drive assignment saved.",
  "obligation-saved": "Obligation saved.",
  "obligation-removed": "Obligation removed.",
  "obligation-invalid": "Enter a title, a date within the schedule, and valid Omaha times. An end time requires a start time.",
  "obligation-conflict": "This obligation changed in another tab. Review the latest schedule and try again.",
  "obligation-error": "The private schedule couldn’t be saved. Try again in a moment.",
  "phone-saved": "Customer mobile number saved.",
  "phone-invalid": "Enter a 10-digit mobile number, or leave it blank.",
  "phone-conflict": "The customer’s number changed in another tab. Check the current number and try again.",
  "phone-error": "The customer’s number could not be saved. Try again.",
  "drive-error": "The drive assignment couldn’t be saved. Try again.",
  "invalid-drive": "Choose a handoff on the schedule to mark a drive.",
  "owner-test-unavailable": "Connect the provider and save an owner destination before sending a test.",
  "owner-test-recent": "A test was attempted recently. Check its status before sending another.",
  "owner-test-accepted": "The provider accepted the owner test. Check the recipient’s inbox or phone to confirm.",
  "owner-test-check": "The test could not be confirmed. Check the delivery status before sending another.",
};

const placementLabels = { hero: "Homepage Hero", george: "George", milo: "Milo" } as const;

async function BookingHoursSettings({ date }: { date?: string }) {
  const current = await readBookingHours().catch(() => null);
  if (!current) return <p role="status">{notices.storage}</p>;
  return (
    <form key={current.revision} action={saveBookingHours} className="admin-form">
      <input type="hidden" name="revision" value={current.revision} />
      {date && <input type="hidden" name="date" value={date} />}
      <p>Omaha time for new daycare and boarding requests every day. Existing bookings keep their times.</p>
      <div className="admin-hours">
        {(["dropoff", "pickup"] as const).map(kind => (
          <fieldset key={kind} className="admin-counts">
            <legend>{kind === "dropoff" ? "Drop-Off" : "Pickup"}</legend>
            {(["Start", "End"] as const).map(edge => {
              const name = `${kind}${edge}` as const;
              return <label key={name}>{edge === "Start" ? "Earliest" : "Latest"}
                <select name={name} defaultValue={current.data[name]} required>
                  {timeOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>;
            })}
          </fieldset>
        ))}
      </div>
      <p className="admin-help">Guests can select the earliest and latest times. Calendar windows still extend 30 minutes before and after each time.</p>
      <button className="button" type="submit">Save Hours</button>
    </form>
  );
}

async function CapacitySettings({ date, notice }: { date: string; notice?: string }) {
  const today = omahaToday();
  const selected = datesInRange(date, date, today).length ? date : today;
  const [result, defaults] = await Promise.all([readCalendar(), readCalendarDefault()]).catch(() => []);
  if (!result || !defaults) return <p role="status">{notices.storage}</p>;
  const plan = result.data[selected];
  const upcoming = Object.entries(result.data).filter(([day]) => day >= today).sort(([a], [b]) => a.localeCompare(b));
  return (
    <>
      {notice && <p role="status" className="admin-status">{notice}</p>}
      <form id="edit-day-capacity" action={saveCalendar} className="admin-form">
        <input type="hidden" name="revision" value={result.revision} />
        <input type="hidden" name="date" value={selected} />
        <h2>Capacity for <time dateTime={selected}>{selected}</time></h2>
        <p>{plan ? "Slot counts are saved for this date." : defaults.data ?
          "This date uses your daily default." : "No slot counts are set for this date."}</p>
        <CalendarFields key={selected + result.revision + defaults.revision} plan={plan ?? defaults.data ?? undefined} />
        <p className="admin-help">When Google Calendar is connected, enter only booked slots kept outside Google Calendar.</p>
        <label>Apply Through (Optional)<input type="date" name="end" min={selected} /></label>
        <p className="admin-help">A date range replaces the slot counts for every day in the range. Leave it blank to change one day.</p>
        <div className="actions">
          <button className="button" type="submit" name="intent" value="save">Save Availability</button>
          {plan && <button className="admin-secondary" type="submit" name="intent" value="clear" formNoValidate>
            {defaults.data ? "Use Daily Default" : "Clear Availability"}
          </button>}
        </div>
      </form>
      <form action={saveCalendarDefault} className="admin-form" aria-labelledby="calendar-default-title">
        <h2 id="calendar-default-title">Default Daily Capacity</h2>
        <input type="hidden" name="date" value={selected} />
        <input type="hidden" name="revision" value={defaults.revision} />
        <p>Applies every day unless you set a date-specific limit. Calendar bookings use these spots automatically.</p>
        <CalendarFields key={defaults.revision} plan={defaults.data ?? undefined} capacityOnly />
        <div className="actions">
          <button className="button" type="submit" name="intent" value="save">Save Daily Capacity</button>
          {defaults.data && <button className="admin-secondary" type="submit" name="intent" value="clear" formNoValidate>Remove Daily Default</button>}
        </div>
      </form>
      {upcoming.length > 0 && (
        <details className="admin-dates">
          <summary>Dates With Saved Counts ({upcoming.length})</summary>
          <ul>
            {upcoming.map(([day]) => (
              <li key={day}><Link href={"/admin?section=calendar&edit=capacity&date=" + day + "#edit-day-capacity"}><time dateTime={day}>{day}</time></Link></li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

async function PhotosAdmin() {
  const result = await readPhotoLibrary().catch(() => null);
  if (!result) return <p role="status">{notices.storage}</p>;
  const { selected, uploaded } = result.data;
  const photos = [...defaultPhotos, ...uploaded];
  const hiddenUploads = uploaded.filter(({ id }) => !photoIsPublic(id, selected));
  return (
    <>
      <section className="admin-panel" aria-labelledby="upload-title">
        <h2 id="upload-title">Upload a Photo</h2>
        <p>Choose a JPEG, PNG, or WebP photo, then select where it should appear.</p>
        <PhotoUpload revision={result.revision} />
      </section>
      <form action={savePhotos} className="admin-form">
        <input type="hidden" name="revision" value={result.revision} />
        <h2>Photo Placement</h2>
        {photoPlacements.map((placement) => (
          <label key={placement}>{placementLabels[placement]}
            <select name={placement} defaultValue={selected[placement]}>
              <option value="">Hide Photo</option>
              {photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.alt}</option>)}
            </select>
          </label>
        ))}
        <fieldset>
          <legend>Guest Gallery</legend>
          <ul className="admin-photo-grid">
            {photos.map((photo) => (
              <li key={photo.id}>
                <div className="admin-thumbnail"><SitePhoto photo={photo} fill sizes="180px" /></div>
                <label className="admin-photo-choice">
                  <input type="checkbox" name="gallery" value={photo.id} defaultChecked={selected.gallery.includes(photo.id)} />
                  <span>{photo.alt}</span>
                </label>
                <small>{photoIsPublic(photo.id, selected) ? "Visible on the site" : "Hidden"}</small>
              </li>
            ))}
          </ul>
        </fieldset>
        <button className="button" type="submit">Save Photo Selections</button>
      </form>
      {hiddenUploads.length > 0 && (
        <form action={deletePhoto} className="admin-form">
          <input type="hidden" name="revision" value={result.revision} />
          <label>Remove a Hidden Upload
            <select name="id" defaultValue="" required>
              <option value="" disabled>Choose a Photo</option>
              {hiddenUploads.map((photo) => <option key={photo.id} value={photo.id}>{photo.alt}</option>)}
            </select>
          </label>
          <button type="submit" className="admin-secondary">Remove From Library</button>
        </form>
      )}
    </>
  );
}

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ section?: string; date?: string; status?: string; review?: string; request?: string; ref?: string; edit?: string; focus?: string }>;
}) {
  const query = await searchParams;
  const tabs = { calendar: "Calendar", bookings: "Bookings", operations: "Operations", photos: "Photos",
    rates: "Rates", reviews: "Reviews", appearance: "Appearance", brand: "Site Icons", typography: "Text Styles",
    alerts: "Alerts" } as const;
  const active = typeof query.section === "string" && Object.hasOwn(tabs, query.section) ? query.section : "calendar";
  const date = typeof query.date === "string" ? query.date : undefined;
  const calendarEdit = query.section === "google" ? "sources" : query.edit;
  const agendaNotice = active === "calendar" && date && scheduleDate(date, omahaToday()) &&
    (query.focus === "day" || query.section === "schedule");
  const notice = typeof query.status === "string" && Object.hasOwn(notices, query.status) ? notices[query.status] : "";
  const calendarSettingsNotice = active === "calendar" && (calendarEdit === "capacity" || calendarEdit === "hours" || calendarEdit === "sources");
  const signedIn = await adminSignedIn();
  const requestId = active === "bookings" && typeof query.request === "string" &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(query.request) ? query.request : undefined;
  return (
    <main id="main" tabIndex={-1} className="site-wrap admin-layout">
      <div className="admin-heading">
        <h1>Omaha Dog Den Admin</h1>
        {signedIn && <form action={signOut}><button className="admin-secondary" type="submit">Sign Out</button></form>}
      </div>
      {notice && !(signedIn && (agendaNotice || calendarSettingsNotice)) &&
        <p role="status" className="admin-status">{notice}</p>}
      {!signedIn ? (
        adminConfigured() ? (
          <form action={signIn} className="admin-form">
            {requestId && <input type="hidden" name="request" value={requestId} />}
            <label>Admin Access Key
              <input type="password" name="accessKey" autoComplete="current-password" maxLength={43} required />
            </label>
            <button className="button" type="submit">Sign In</button>
          </form>
        ) : <p>Admin sign-in is currently unavailable.</p>
      ) : !storageConfigured() ? <p>{notices.storage}</p> : (
        <>
          <nav aria-label="Admin Sections" className="admin-tabs">
            {Object.entries(tabs).map(([section, label]) => (
              <Link key={section} href={"/admin?section=" + section} aria-current={active === section ? "page" : undefined}>{label}</Link>
            ))}
          </nav>
          {active === "operations" && <BookingOperationsAdmin />}
          {active === "calendar" && <CareCalendar date={date} reviewId={typeof query.review === "string" ? query.review : undefined} notice={agendaNotice ? notice : undefined}
            capacity={<details id="capacity-settings" className="calendar-settings" open={calendarEdit === "capacity"}>
              <summary>Capacity Settings</summary>
              <CapacitySettings date={date ?? omahaToday()} notice={calendarEdit === "capacity" ? notice : undefined} />
            </details>}
            hours={<details id="booking-hours" className="calendar-settings" open={calendarEdit === "hours"}>
              <summary>Drop-Off and Pickup Hours</summary>
              {calendarEdit === "hours" && notice && <p role="status" className="admin-status">{notice}</p>}
              <BookingHoursSettings date={date} />
            </details>}
            sources={<details id="calendar-sources" className="calendar-settings" open={calendarEdit === "sources"}>
              <summary>Google Calendar and Rover Connection</summary>
              {calendarEdit === "sources" && notice && <p role="status" className="admin-status">{notice}</p>}
              <GoogleCalendarAdmin date={date} />
            </details>} />}
          {active === "photos" && <PhotosAdmin />}
          {active === "bookings" && <BookingsAdmin requestId={requestId}
            reference={typeof query.ref === "string" ? query.ref.slice(0, 16) : undefined} />}
          {active === "rates" && <RatesAdmin />}
          {active === "reviews" && <ReviewsAdmin />}
          {active === "appearance" && <AppearanceAdmin />}
          {active === "brand" && <BrandAdmin />}
          {active === "typography" && <TypographyAdmin />}
          {active === "alerts" && <AlertsAdmin />}
        </>
      )}
    </main>
  );
}
