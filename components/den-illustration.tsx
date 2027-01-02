import Image from "next/image";

const sizes = { welcome: [420, 242], daycare: [576, 265], boarding: [576, 270], delivery: [320, 299] };

// Coordinates follow the original drawings. Only these strokes ever move.
export function DenIllustration({ scene }: { scene: keyof typeof sizes }) {
  const [width, height] = sizes[scene];
  return <span className="den-scene" data-scene={scene} aria-hidden="true">
    <Image className={scene === "welcome" ? "den-illustration calendar-welcome" : "den-illustration"}
      alt="" src={`/illustrations/${scene}.webp`} width={width} height={height} unoptimized />
    {scene === "welcome" && <svg viewBox="0 0 420 242" fill="none">
      <g data-ink="blink">
        <path d="M290 163 Q293 141 310 155 L316 163 L292 177Z M322 143 Q325 121 345 133 L352 145 L332 157 L323 153Z" fill="#f6e1ca" />
        <path d="M293 166 Q299 171 307 162 M328 147 Q336 151 342 142" stroke="#50301e" strokeWidth="3.9" strokeLinecap="round" />
      </g>
      <g stroke="#a45021" strokeWidth="6.2" strokeLinecap="round">
        <path data-ink="flick" d="M318 54 Q314 41 309 35" />
        <path data-ink="flick" d="M343 53 Q346 38 353 26" />
        <path data-ink="flick" d="M365 64 Q375 55 386 52" />
      </g>
    </svg>}
    {scene === "daycare" && <svg viewBox="0 0 576 265" preserveAspectRatio="xMinYMax meet"
      fill="none" stroke="#a45021" strokeWidth="8" strokeLinecap="round">
      <path data-ink="tug" d="M339 154 Q337 138 329 126" />
      <path data-ink="tug" d="M355 155 Q358 143 367 133" />
    </svg>}
    {scene === "delivery" && <svg viewBox="0 0 320 299" fill="none">
      <circle data-ink="seal" cx="143" cy="148" r="9" stroke="#ab541e" strokeWidth="2.4" />
      <path data-ink="letter" d="M211 95C205 87 192 81 193 71C194 62 206 63 210 71C215 59 229 61 228 71C228 80 219 89 211 95Z"
        fill="#b45126" stroke="#74351a" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>}
  </span>;
}
