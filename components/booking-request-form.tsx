"use client";

import { useActionState } from "react";
import { requestBooking } from "@/app/request-actions";
import { lastPublicDay, maxCapacity } from "@/lib/availability";

const messages: Record<string, string> = {
  requested: "Alex and Sarah received your request. They’ll review your dates and reply by email.",
  invalid: "Check your dates, number of dogs, and email address.",
  "no-capacity": "The requested dates don’t currently show enough openings. Email us to check.",
  "queue-full": "We can’t accept another online request right now. Email us to ask about your dates.",
  unavailable: "The booking request couldn’t be saved. Try again or email us.",
};

export function BookingRequestForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(requestBooking, "");
  const through = lastPublicDay(today);
  return (
    <details className="booking-request">
      <summary>Request a Booking</summary>
      <form action={action} className="admin-form">
        <label>Service
          <select required name="service" defaultValue="boarding">
            <option value="boarding">Overnight Boarding</option>
            <option value="daycare">Daycare</option>
          </select>
        </label>
        <fieldset className="admin-counts">
          <legend>Care Dates</legend>
          <label>First Day<input name="first" type="date" min={today} max={through} required /></label>
          <label>Last Day of Care (Optional)<input name="last" type="date" min={today} max={through} /></label>
        </fieldset>
        <p className="admin-help">For a one-day request, leave Last Day blank.</p>
        <label>Number of Dogs<input name="dogs" type="number" min={1} max={maxCapacity} step={1} defaultValue={1} required /></label>
        <label>Your Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <div className="sr-only" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <button className="button" type="submit" disabled={pending}>{pending ? "Sending Request…" : "Request These Dates"}</button>
        {state && <p role="status">{messages[state]}</p>}
      </form>
    </details>
  );
}
