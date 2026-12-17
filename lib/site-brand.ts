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
  if (slot === "favicon") return brand.favicon ? "/api/site-brand/favicon/" + brand.favicon + "?backing=circle&v=2" : "/favicon-circle?v=2";
  return brand.logo ? "/api/site-brand/logo/" + brand.logo : defaultMark;
}

export function brandBlob(slot: BrandSlot, id: string) {
  return "site/brand/" + slot + "/" + id + ".png";
}
