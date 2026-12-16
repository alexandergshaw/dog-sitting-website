"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export function BrandFile({ label, size }: { label: string; size: number }) {
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <>
      <label>New {label}
        <input name="image" type="file" accept="image/png,image/webp,image/jpeg" required onChange={event => {
          const [file] = event.currentTarget.files ?? [];
          setPreview(file && /^image\/(png|webp|jpeg)$/.test(file.type) ? URL.createObjectURL(file) : "");
        }} />
      </label>
      {preview && <Image alt={"Preview of the new " + label} src={preview} width={size} height={size} unoptimized />}
    </>
  );
}
