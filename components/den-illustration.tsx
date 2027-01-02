"use client";

import Image from "next/image";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { illustrate } from "./illustration-motion";

const sizes = { welcome: [420, 242], daycare: [576, 265], boarding: [576, 270], delivery: [320, 299] };
const labels = {
  welcome: "Play Milo’s welcome blink",
  daycare: "Play George and Milo’s tail wags",
  boarding: "Play George and Milo’s sleepy Z’s",
  delivery: "Play the envelope heart",
};
const preference = () => window.matchMedia?.("(prefers-reduced-motion: no-preference)");
function subscribe(notify: () => void) {
  const motion = preference();
  motion?.addEventListener?.("change", notify);
  return () => motion?.removeEventListener?.("change", notify);
}
function canReplay() {
  const motion = preference();
  return !!motion?.matches && typeof motion.addEventListener === "function" && typeof Element.prototype.animate === "function";
}

function Replay({ scene }: { scene: keyof typeof sizes }) {
  const stop = useRef<(() => void) | undefined>(undefined);
  const hover = useRef<number | undefined>(undefined);
  const visited = useRef(false);
  const pressed = useRef(false);
  function clearHover() {
    window.clearTimeout(hover.current);
  }
  useEffect(() => () => {
    clearHover();
    stop.current?.();
  }, []);
  function play(button?: HTMLButtonElement) {
    clearHover();
    stop.current?.();
    stop.current = illustrate(scene, undefined, 0, button);
  }
  return <button type="button" className="care-art-play" aria-label={labels[scene]}
    onPointerMove={event => {
      // Layout and scrolling alone can cause pointerenter. Wait for a mouse move.
      if (event.pointerType !== "mouse" || event.buttons || event.ctrlKey || visited.current) return;
      visited.current = true;
      const button = event.currentTarget;
      const y = window.scrollY;
      hover.current = window.setTimeout(() => {
        if (window.scrollY === y && button.matches(":hover")) play(button);
      }, 110);
    }}
    onPointerLeave={event => {
      visited.current = false;
      clearHover();
      if (event.buttons) stop.current?.();
    }}
    onPointerCancel={() => {
      clearHover();
      pressed.current = visited.current = false;
      stop.current?.();
    }}
    onPointerDown={event => {
      clearHover();
      pressed.current = false;
      if (event.pointerType !== "mouse" || !event.isPrimary || event.button !== 0 || event.ctrlKey) return;
      pressed.current = visited.current = true;
      const art = event.currentTarget.parentElement;
      if (!art?.getAnimations?.({ subtree: true }).length) play(event.currentTarget);
    }}
    onClick={event => {
      // Keyboard, assistive activation and touch still work on normal activation.
      if (!event.detail || (!pressed.current && !event.ctrlKey && event.button === 0)) play();
      pressed.current = false;
    }} />;
}

// Each dog borrows the other's coat color. A fine edge keeps the cream on
// George's side visible against the equally light background.
function Streak({ dog, d, cue = "wag" }: { dog: "george" | "milo"; d: string; cue?: "wag" | "tug" }) {
  const cream = dog === "george";
  const weight = cue === "wag" ? 11 : 7;
  return <g data-ink={cue} data-dog={dog}>
    <path d={d} stroke={cream ? "#85522e" : "#934419"} strokeWidth={weight + (cream ? 4.6 : 1.6)} />
    <path d={d} stroke={cream ? "#f3e0c9" : "#cb6c31"} strokeWidth={weight} />
  </g>;
}

// Coordinates follow the original drawings. Only these strokes ever move.
export function DenIllustration({ scene, replay = true }: { scene: keyof typeof sizes; replay?: boolean }) {
  const enabled = useSyncExternalStore(subscribe, canReplay, () => false);
  const [width, height] = sizes[scene];
  return <span className="den-scene" data-scene={scene}>
    <Image className={scene === "welcome" ? "den-illustration calendar-welcome" : "den-illustration"}
      alt="" src={`/illustrations/${scene}.webp`} width={width} height={height} unoptimized />
    {scene === "welcome" && <svg aria-hidden="true" viewBox="0 0 420 242" fill="none">
      <g data-ink="blink">
        <path d="M290 163 Q293 141 310 155 L316 163 L292 177Z M322 143 Q325 121 345 133 L352 145 L332 157 L323 153Z" fill="#f6e1ca" />
        <path d="M293 166 Q299 171 307 162 M328 147 Q336 151 342 142" stroke="#50301e" strokeWidth="3.9" strokeLinecap="round" />
      </g>
      <g stroke="#cb6c31" strokeWidth="6.2" strokeLinecap="round">
        <path data-ink="flick" d="M318 54 Q314 41 309 35" />
        <path data-ink="flick" d="M343 53 Q346 38 353 26" />
        <path data-ink="flick" d="M365 64 Q375 55 386 52" />
      </g>
    </svg>}
    {scene === "daycare" && <svg aria-hidden="true" viewBox="0 0 576 265" preserveAspectRatio="xMinYMax meet"
      fill="none" strokeLinecap="round">
      <Streak dog="george" cue="tug" d="M339 154 Q337 138 329 126" />
      <Streak dog="milo" cue="tug" d="M355 155 Q358 143 367 133" />
      <Streak dog="george" d="M131 12 L146 -6" />
      <Streak dog="george" d="M141 26 L170 16" />
      <Streak dog="george" d="M140 44 L157 52" />
      <Streak dog="milo" d="M510 85 L496 68" />
      <Streak dog="milo" d="M533 76 L535 47" />
      <Streak dog="milo" d="M555 81 L570 64" />
    </svg>}
    {scene === "boarding" && <svg aria-hidden="true" viewBox="0 0 576 270" preserveAspectRatio="xMinYMax meet"
      fill="none" stroke="#91441e" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
      <path data-ink="doze" d="M30 81 L52 78 L34 102 L56 99" />
      <path data-ink="doze" d="M10 35 L38 39 L8 61 L36 65" />
      <path data-ink="doze" d="M56 17 L88 12 L60 49 L94 44" />
    </svg>}
    {scene === "delivery" && <svg aria-hidden="true" viewBox="0 0 320 299" fill="none">
      <circle data-ink="seal" cx="143" cy="148" r="9" stroke="#ab541e" strokeWidth="2.4" />
      <path data-ink="letter" d="M211 95C205 87 192 81 193 71C194 62 206 63 210 71C215 59 229 61 228 71C228 80 219 89 211 95Z"
        fill="#b45126" stroke="#74351a" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>}
    {enabled && replay && <Replay scene={scene} />}
  </span>;
}
