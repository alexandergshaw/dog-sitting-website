import { respond } from "./interaction-motion";

type Scene = "welcome" | "daycare" | "boarding" | "delivery" | "peek" | "farewell" | "trail" | "george" | "milo" | "gallery";

// Wait briefly for the native anchor scroll and lazy image. Never scroll, move
// focus, or replay a missed cue when someone later scrolls past the drawing.
export function illustrate(scene: Scene, onPlay?: () => void, lead = 0, direct?: HTMLButtonElement) {
  const motion = window.matchMedia?.("(prefers-reduced-motion: no-preference)");
  if (!motion?.matches || !motion.addEventListener || document.hidden) return;
  const events = new AbortController();
  const stops: Array<() => void> = [];
  const start = performance.now();
  let frame = 0;
  let timeout: number | undefined;
  let lastTop: number | undefined;
  let settled = 0;
  function stop() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    events.abort();
    stops.forEach(cancel => cancel());
  }
  const options = { signal: events.signal, capture: true };
  for (const type of ["keydown", "wheel", "pagehide"]) {
    window.addEventListener(type, stop, options);
  }
  window.addEventListener("pointerdown", event => {
    // A press on an active hover is one gesture. Do not restart the ink.
    if (!direct || event.target !== direct || event.button !== 0 || event.pointerType !== "mouse") stop();
  }, options);
  document.addEventListener("visibilitychange", stop, options);
  motion.addEventListener("change", stop, options);

  function arrive(now: number) {
    if (now - start > 1400) return stop();
    const art = document.querySelector<HTMLElement>(`.den-scene[data-scene="${scene}"]`);
    const image = art?.querySelector("img");
    if (art && image?.complete && image.naturalWidth) {
      const { top, bottom, height } = image.getBoundingClientRect();
      const header = document.getElementById("site-header")?.getBoundingClientRect().bottom ?? 0;
      settled = top === lastTop ? settled + 1 : 0;
      lastTop = top;
      const visible = direct ? bottom > header && top < window.innerHeight :
        settled >= 2 && top >= Math.max(header, 0) && bottom <= window.innerHeight;
      if (visible && height > 0) {
        function ink(cue: Parameters<typeof respond>[1], delay: number, spacing = 35) {
          art?.querySelectorAll(`[data-ink="${cue}"]`).forEach((part, i) => {
            const cancel = respond(part, cue, { delay: lead + delay + i * spacing });
            if (cancel) stops.push(cancel);
          });
        }
        if (scene === "welcome") {
          ink("blink", direct ? 0 : 80);
          ink("flick", direct ? 60 : 140);
        } else if (scene === "daycare") {
          ink("ball", direct ? 0 : 60);
          ink("wag", direct ? 75 : 135, 45);
        } else if (scene === "boarding" || scene === "george") {
          ink("doze", direct ? 0 : 40, 135);
        } else if (scene === "milo") {
          ink("wag", 0, 45);
        } else if (scene === "peek") {
          ink("flick", 0, 55);
        } else if (scene === "farewell") {
          ink("wag", 0, 85);
        } else if (scene === "trail" || scene === "gallery") {
          ink("sniff", 0, 120);
        } else {
          // Follow the paw trail when the heading has room for it.
          const delay = !direct && document.querySelector(".booking-paw-trail svg")?.getClientRects().length ? 540 : 0;
          ink("seal", delay);
          ink("letter", delay + 140);
        }
        if (stops.length) onPlay?.();
        window.addEventListener("scroll", stop, options);
        timeout = window.setTimeout(stop, lead + 1200);
        return;
      }
    }
    frame = requestAnimationFrame(arrive);
  }
  if (direct) arrive(start);
  else frame = requestAnimationFrame(arrive);
  return stop;
}

export function listenForIllustrationLinks() {
  const played = new Set<Scene>();
  let stops: Array<() => void> = [];
  function stop() {
    stops.forEach(cancel => cancel());
    stops = [];
  }
  function play(scene: Scene, lead = 0) {
    if (played.has(scene)) return;
    const cancel = illustrate(scene, () => played.add(scene), lead);
    if (cancel) stops.push(cancel);
  }
  function follow(event: MouseEvent) {
    if (!event.isTrusted || event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
        event.metaKey || event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
    const href = event.target.closest("a")?.getAttribute("href")?.replace(/^\//, "");
    stop();
    if (href === "#services" || href === "#rates") {
      const together = !played.has("daycare");
      play("daycare");
      play("boarding", together ? 670 : 0);
    } else if (href === "#availability" || href === "#availability-daycare" || href === "#availability-boarding") {
      play("welcome");
    }
  }
  document.addEventListener("click", follow);
  return () => {
    document.removeEventListener("click", follow);
    stop();
  };
}
