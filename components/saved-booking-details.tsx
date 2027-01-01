"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BookingIcon } from "./booking-icon";
import { respond } from "./interaction-motion";
import type { DogDraft } from "@/lib/booking-handoff";
import { dogSettings, draftFromSettings, readDogs, savedDogsKey, saveDogs, type SavedDogs } from "@/lib/saved-booking-details";

function readCurrent() {
  try { return readDogs(window.localStorage); }
  catch { return null; }
}

export function useSavedDogs() {
  const [saved, setSaved] = useState<SavedDogs | null>(null);
  useEffect(() => {
    function refresh() {
      // Drop old identifying data without reading or converting it. One
      // storage area may be blocked independently of the other.
      try { window.localStorage.removeItem("omaha-dog-den:saved-details:v1"); } catch {}
      try { window.sessionStorage.removeItem("omaha-dog-den:booking-return:v1"); } catch {}
      setSaved(readCurrent());
    }
    function sync(event: StorageEvent) {
      if (event.key === null || event.key === savedDogsKey || event.key === "omaha-dog-den:saved-details:v1") refresh();
    }
    const initial = setTimeout(refresh, 0);
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (!saved) return;
    const untilExpiry = saved.expiresDay * 86_400_000 - Date.now();
    const timer = setTimeout(() => setSaved(readCurrent()), Math.min(untilExpiry, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [saved]);

  function current(expected: SavedDogs) {
    const fresh = readCurrent();
    if (JSON.stringify(fresh) === JSON.stringify(expected)) return fresh;
    setSaved(fresh);
    return null;
  }

  function save(dogs: DogDraft[]) {
    try {
      const next = saveDogs(window.localStorage, dogs);
      if (!next) return { saved, message: "Enter a valid weight and crate-training answer for each dog first." };
      setSaved(next);
      return { saved: next, message: "Choose Book Again when you return." };
    } catch {
      return { saved, message: "This browser couldn’t save these settings. You can still book normally." };
    }
  }

  function forget() {
    try {
      window.localStorage.removeItem(savedDogsKey);
      setSaved(null);
      return { saved: null, message: "Saved dog settings removed from this browser." };
    } catch {
      return { saved, message: "Couldn’t remove the settings. Clear this site’s data in your browser." };
    }
  }

  return { saved, current, save, forget };
}

export type DogShortcut = ReturnType<typeof useSavedDogs>;

export function SavedBookingDetails({ shortcut, dogs, disabled, onUse }: {
  shortcut: DogShortcut;
  dogs: DogDraft[];
  disabled?: boolean;
  onUse?: (dogs: DogDraft[]) => void;
}) {
  const { saved } = shortcut;
  // Another tab can replace the dogs while this panel is open. Neither a
  // success message nor the selected indexes belong to the new group.
  const [notice, setNotice] = useState<{ saved: SavedDogs | null; message: string; wrote?: boolean }>();
  const heart = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    if (notice?.wrote) return respond(heart.current, "heart");
  }, [notice]);
  const [selection, setSelection] = useState<{ saved: SavedDogs; indexes: number[] }>();
  const preset = JSON.stringify(saved);
  const status = notice && JSON.stringify(notice.saved) === preset ? notice.message : "";
  const choices = selection && JSON.stringify(selection.saved) === preset ? selection.indexes : null;
  const empty = (dog: DogDraft) => !dog.dogWeight && !dog.crateTrained;
  const slots = onUse ? dogs.filter(empty).length : 0;
  const selected = (choices ?? saved?.dogs.map((_, i) => i) ?? [])
    .filter(i => saved?.dogs[i]).slice(0, slots);
  const unchanged = saved && JSON.stringify(saved.dogs) === JSON.stringify(dogSettings(dogs));

  function apply() {
    if (!onUse || !saved) return;
    const checked = shortcut.current(saved);
    if (!checked) {
      setNotice({ saved: null, message: "Saved settings changed or expired. Check the form before continuing." });
      return;
    }
    let next = 0;
    onUse(dogs.map(dog => empty(dog) && next < selected.length
      ? { ...dog, ...draftFromSettings(checked.dogs[selected[next++]]), dogName: dog.dogName } : dog));
    setNotice({ saved, message: "Check each weight and crate answer, then enter the dog names." });
  }

  const controls = <>
    <p>Only dog count, weights and crate answers are saved in this browser for up to 30 days. Anyone using this browser can reuse them.</p>
    <fieldset disabled={disabled}>
      <legend className="sr-only">Manage Saved Dog Settings</legend>
      {saved && slots > 0 && <fieldset className="booking-saved-dogs">
        <legend>Choose Saved Dogs</legend>
        {saved.dogs.map((dog, i) => <label className="admin-inline-check" key={i}>
          <input type="checkbox" checked={selected.includes(i)} disabled={!selected.includes(i) && selected.length >= slots}
            onChange={event => setSelection({ saved, indexes: event.target.checked ? [...selected, i] : selected.filter(index => i !== index) })} />
          Dog {i + 1} · {dog.pounds} lb · {dog.crate ? "crate-trained" : "not crate-trained"}
        </label>)}
        <button className="text-link" type="button" disabled={!selected.length} onClick={apply}>Use Saved Details</button>
      </fieldset>}
      <div className="booking-saved-actions">
        {(!saved || !slots) && <button className="text-link" type="button" disabled={Boolean(unchanged)}
          onClick={() => {
            const result = shortcut.save(dogs);
            setNotice({ ...result, wrote: Boolean(result.saved && result.saved !== saved) });
          }}>
          {unchanged ? "Saved for Next Time" : saved ? "Replace Saved Settings" : "Save for Next Time"}
        </button>}
        {saved && <button className="text-link" type="button" onClick={() => {
          setSelection(undefined);
          setNotice(shortcut.forget());
        }}>Forget Saved Details</button>}
      </div>
    </fieldset>
    <p role="status">{status}{status && notice?.wrote && (
      <span className="booking-heart" aria-hidden="true">
        <svg ref={heart} viewBox="0 0 24 24" focusable="false" fill="currentColor">
          <path d="M12 21C10 19 3 15 3 10a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 5-7 9-9 11Z" />
        </svg>
      </span>
    )}</p>
  </>;

  return onUse ? <details className="booking-saved-details">
    <summary><BookingIcon name="bookmark" /><span>Saved Details<span className="sr-only"> on This Device</span></span></summary>
    {controls}
  </details> : <div className="booking-saved-details booking-save-offer">{controls}</div>;
}
