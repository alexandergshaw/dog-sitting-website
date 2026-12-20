"use client";

import { useState, type FormEvent } from "react";
import { uploadPhoto } from "./actions";

const maxUpload = 3 * 1024 * 1024;

export function PhotoUpload({ revision }: { revision: string }) {
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState("");

  async function prepare(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const input = form.elements.namedItem("photo") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || file.size <= maxUpload) return;
    event.preventDefault();
    if (preparing) return;
    if (file.size > 20 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("Choose a JPEG, PNG, or WebP image under 20 MB.");
      return;
    }

    setMessage("Preparing photo…");
    setPreparing(true);
    try {
      const image = await createImageBitmap(file);
      const width = image.width;
      const height = image.height;
      const ratio = Math.min(1, 1600 / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      const context = canvas.getContext("2d");
      if (context) context.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      if (!context) throw new Error("Image conversion unavailable");
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.88));
      if (!blob || blob.size > maxUpload) throw new Error("Could not resize image");
      const files = new DataTransfer();
      files.items.add(new File([blob], "dog-photo.webp", { type: blob.type }));
      input.files = files.files;
      form.requestSubmit();
    } catch {
      setMessage("This image could not be resized. Choose a JPEG, PNG, or WebP under 3 MB.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <form className="admin-form" action={uploadPhoto} onSubmit={prepare}>
      <input type="hidden" name="revision" value={revision} />
      <label>Photo
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required />
      </label>
      <label>Image Description
        <input name="alt" type="text" maxLength={160} required aria-describedby="photo-alt-help" />
      </label>
      <p id="photo-alt-help" className="admin-help">Describe what someone would see, such as George resting on the deck.</p>
      <label>Photo Caption (Optional)<input name="caption" type="text" maxLength={160} /></label>
      <button className="button" type="submit" disabled={preparing}>Upload Photo</button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
