"use server";

import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import sharp from "sharp";
import { adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured, writeAdminDocument } from "@/lib/admin-store";
import { appearanceFromForm, appearancePath } from "@/lib/site-appearance";
import { readAppearance, readTypography } from "@/lib/site-content";
import { brandBlob, brandPath, brandSlot, readBrand } from "@/lib/site-brand";
import { isSupportedRaster } from "@/lib/site-images";
import { textSelector, textStyleFromForm, typographyPath } from "@/lib/site-typography";
import {
  formText, maxReviews, ratesFromForm, ratesPath, readCustomerReviews, readRates, reviewFromForm, reviewsPath,
  updateReviewVisibility,
} from "@/lib/site-editor";

export async function saveRates(form: FormData) {
  await requireEditor();
  const next = ratesFromForm(form);
  if (!next) returnTo("rates", "invalid-rates");
  const saved = await update("rates", async () => {
    const current = await readRates();
    return current.revision === formText(form, "revision") && await writeAdminDocument(ratesPath, next, current.revision);
  });
  returnTo("rates", saved);
}

export async function changeReviews(form: FormData) {
  await requireEditor();
  const intent = formText(form, "intent");
  const id = formText(form, "id");
  const review = intent === "add" ? reviewFromForm(form) : null;
  if (!review && (intent !== "remove" || !id)) returnTo("reviews", "invalid-review");

  const status = await update("reviews", async () => {
    const { data: reviews, revision } = await readCustomerReviews();
    if (revision !== formText(form, "revision")) return false;
    if (review && reviews.length >= maxReviews) return "review-limit";
    if (!review && !reviews.some(item => item.id === id)) return "invalid-review";
    const next = review ? [...reviews, { ...review, id: randomUUID(), hidden: formText(form, "hidden") === "on" }] :
      reviews.filter(item => item.id !== id);
    return writeAdminDocument(reviewsPath, next, revision);
  });
  returnTo("reviews", status);
}

export async function saveReviewVisibility(form: FormData) {
  await requireEditor();
  const status = await update("reviews", async () => {
    const { data: reviews, revision } = await readCustomerReviews();
    if (revision !== formText(form, "revision")) return false;
    const next = updateReviewVisibility(reviews, form.getAll("visibleReview"));
    if (!next) return "invalid-review";
    return writeAdminDocument(reviewsPath, next, revision);
  });
  returnTo("reviews", status);
}

export async function saveAppearance(form: FormData) {
  await requireEditor();
  const next = appearanceFromForm(form);
  if (!next) returnTo("appearance", "invalid-appearance");
  const result = await update("appearance", async () => {
    const current = await readAppearance();
    return current.revision === formText(form, "revision") &&
      await writeAdminDocument(appearancePath, next, current.revision);
  });
  returnTo("appearance", result);
}

export async function changeBrand(form: FormData) {
  await requireEditor();
  const slot = formText(form, "slot");
  const intent = formText(form, "intent");
  if (!brandSlot(slot) || (intent !== "upload" && intent !== "reset")) returnTo("brand", "invalid-brand-upload");
  let asset: Buffer | undefined;
  if (intent === "upload") {
    const file = form.get("image");
    if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024) returnTo("brand", "invalid-brand-upload");
    try {
      const bytes = Buffer.from(await file.arrayBuffer());
      if (!isSupportedRaster(bytes)) throw new Error("Unsupported image signature");
      const image = sharp(bytes, { limitInputPixels: 8_000_000, failOn: "error" });
      const { format, pages } = await image.metadata();
      if (!format || !["png", "webp", "jpeg"].includes(format) || (pages ?? 1) !== 1) throw new Error("Unsupported raster image");
      const size = slot === "favicon" ? 128 : 256;
      asset = await image.rotate().resize(size, size, { fit: "contain", background: "#0000" }).png().toBuffer();
    } catch {
      returnTo("brand", "invalid-brand-upload");
    }
  }

  const status = await update("brand", async () => {
    const { data, revision } = await readBrand();
    if (revision !== formText(form, "revision")) return false;
    const id = asset ? randomUUID() : null;
    const previous = data[slot];
    if (id && asset) await put(brandBlob(slot, id), asset, { access: "private", contentType: "image/png" });
    const saved = await writeAdminDocument(brandPath, { ...data, [slot]: id }, revision);
    if (!saved && id) await del(brandBlob(slot, id)).catch(() => undefined);
    if (saved && previous) await del(brandBlob(slot, previous)).catch(() => undefined);
    return saved;
  });
  returnTo("brand", status);
}

export async function saveTypography(form: FormData) {
  await requireEditor();
  const block = formText(form, "block");
  const reset = formText(form, "intent") === "reset";
  const style = reset ? {} : textStyleFromForm(form);
  if (!textSelector(block) || !style) returnTo("typography", "invalid-typography");
  const status = await update("typography", async () => {
    if (block.startsWith("review:")) {
      const [, id] = block.split(":");
      if (!(await readCustomerReviews()).data.some(review => review.id === id)) return "invalid-typography";
    }
    const current = await readTypography();
    if (current.revision !== formText(form, "revision")) return false;
    const next = { ...current.data };
    if (style.font || style.size || style.color) next[block] = style;
    else delete next[block];
    return writeAdminDocument(typographyPath, next, current.revision);
  });
  returnTo("typography", status);
}

async function requireEditor() {
  if (!await adminSignedIn()) redirect("/admin?status=signin");
  if (!storageConfigured()) redirect("/admin?status=storage");
}

function returnTo(section: string, status: string): never {
  redirect("/admin?" + new URLSearchParams({ section, status }));
}

async function update(section: string, change: () => Promise<boolean | string>) {
  let result: boolean | string;
  try {
    result = await change();
  } catch {
    returnTo(section, "storage");
  }
  if (result === true) revalidatePath("/", ["appearance", "brand", "typography"].includes(section) ? "layout" : "page");
  return typeof result === "string" ? result : result ? "saved" : "conflict";
}
