// Short, interruptible accents. Never wait for a cue to commit a booking change.
const cues = {
  tap: { duration: 150, poses: ["scale(.94)", "scale(1.025)", "none"] },
  toes: { duration: 182, poses: [
    "none", "translateY(4px) scale(.84)", "translateY(-2px) scale(1.06)", "none",
  ] },
  tick: { duration: 190, poses: ["rotate(-13deg)", "rotate(5deg)", "none"] },
  paw: { duration: 255, poses: [
    "translateY(-3px) rotate(-16deg) scale(.66)", "translateY(1px) rotate(7deg) scale(1.14)",
    "translateY(-1px) rotate(-3deg) scale(.98)", "none",
  ] },
  print: { duration: 475, poses: ["scale(.65)", "scale(1.08)", "scale(1)", "scale(.94)"], opacity: [0, 1, 1, 0] },
  blink: { duration: 160, poses: ["none", "none", "none", "none"], opacity: [0, 1, 1, 0], offsets: [0, .12, .83, 1] },
  flick: { duration: 250, poses: ["translateY(6px) scale(.6)", "none", "translateY(-1px)", "translateY(-5px)"],
    opacity: [0, 1, 1, 0], offsets: [0, .22, .62, 1] },
  ball: { duration: 290, poses: ["translateY(8px) scale(.55)", "scale(1.08)", "none", "translateY(-6px)"],
    opacity: [0, 1, 1, 0] },
  glint: { duration: 420, poses: ["translateY(4px) scale(.55)", "none", "none", "translateY(-4px) scale(.9)"],
    opacity: [0, 1, 1, 0] },
  sniff: { duration: 465, poses: ["translate(-4px,-2px) scale(.75)", "none", "translate(2px,1px)", "translate(5px,3px) scale(.8)"],
    opacity: [0, 1, 1, 0] },
  wag: { duration: 350, poses: ["rotate(-12deg) scale(.65)", "rotate(6deg)", "none", "rotate(9deg) scale(.85)"],
    opacity: [0, 1, 1, 0] },
  doze: { duration: 510, poses: ["translateY(7px) scale(.74)", "none", "translateY(-3px)", "translateY(-7px)"],
    opacity: [0, 1, 1, 0], offsets: [0, .22, .63, 1] },
  seal: { duration: 140, poses: ["scale(.7)", "none", "scale(1.5)"], opacity: [0, 1, 0] },
  letter: { duration: 470, poses: ["translateY(4px) scale(.6)", "scale(1.05)", "none", "translateY(-10px) scale(.97)"],
    opacity: [0, 1, 1, 0], offsets: [0, .26, .47, 1] },
  stamp: { duration: 420, poses: ["rotate(-14deg) scale(1.4)", "scale(.9)", "rotate(7deg)", "rotate(7deg)"],
    opacity: [0, 1, 1, 0] },
  series: { duration: 200, poses: ["rotate(-65deg) scale(.8)", "rotate(8deg) scale(1.12)", "none"] },
  heart: { duration: 520, poses: [
    "translateY(3px) scale(.45)", "rotate(-9deg) scale(1.1)", "none", "translateY(-1px)", "translateY(-5px) scale(.86)",
  ], opacity: [0, 1, 1, 1, 0] },
  settle: { duration: 160, poses: ["translateY(2px)", "none"] },
  next: { duration: 185, poses: ["translateX(4px)", "none"] },
  previous: { duration: 185, poses: ["translateX(-4px)", "none"] },
  photoNext: { duration: 225, poses: ["translateX(.7%) scale(1.02)", "none"] },
  photoPrevious: { duration: 225, poses: ["translateX(-.7%) scale(1.02)", "none"] },
};

const active = new WeakMap<Element, Animation>();

export function respond(target: Element | null | undefined, cue: keyof typeof cues,
  { delay = 0, group }: { delay?: number; group?: Element } = {}) {
  if (!target?.animate) return;
  const motion = window.matchMedia?.("(prefers-reduced-motion: no-preference)");
  if (!motion?.matches || !motion.addEventListener) return;
  const owner = group ?? target;
  active.get(owner)?.cancel();
  const spec = cues[cue];
  const { poses, duration } = spec;
  const frames: Keyframe[] = poses.map(transform => ({ transform }));
  if ("opacity" in spec) frames.forEach((frame, i) => { frame.opacity = spec.opacity[i]; });
  if ("offsets" in spec) frames.forEach((frame, i) => { frame.offset = spec.offsets[i]; });
  if (target.tagName === "IMG") frames[0].opacity = .78;
  let animation: Animation;
  try {
    animation = target.animate(frames, {
      id: "guest-" + cue, duration, delay,
      easing: "offsets" in spec ? "linear" : "opacity" in spec ? "ease-out" : "cubic-bezier(.22,.7,.32,1)",
    });
  } catch {
    // Partial Web Animations support must never interrupt a user action.
    return;
  }
  active.set(owner, animation);
  const stop = () => animation.cancel();
  const release = () => {
    motion.removeEventListener("change", stop);
    if (active.get(owner) === animation) active.delete(owner);
  };
  motion.addEventListener("change", stop);
  animation.onfinish = animation.oncancel = release;
  return stop;
}
