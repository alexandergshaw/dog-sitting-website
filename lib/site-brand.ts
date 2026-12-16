import { cache } from "react";
import { readAdminDocument, storageConfigured } from "./admin-store";

export type BrandSlot = "logo" | "favicon";
type Brand = Record<BrandSlot, string | null>;
const defaultBrand: Brand = { logo: null, favicon: null };
export const brandPath = "site/brand-v1.json";
export const defaultMark = "/omaha-dog-den-logo-transparent.png";

export function brandSlot(value: unknown): value is BrandSlot {
  return value === "logo" || value === "favicon";
}

export function brandId(value: string) {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
}

export function readBrand() {
  return readAdminDocument(brandPath, defaultBrand);
}

export const publicBrand = cache(async () => {
  if (!storageConfigured()) return defaultBrand;
  return (await readBrand().catch(() => null))?.data ?? defaultBrand;
});

export function brandUrl(brand: Brand, slot: BrandSlot) {
  return brand[slot] ? "/api/site-brand/" + slot + "/" + brand[slot] : defaultMark;
}

export function brandBlob(slot: BrandSlot, id: string) {
  return "site/brand/" + slot + "/" + id + ".png";
}
