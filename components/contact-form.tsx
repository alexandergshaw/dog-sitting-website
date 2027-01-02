"use client";

import { useState, type FormEvent } from "react";
import { contactEmail } from "@/lib/site";
import { DenIllustration } from "./den-illustration";

export function ContactForm() {
  const [error, setError] = useState("");

  function openDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = String(new FormData(event.currentTarget).get("message") ?? "").trim();
    if (!message) {
      setError("Enter a message to open your email draft.");
      return;
    }
    setError("");
    const subject = encodeURIComponent("Dog Care Availability");
    const body = encodeURIComponent(message.replace(/\r?\n/g, "\r\n"));
    window.location.assign(`mailto:${contactEmail}?subject=${subject}&body=${body}`);
  }

  return (
    <form className="contact-form" action={`mailto:${contactEmail}`} method="post" encType="text/plain" onSubmit={openDraft}>
      <label htmlFor="contact-message">Your Message</label>
      <DenIllustration scene="peek" />
      <textarea
        id="contact-message"
        name="message"
        required
        maxLength={1200}
        rows={5}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "message-help message-error" : "message-help"}
        onChange={() => { if (error) setError(""); }}
      />
      <p id="message-help">
        <span className="desktop-copy">Include your dates and your dog’s name. The button opens a draft in your email app.</span>
        <span className="mobile-copy">Include your dates and your dog’s name.</span>
      </p>
      {error && <p id="message-error" role="alert">{error}</p>}
      <button className="button" type="submit">Open Email Draft</button>
    </form>
  );
}
