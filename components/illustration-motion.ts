import { respond } from "./interaction-motion";

type Scene = "welcome" | "daycare" | "boarding" | "delivery";

// Wait briefly for the native anchor scroll and lazy image. Never scroll, move
// focus, or replay a missed cue when someone later scrolls past the drawing.
export function illustrate(scene: Scene, onPlay?: () => void, lead = 0) {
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
  for (const type of ["keydown", "pointerdown", "wheel", "pagehide"]) {
    window.addEventListener(type, stop, options);
  }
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
      if (settled >= 2 && height > 0 && top >= Math.max(header, 0) && bottom <= window.innerHeight) {
        function ink(cue: "blink" | "flick" | "tug" | "wag" | "doze" | "seal" | "letter", delay: number, spacing = 35) {
          art?.querySelectorAll(`[data-ink="${cue}"]`).forEach((part, i) => {
            const cancel = respond(part, cue, { delay: lead + delay + i * spacing });
            if (cancel) stops.push(cancel);
          });
        }
        if (scene === "welcome") {
          ink("blink", 80);
          ink("flick", 140);
        } else if (scene === "daycare") {
          ink("tug", 60);
          ink("wag", 135, 45);
        } else if (scene === "boarding") {
          ink("doze", 40, 135);
        } else {
          // Follow the paw trail when the heading has room for it.
          const delay = document.querySelector(".booking-paw-trail svg")?.getClientRects().length ? 540 : 0;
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
  frame = requestAnimationFrame(arrive);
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
      play("boarding", together ? 560 : 0);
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
