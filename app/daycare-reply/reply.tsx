"use client";

import { useEffect, useRef, useState } from "react";
import { bookingDateWithYear } from "@/lib/availability";
import { confirmationHandoff } from "@/lib/booking-details";
import type { ReplyResult } from "@/lib/offer-replies";
import { contactEmail } from "@/lib/site";
import styles from "./reply.module.css";

async function check(token: string, mode: "preview" | "respond"): Promise<ReplyResult> {
  if (!token) return { status: "unavailable" };
  try {
    const response = await fetch("/api/daycare-reply", {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit",
      redirect: "error", referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ token, mode }),
    });
    return await response.json();
  } catch {
    return { status: "busy" };
  }
}

export function Reply() {
  const token = useRef("");
  const [result, setResult] = useState<ReplyResult>();
  const [accept, setAccept] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let current = true;
    function open() {
      const fragment = window.location.hash.slice(1);
      if (fragment) {
        token.current = fragment;
        history.replaceState(history.state, "", window.location.pathname);
      }
      const value = token.current;
      void check(value, "preview").then(response => {
        if (current && token.current === value) {
          setAccept(value.startsWith("accept."));
          setResult(response);
        }
      });
    }
    open();
    const changed = () => { setResult(undefined); open(); };
    window.addEventListener("hashchange", changed);
    return () => { current = false; window.removeEventListener("hashchange", changed); };
  }, []);

  async function send() {
    const value = token.current;
    setSending(true);
    const response = await check(value, result?.status === "busy" ? "preview" : "respond");
    if (token.current === value) setResult(response);
    setSending(false);
  }

  const status = result?.status;
  const label = status === "busy" ? "Check Again" : accept ? "Accept Date" : "Decline Date";
  return <section className={styles.card} aria-live="polite" aria-busy={sending}>
    <p className={styles.kicker}>Doggy Daycare</p>
    <h1>{!result ? "Checking Your Link…" : status === "unavailable" ? "Link Unavailable" :
      status === "busy" ? "Please Try Again" : status === "accepted" ? "Date Accepted" :
      status === "declined" ? "Date Declined" : accept ? "Accept This Date?" : "Decline This Date?"}</h1>
    {result && "proposed" in result && <dl>
      <div><dt>Original</dt><dd>{bookingDateWithYear(result.original)}</dd></div>
      <div><dt>Suggested</dt><dd><strong>{bookingDateWithYear(result.proposed)}</strong></dd></div>
      <div><dt>Drop-off</dt><dd>{confirmationHandoff(result.dropoff).scheduled}</dd></div>
      <div><dt>Pickup</dt><dd>{confirmationHandoff(result.pickup).scheduled}</dd></div>
    </dl>}
    {status === "ready" && <p>{accept ? "We’ll check the date and send a separate booking confirmation. This reply won’t reserve a spot." :
      "This declines just the suggested date. Your other visits won’t change."}</p>}
    {status === "accepted" && <p>We’ve received your reply. Please wait for our booking confirmation before making plans.</p>}
    {status === "declined" && <p>We’ve received your reply. Your other visits are unchanged.</p>}
    {status === "unavailable" && <p>This suggestion is no longer available. Check your latest email or contact us about your dates.</p>}
    {status === "busy" && <p>We couldn’t verify the latest response. Check again before replying.</p>}
    {(status === "ready" || status === "busy") && <button type="button" className="button" onClick={send} disabled={sending}>
      {sending ? "Checking…" : label}
    </button>}
    <a className="text-link" href={"mailto:" + contactEmail}>Email Alex and Sarah</a>
  </section>;
}
