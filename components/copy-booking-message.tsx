"use client";

import { useRef, useState } from "react";

export function CopyBookingMessage({ message, label = "Message to Copy" }: { message: string; label?: string }) {
  const draft = useRef<HTMLTextAreaElement>(null);
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback("Message copied.");
    } catch {
      draft.current?.focus();
      draft.current?.select();
      setFeedback("The message is selected. Use your device’s Copy command.");
    }
  }
  return <div className="copy-booking-message">
    <label>{label}<textarea ref={draft} value={message} readOnly rows={3} /></label>
    <button type="button" className="text-link" onClick={copy}>Copy Message</button>
    <p role="status">{feedback}</p>
  </div>;
}
