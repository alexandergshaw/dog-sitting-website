"use client";

import { useActionState } from "react";
import { requestBooking } from "@/app/request-actions";
import type { CareService } from "@/lib/availability";

const messages: Record<string, string> = {
  requested: "Alex and Sarah received your request. They’ll review your dates and reply by email.",
  invalid: "Check your stay length, contact details, and drop-off and pickup times.",
  "no-capacity": "The requested dates don’t currently show enough openings. Email us to check.",
  "queue-full": "We can’t accept another online request right now. Email us to ask about your dates.",
  unavailable: "The booking request couldn’t be saved. Try again or email us.",
};

const displayDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", weekday: "long", month: "long", day: "numeric",
});

export function BookingRequestForm({ day, service }: { day: string; service: CareService }) {
  const [state, action, pending] = useActionState(requestBooking, "");
  const label = service === "boarding" ? "Overnight Boarding" : "Doggy Daycare";
  return (
    <section className="booking-request" aria-labelledby="booking-request-title">
      <h3 id="booking-request-title">Request a Booking</h3>
      <p>{label} on {displayDate.format(new Date(day + "T00:00:00Z"))}</p>
      <form action={action} className="admin-form">
        <input name="service" value={service} type="hidden" />
        <input name="first" value={day} type="hidden" />
        <label>Dog Name<input name="dogName" maxLength={80} required /></label>
        <fieldset className="admin-counts">
          <legend>Stay Details</legend>
          <label>Stay Length ({service === "boarding" ? "Nights" : "Days"})
            <input name="duration" type="number" min={1} max={92} step={1} defaultValue={1} required />
          </label>
          <label>Dog Weight (lb)<input name="dogWeight" type="number" min={0.1} max={999.9} step={0.1} required /></label>
        </fieldset>
        <label>Is Your Dog Crate-Trained?
          <select name="crateTrained" defaultValue="" required>
            <option value="" disabled>Choose Yes or No</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
        <fieldset className="admin-counts">
          <legend>Omaha Time</legend>
          <label>Drop-Off Time<input name="dropoffTime" type="time" required /></label>
          <label>Pickup Time<input name="pickupTime" type="time" required /></label>
        </fieldset>
        <label>Your Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <button className="button" type="submit" disabled={pending}>{pending ? "Sending Request…" : "Request These Dates"}</button>
        {state && <p role="status">{messages[state]}</p>}
      </form>
    </section>
  );
}
