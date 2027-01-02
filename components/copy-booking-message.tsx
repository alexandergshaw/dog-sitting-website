"use client";

import { useRef, useState } from "react";
import { BookingIcon } from "./booking-icon";
import { respond } from "./interaction-motion";

export function CopyBookingMessage({ message, label = "Message to Copy", showPaw = false }: {
  message: string; label?: string; showPaw?: boolean;
}) {
  const draft = useRef<HTMLTextAreaElement>(null);
  const paw = useRef<HTMLSpanElement>(null);
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Message copied.");
    } catch {
      draft.current?.focus();
      draft.current?.select();
      setFeedback("The message is selected. Use your device’s Copy command.");
      return;
    }
    if (paw.current && !document.hidden) respond(paw.current, "stamp");
  }
  return <div className="copy-booking-message">
    <label>{label}<textarea ref={draft} value={message} readOnly rows={3} /></label>
    <button type="button" className="text-link" onClick={copy}>Copy Message
      {showPaw && <span className="copy-paw" aria-hidden="true" ref={paw}><BookingIcon name="paw" /></span>}
    </button>
    <p role="status">{feedback}</p>
  </div>;
}
