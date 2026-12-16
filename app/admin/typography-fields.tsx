"use client";

import { useState } from "react";
import { foregroundForBackground } from "@/lib/site-appearance";
import { fonts, type TextStyle, type Typography } from "@/lib/site-typography";

export function TypographyFields({ blocks, initial, background }: {
  blocks: { id: string; label: string }[];
  initial: Typography;
  background: string | null;
}) {
  const [block, setBlock] = useState(blocks.find(item => initial[item.id])?.id ?? blocks[0].id);
  const label = blocks.find(item => item.id === block)?.label ?? "";
  return (
    <>
      <label>Text Block
        <select name="block" value={block} onChange={event => setBlock(event.target.value)}>
          {blocks.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <BlockControls key={block} initial={initial[block] ?? {}} label={label} background={background} />
    </>
  );
}

function BlockControls({ initial, label, background }: { initial: TextStyle; label: string; background: string | null }) {
  const [font, setFont] = useState<keyof typeof fonts | "">(initial.font ?? "");
  const [size, setSize] = useState(initial.size?.toString() ?? "");
  const [customColor, setCustomColor] = useState(Boolean(initial.color));
  const [color, setColor] = useState(initial.color ?? "#252a25");
  return (
    <>
      <label>Font Family
        <select name="font" value={font} onChange={event => setFont(event.target.value as keyof typeof fonts | "")}>
          <option value="">Default</option>
          {Object.entries(fonts).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </label>
      <label>Font Size in Pixels (Optional)
        <input name="size" type="number" min={12} max={110} value={size} onChange={event => setSize(event.target.value)} />
      </label>
      <label className="admin-inline-check">
        <input type="checkbox" name="customColor" checked={customColor} onChange={event => setCustomColor(event.target.checked)} />
        Use Custom Text Color
      </label>
      <label>Text Color<input type="color" name="color" value={color} disabled={!customColor}
        onChange={event => setColor(event.target.value)} /></label>
      <div className="admin-type-preview" style={{ background: background ?? undefined,
        fontFamily: font ? fonts[font].css : undefined,
        fontSize: size ? "min(" + Math.max(12, Math.min(110, Number(size))) + "px, 13vw)" : undefined,
        color: customColor ? color : background ? foregroundForBackground(background) : undefined }}>
        {label}
      </div>
    </>
  );
}
