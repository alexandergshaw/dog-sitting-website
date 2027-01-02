"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { illustrate } from "./illustration-motion";

const sizes = {
  welcome: [420, 242], daycare: [576, 288], boarding: [576, 284], delivery: [320, 299],
  farewell: [468, 234], trail: [960, 320],
  peek: [340, 544], george: [660, 220], milo: [540, 360], gallery: [320, 310],
};
const labels = {
  welcome: "Play Milo’s welcome blink",
  daycare: "Play George and Milo’s tail wags and tennis ball sparkle",
  boarding: "Play George and Milo’s sleepy Z’s",
  delivery: "Play the envelope heart",
  peek: "Play George and Milo’s peeking marks",
  george: "Play George’s sleepy Z’s",
  milo: "Play Milo’s tail wag",
  gallery: "Play George’s curious sniff",
  farewell: "Play George’s goodbye wag",
  trail: "Play George’s sniffing marks",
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
  function play(button: HTMLButtonElement) {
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
      if (!event.detail || (!pressed.current && !event.ctrlKey && event.button === 0)) play(event.currentTarget);
      pressed.current = false;
    }} />;
}

// Each dog borrows the other's coat color. A fine edge keeps the cream on
// George's side visible against the equally light background.
function Streak({ dog, d }: { dog: "george" | "milo"; d: string }) {
  const cream = dog === "george";
  return <g data-ink="wag" data-dog={dog}>
    <path d={d} stroke={cream ? "#85522e" : "#934419"} strokeWidth={cream ? 14 : 11} />
    <path d={d} stroke={cream ? "#f3e0c9" : "#cb6c31"} strokeWidth="9" />
  </g>;
}

export function FooterIllustration() {
  return usePathname() === "/" ? <DenIllustration scene="farewell" /> : null;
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
    {scene === "daycare" && <svg aria-hidden="true" viewBox="0 0 576 288"
      fill="none" strokeLinecap="round">
      <g stroke="#b9661d" strokeWidth="8">
        <path data-ink="ball" d="M347 206l-11 -14" />
        <path data-ink="ball" d="M362 199v-24" />
        <path data-ink="ball" d="M375 205l7 -11" />
      </g>
      <Streak dog="george" d="M171 37l9 -19" />
      <Streak dog="george" d="M183 51l25 -12" />
      <Streak dog="george" d="M187 69l18 3" />
      <Streak dog="milo" d="M476 96l-11 -17" />
      <Streak dog="milo" d="M496 87l-2 -26" />
      <Streak dog="milo" d="M515 88l10 -17" />
    </svg>}
    {scene === "boarding" && <svg aria-hidden="true" viewBox="0 0 576 284" preserveAspectRatio="xMinYMax meet"
      fill="none" stroke="#91441e" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
      <path data-ink="doze" d="M54 103l22 -3 -18 24 22 -3" />
      <path data-ink="doze" d="M23 53l28 4 -30 22 28 4" />
      <path data-ink="doze" d="M72 22l32 -5 -28 37 34 -5" />
    </svg>}
    {scene === "george" && <svg aria-hidden="true" viewBox="0 0 660 220"
      fill="none" stroke="#91441e" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
      <path data-ink="doze" d="M645 89l22 -2 -19 23 23 -2" />
      <path data-ink="doze" d="M675 52l27 3 -29 22 27 3" />
      <path data-ink="doze" d="M709 14l30 -4 -26 33 31 -4" />
    </svg>}
    {scene === "milo" && <svg aria-hidden="true" viewBox="0 0 1009 791"
      fill="none" strokeLinecap="round">
      <g stroke="#fff5df" strokeWidth="31">
        {["M778 -21l-45 -55", "M865 -46l6 -83", "M955 -11l62 -54"].map(d =>
          <g key={d} data-ink="wag">
            <path d={d} />
            <path d={d} stroke="#ae4c1f" strokeWidth="18" />
          </g>)}
      </g>
    </svg>}
    {scene === "peek" && <svg aria-hidden="true" viewBox="0 0 340 544"
      fill="none" stroke="#a34b1b" strokeWidth="10" strokeLinecap="round">
      <path data-ink="flick" d="M44 150l-24 -17" />
      <path data-ink="flick" d="M62 119l-14 -33" />
    </svg>}
    {scene === "farewell" && <svg aria-hidden="true" viewBox="0 0 468 234" fill="none" strokeLinecap="round">
      <Streak dog="george" d="M51 96q2 -18 15 -29" />
      <Streak dog="george" d="M25 124q-4 -18 3 -32" />
    </svg>}
    {scene === "gallery" && <svg aria-hidden="true" viewBox="0 0 320 310"
      fill="none" stroke="#96471f" strokeWidth="8" strokeLinecap="round">
      <path data-ink="sniff" d="M-16 7q-20 3 -31 -15" />
      <path data-ink="sniff" d="M-11 33q-30 8 -49 -6" />
    </svg>}
    {scene === "trail" && <svg aria-hidden="true" viewBox="0 0 960 320"
      fill="none" stroke="#96471f" strokeWidth="7" strokeLinecap="round">
      <path data-ink="sniff" d="M105 234q-29 -1 -32 -24" />
      <path data-ink="sniff" d="M76 250q-20 4 -34 -10" />
    </svg>}
    {scene === "delivery" && <svg aria-hidden="true" viewBox="0 0 320 299" fill="none">
      <circle data-ink="seal" cx="143" cy="148" r="9" stroke="#ab541e" strokeWidth="2.4" />
      <path data-ink="letter" d="M211 95C205 87 192 81 193 71C194 62 206 63 210 71C215 59 229 61 228 71C228 80 219 89 211 95Z"
        fill="#b45126" stroke="#74351a" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>}
    {enabled && replay && <Replay scene={scene} />}
  </span>;
}
