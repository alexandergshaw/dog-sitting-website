// Short, interruptible accents. Never wait for a cue to commit a booking change.
const cues = {
  tap: { duration: 150, poses: ["scale(.94)", "scale(1.025)", "none"] },
  tick: { duration: 190, poses: ["rotate(-13deg)", "rotate(5deg)", "none"] },
  paw: { duration: 255, poses: [
    "translateY(-3px) rotate(-16deg) scale(.66)", "translateY(1px) rotate(7deg) scale(1.14)",
    "translateY(-1px) rotate(-3deg) scale(.98)", "none",
  ] },
  print: { duration: 475, poses: ["scale(.65)", "scale(1.08)", "scale(1)", "scale(.94)"] },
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
  const { poses, duration } = cues[cue];
  const frames: Keyframe[] = poses.map(transform => ({ transform }));
  if (target.tagName === "IMG") frames[0].opacity = .78;
  if (cue === "print") frames.forEach((frame, i) => { frame.opacity = [0, 1, 1, 0][i]; });
  let animation: Animation;
  try {
    animation = target.animate(frames, {
      id: "guest-" + cue, duration, delay,
      easing: cue === "print" ? "ease-out" : "cubic-bezier(.22,.7,.32,1)",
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
}
