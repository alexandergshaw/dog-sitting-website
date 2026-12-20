"use client";

import { useRef, useState } from "react";
import { bookingPhoneExample, formatBookingPhone } from "@/lib/booking-phone";
import { saveBookingPhone } from "./booking-actions";
import { bookingVoiceLink } from "./booking-voice-link";

export function BookingTextControls({ id, phone = "", anchor = false }: { id: string; phone?: string; anchor?: boolean }) {
  const selection = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState("");

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(phone);
      setFeedback("Number copied.");
    } catch {
      selection.current?.focus();
      selection.current?.select();
      setFeedback("Number selected. Copy it to use in Google Voice.");
    }
  }

  return <div id={anchor ? "customer-text" : undefined} className="booking-text-controls" tabIndex={anchor ? -1 : undefined}>
    {phone && <>
      <div className="booking-text-actions">
        <a className="text-link" href={bookingVoiceLink(phone)} target="_blank" rel="noopener noreferrer">
          Text Customer in Google Voice <span aria-hidden="true">↗</span>
        </a>
        <button type="button" className="admin-secondary" onClick={copyNumber}>Copy Number</button>
      </div>
      <label className="booking-text-number"><span className="sr-only">Customer mobile number</span>
        <input ref={selection} type="text" readOnly value={formatBookingPhone(phone)} /></label>
      <p className="admin-help">Texting them for the first time? Copy the number and paste it into a{" "}
        <a href={bookingVoiceLink()} target="_blank" rel="noopener noreferrer">new Google Voice message</a>.</p>
      <p className="admin-help" role="status">{feedback}</p>
    </>}
    <details>
      <summary>{phone ? "Edit Customer Mobile Number" : "Add Customer Mobile Number"}</summary>
      <form action={saveBookingPhone} className="admin-form">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="previousPhone" value={phone} />
        <label>Customer Mobile Number<input key={phone} name="customerPhone" type="tel" maxLength={32}
          placeholder={bookingPhoneExample} defaultValue={phone ? formatBookingPhone(phone) : undefined} /></label>
        {phone && <p className="admin-help">Clear the field and save to remove the number.</p>}
        <button type="submit" className="admin-secondary">Save Number</button>
      </form>
    </details>
  </div>;
}
