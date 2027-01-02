import Image from "next/image";

const sizes = { welcome: [420, 242], daycare: [576, 265], boarding: [576, 270], delivery: [320, 299] };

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
      <g stroke="#cb6c31" strokeWidth="6.2" strokeLinecap="round">
        <path data-ink="flick" d="M318 54 Q314 41 309 35" />
        <path data-ink="flick" d="M343 53 Q346 38 353 26" />
        <path data-ink="flick" d="M365 64 Q375 55 386 52" />
      </g>
    </svg>}
    {scene === "daycare" && <svg viewBox="0 0 576 265" preserveAspectRatio="xMinYMax meet"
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
    {scene === "boarding" && <svg viewBox="0 0 576 270" preserveAspectRatio="xMinYMax meet"
      fill="none" stroke="#91441e" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
      <path data-ink="doze" d="M30 81 L52 78 L34 102 L56 99" />
      <path data-ink="doze" d="M10 35 L38 39 L8 61 L36 65" />
      <path data-ink="doze" d="M56 17 L88 12 L60 49 L94 44" />
    </svg>}
    {scene === "delivery" && <svg viewBox="0 0 320 299" fill="none">
      <circle data-ink="seal" cx="143" cy="148" r="9" stroke="#ab541e" strokeWidth="2.4" />
      <path data-ink="letter" d="M211 95C205 87 192 81 193 71C194 62 206 63 210 71C215 59 229 61 228 71C228 80 219 89 211 95Z"
        fill="#b45126" stroke="#74351a" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>}
  </span>;
}
