// Short, interruptible accents. Never wait for a cue to commit a booking change.
const cues = {
  tap: { duration: 150, poses: ["scale(.94)", "scale(1.025)", "none"] },
  tick: { duration: 190, poses: ["rotate(-13deg)", "rotate(5deg)", "none"] },
  paw: { duration: 255, poses: [
    "translateY(-3px) rotate(-16deg) scale(.66)", "translateY(1px) rotate(7deg) scale(1.14)",
    "translateY(-1px) rotate(-3deg) scale(.98)", "none",
  ] },
  print: { duration: 475, poses: ["scale(.65)", "scale(1.08)", "scale(1)", "scale(.94)"] },
  series: { duration: 200, poses: ["rotate(-65deg) scale(.8)", "rotate(8deg) scale(1.12)", "none"] },
  peek: { duration: 880, poses: [
    "translateY(100%)", "translateY(-1px)", "none", "rotate(-9deg)",
    "rotate(-9deg)", "rotate(-6deg)", "none", "translateY(100%)",
  ], opacity: [0, 1, 1, 1, 1, 1, 1, 0] },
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
  if (target.tagName === "IMG") frames[0].opacity = .78;
  if (cue === "print") frames.forEach((frame, i) => { frame.opacity = [0, 1, 1, 0][i]; });
  let animation: Animation;
  try {
    animation = target.animate(frames, {
      id: "guest-" + cue, duration, delay,
      easing: cue === "peek" ? "linear" : cue === "print" || cue === "heart" ? "ease-out" : "cubic-bezier(.22,.7,.32,1)",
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
