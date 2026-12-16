"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { foregroundForBackground, sectionLabels, type Appearance, type SectionId } from "@/lib/site-appearance";

export function AppearanceFields({ initial }: { initial: Appearance }) {
  const [order, setOrder] = useState(initial.order);
  const [dragged, setDragged] = useState<SectionId | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [customBackground, setCustomBackground] = useState(initial.background !== null);
  const [background, setBackground] = useState(initial.background ?? "#f8f6f1");
  const [customButtons, setCustomButtons] = useState(initial.buttonRadius !== null);
  const [buttonRadius, setButtonRadius] = useState(initial.buttonRadius ?? 3);
  const [customPhotos, setCustomPhotos] = useState(initial.photoRadius !== null);
  const [photoRadius, setPhotoRadius] = useState(initial.photoRadius ?? 0);
  const focusTarget = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    focusTarget.current?.focus({ preventScroll: true });
    focusTarget.current = null;
  }, [order]);

  function move(from: number, to: number, button?: HTMLButtonElement) {
    if (from < 0 || to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [section] = next.splice(from, 1);
    next.splice(to, 0, section);
    focusTarget.current = button ?? null;
    setOrder(next);
    setAnnouncement(sectionLabels[section] + " moved to position " + (to + 1) + ".");
  }

  return (
    <>
      <fieldset className="admin-form">
        <legend>Homepage Section Order</legend>
        <input type="hidden" name="order" value={order.join(",")} />
        <ol className="admin-section-order">
          {order.map((section, index) => (
            <li key={section} draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", section);
                setDragged(section);
              }}
              onDragOver={(event) => { if (dragged) event.preventDefault(); }}
              onDragEnd={() => setDragged(null)}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged) move(order.indexOf(dragged), index);
                setDragged(null);
              }}>
              <span>{sectionLabels[section]}</span>
              <div>
                <button type="button" className="admin-secondary" aria-disabled={index === 0}
                  aria-label={"Move " + sectionLabels[section] + " up"} onClick={e => move(index, index - 1, e.currentTarget)}>Up</button>
                <button type="button" className="admin-secondary" aria-disabled={index === order.length - 1}
                  aria-label={"Move " + sectionLabels[section] + " down"} onClick={e => move(index, index + 1, e.currentTarget)}>Down</button>
              </div>
            </li>
          ))}
        </ol>
        <span className="sr-only" role="status">{announcement}</span>
      </fieldset>
      <fieldset className="admin-form">
        <legend>Color and Corners</legend>
        <label className="admin-inline-check">
          <input type="checkbox" name="customBackground" checked={customBackground} onChange={(e) => setCustomBackground(e.target.checked)} />
          Use a Custom Background
        </label>
        <label>Background Color
          <input type="color" name="background" value={background} disabled={!customBackground} onChange={(e) => setBackground(e.target.value)} />
        </label>
        <label className="admin-inline-check">
          <input type="checkbox" name="customButtons" checked={customButtons} onChange={(e) => setCustomButtons(e.target.checked)} />
          Use Custom Button Corners
        </label>
        <label>Button Corner Radius
          <input type="range" name="buttonRadius" min={0} max={48} value={buttonRadius} disabled={!customButtons}
            onChange={(e) => setButtonRadius(Number(e.target.value))} />
          <output>{customButtons ? buttonRadius + " px" : "Default"}</output>
        </label>
        <label className="admin-inline-check">
          <input type="checkbox" name="customPhotos" checked={customPhotos} onChange={(e) => setCustomPhotos(e.target.checked)} />
          Use Custom Photo Corners
        </label>
        <label>Photo Corner Radius
          <input type="range" name="photoRadius" min={0} max={48} value={photoRadius} disabled={!customPhotos}
            onChange={(e) => setPhotoRadius(Number(e.target.value))} />
          <output>{customPhotos ? photoRadius + " px" : "Default"}</output>
        </label>
        <div className="admin-appearance-preview" style={{ background: customBackground ? background : undefined,
          color: customBackground ? foregroundForBackground(background) : undefined }}>
          <p>Preview</p>
          <span className="button" style={{ borderRadius: customButtons ? buttonRadius : undefined }}>Check Availability</span>
          <span className="admin-preview-photo" style={{ borderRadius: customPhotos ? photoRadius : undefined }}>Photo</span>
        </div>
      </fieldset>
    </>
  );
}
