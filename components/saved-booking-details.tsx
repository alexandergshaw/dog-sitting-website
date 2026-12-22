"use client";

import { useState } from "react";
import { BookingIcon } from "./booking-icon";
import { emptyDog, forgetBookingDetails, readSavedBookingDetails, saveBookingDetails,
  type SavedBookingDetails as Details } from "@/lib/saved-booking-details";

export function SavedBookingDetails({ current, reuseDogs, useEmail, disabled, onUse }: {
  current: Details;
  reuseDogs: boolean;
  useEmail: boolean;
  disabled: boolean;
  onUse: (details: Details) => void;
}) {
  const [saved, setSaved] = useState<Details | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [includeEmail, setIncludeEmail] = useState(false);
  const [status, setStatus] = useState("");
  const slots = reuseDogs ? current.dogs.filter(emptyDog).length : 0;
  const selectable = saved?.dogs.length && slots > 0;
  const choices = selected.slice(0, slots);
  const useTimes = Boolean(saved && (saved.dropoffTime && !current.dropoffTime || saved.pickupTime && !current.pickupTime));
  const useSavedEmail = Boolean(useEmail && saved?.email && !current.email);

  function show(next: Details | null) {
    setSaved(next);
    setSelected(next?.dogs.slice(0, slots).map((_, index) => index) ?? []);
    setIncludeEmail(Boolean(next?.email));
  }

  function load() {
    try {
      show(readSavedBookingDetails(window.localStorage));
    } catch {
      setStatus("Saved details are unavailable in this browser.");
    }
  }

  function save() {
    try {
      const next = saveBookingDetails(window.localStorage, current, useEmail ? includeEmail : undefined);
      if (!next) {
        setStatus("Fill in a dog’s details, a handoff time, or your email to save.");
        return;
      }
      show(next);
      setStatus("Details saved on this device.");
    } catch {
      setStatus("This browser couldn’t save your details. You can still request your stay.");
    }
  }

  function forget() {
    try {
      forgetBookingDetails(window.localStorage);
      show(null);
      setStatus("Saved details cleared from this device.");
    } catch {
      setStatus("This browser couldn’t clear your saved details.");
    }
  }

  return <details className="booking-saved-details" onToggle={event => { if (event.currentTarget.open) load(); }}>
    <summary><BookingIcon name="bookmark" /><span>Saved Details<span className="sr-only"> on This Device</span></span></summary>
    <p>Reuse dog details and usual times on this browser for up to 90 days. On a shared device, others using this browser can see saved details.</p>
    <fieldset disabled={disabled}>
      <legend className="sr-only">Manage Saved Booking Details</legend>
      {saved && <>
        {Boolean(selectable) && <fieldset className="booking-saved-dogs">
          <legend>Choose Saved Dogs</legend>
          {saved.dogs.map((dog, index) => <label className="admin-inline-check" key={index}>
            <input type="checkbox" checked={choices.includes(index)} disabled={!choices.includes(index) && choices.length >= slots}
              onChange={event => setSelected(event.target.checked ? [...choices, index] : choices.filter(item => item !== index))} />
            {dog.dogName} · {dog.dogWeight} lb · {dog.crateTrained === "yes" ? "crate-trained" : "not crate-trained"}
          </label>)}
        </fieldset>}
        {(choices.length > 0 || useTimes || useSavedEmail) && <button className="text-link" type="button" onClick={() => {
          onUse({ ...saved, dogs: choices.map(index => saved.dogs[index]) });
          setStatus("Saved details filled in. Check them before continuing.");
        }}>Use Saved Details</button>}
      </>}
      {useEmail && <label className="admin-inline-check"><input type="checkbox" checked={includeEmail}
        onChange={event => setIncludeEmail(event.target.checked)} /> Include My Email When Saving</label>}
      <div className="booking-saved-actions">
        <button className="text-link" type="button" onClick={save}>Save Details on This Device</button>
        {saved && <button className="text-link" type="button" onClick={forget}>Forget Saved Details</button>}
      </div>
    </fieldset>
    <p role="status">{status}</p>
  </details>;
}
