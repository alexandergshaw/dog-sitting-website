"use server";

import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { adminSignedIn, endAdminSession, startAdminSession } from "@/lib/admin-auth";
import { storageConfigured, writeAdminDocument } from "@/lib/admin-store";
import { calendarDayCount, datesInRange, omahaToday, readDayPlan } from "@/lib/availability";
import { validBookingHours } from "@/lib/booking-hours";
import { scheduleDate } from "@/lib/schedule-obligations";
import { beginCalendarEdit, finishCalendarEdit, stillCalendarEditing } from "@/lib/booking-requests";
import { bookingHoursPath, calendarDefaultPath, calendarPath, photosPath, readBookingHours, readCalendar, readCalendarDefault, readPhotoLibrary } from "@/lib/site-content";
import { defaultPhotos, photoIsPublic, photoPlacements, type PhotoLibrary } from "@/lib/site-photos";
import { isSupportedRaster } from "@/lib/site-images";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function returnTo(section: "calendar" | "photos", status: string, date?: string): never {
  const params = new URLSearchParams({ section, status });
  if (date) params.set("date", date);
  if (section === "calendar") params.set("edit", "capacity");
  const fragment = section === "calendar" ? "#capacity-settings" : "";
  redirect("/admin?" + params.toString() + fragment);
}

async function requireAdmin() {
  if (!await adminSignedIn()) redirect("/admin?status=signin");
  if (!storageConfigured()) redirect("/admin?status=storage");
}

export async function signIn(form: FormData) {
  const id = field(form, "request");
  const query = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ?
    new URLSearchParams({ section: "bookings", request: id }) : new URLSearchParams();
  if (!await startAdminSession(field(form, "accessKey"))) query.set("status", "invalid-key");
  redirect("/admin" + (query.size ? "?" + query : ""));
}

export async function signOut() {
  await endAdminSession();
  redirect("/admin");
}

export async function saveBookingHours(form: FormData) {
  await requireAdmin();
  const params = new URLSearchParams({ section: "calendar", edit: "hours" });
  const date = scheduleDate(field(form, "date"), omahaToday());
  if (date) params.set("date", date);
  const next = {
    dropoffStart: form.get("dropoffStart"), dropoffEnd: form.get("dropoffEnd"),
    pickupStart: form.get("pickupStart"), pickupEnd: form.get("pickupEnd"),
  };
  let status = "invalid-hours";
  if (validBookingHours(next)) {
    try {
      const { revision } = await readBookingHours();
      status = revision === form.get("revision") && await writeAdminDocument(bookingHoursPath, next, revision)
        ? "saved" : "conflict";
    } catch {
      status = "storage";
    }
  }
  if (status === "saved") revalidatePath("/");
  params.set("status", status);
  redirect("/admin?" + params.toString() + "#booking-hours");
}

export async function saveCalendarDefault(form: FormData) {
  await requireAdmin();
  const today = omahaToday();
  const selected = field(form, "date");
  const date = datesInRange(selected, selected, today).length ? selected : undefined;
  const clear = form.get("intent") === "clear";
  const next = clear ? null : readDayPlan(form, true);
  if (!clear && !next) returnTo("calendar", "invalid-count", date);

  let outcome = "storage";
  let edit: string | null = null;
  try {
    edit = await beginCalendarEdit();
    if (!edit) {
      outcome = "calendar-busy";
    } else {
      const current = await readCalendarDefault();
      if (!await stillCalendarEditing(edit)) outcome = "calendar-busy";
      else if (current.revision !== field(form, "revision")) outcome = "conflict";
      else outcome = await writeAdminDocument(calendarDefaultPath, next, current.revision) ? "saved" : "conflict";
    }
  } catch {
    // Keep the prior daily default if storage cannot confirm this edit.
  } finally {
    if (edit) await finishCalendarEdit(edit).catch(() => undefined);
  }
  if (outcome === "saved") revalidatePath("/");
  returnTo("calendar", outcome, date);
}

export async function saveCalendar(form: FormData) {
  await requireAdmin();
  const today = omahaToday();
  const date = field(form, "date");
  const end = field(form, "end") || date;
  // The bulk edit limit applies to owner overrides only.
  if (calendarDayCount(date, end, today) > 366) returnTo("calendar", "invalid-date");
  const dates = datesInRange(date, end, today);
  if (dates.length === 0) returnTo("calendar", "invalid-date");
  const clear = form.get("intent") === "clear";
  const plan = readDayPlan(form);
  if (!clear && !plan) returnTo("calendar", "invalid-count", date);

  let outcome = "storage";
  let edit: string | null = null;
  try {
    edit = await beginCalendarEdit();
    const current = await readCalendar();
    if (!edit || !await stillCalendarEditing(edit)) {
      outcome = "calendar-busy";
    } else if (current.revision !== field(form, "revision")) {
      outcome = "conflict";
    } else {
      const next = Object.fromEntries(Object.entries(current.data).filter(([day]) => day >= today));
      for (const day of dates) {
        if (clear) delete next[day];
        else if (plan) next[day] = plan;
      }
      outcome = await writeAdminDocument(calendarPath, next, current.revision) ? "saved" : "conflict";
    }
  } catch {
    // Keep the saved document intact if storage is unavailable.
  } finally {
    if (edit) await finishCalendarEdit(edit).catch(() => undefined);
  }
  if (outcome === "saved") revalidatePath("/");
  returnTo("calendar", outcome, date);
}

export async function savePhotos(form: FormData) {
  await requireAdmin();
  let outcome = "storage";
  try {
    const current = await readPhotoLibrary();
    const ids = new Set([...defaultPhotos, ...current.data.uploaded].map((photo) => photo.id));
    const picks = photoPlacements.map((placement) => field(form, placement));
    const gallery = [...new Set(form.getAll("gallery").map(String))];
    if (current.revision !== field(form, "revision")) {
      outcome = "conflict";
    } else if (picks.some((id) => id !== "" && !ids.has(id)) || gallery.some((id) => !ids.has(id))) {
      outcome = "invalid-photo";
    } else {
      const [hero, george, milo] = picks;
      const selected = { hero, george, milo, gallery };
      outcome = await writeAdminDocument(photosPath, { ...current.data, selected }, current.revision) ? "saved" : "conflict";
    }
  } catch {
    // The public site keeps using the previously saved photo selection.
  }
  if (outcome === "saved") revalidatePath("/");
  returnTo("photos", outcome);
}

export async function uploadPhoto(form: FormData) {
  await requireAdmin();
  const file = form.get("photo");
  const alt = field(form, "alt");
  const caption = field(form, "caption");
  if (!(file instanceof File) || file.size === 0 || file.size > 3 * 1024 * 1024 ||
      !alt || alt.length > 160 || caption.length > 160) returnTo("photos", "invalid-upload");

  let image: Buffer;
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isSupportedRaster(bytes)) throw new Error("Unsupported image signature");
    const raster = sharp(bytes, { limitInputPixels: 32_000_000, failOn: "error" });
    const { format, pages } = await raster.metadata();
    if ((format !== "jpeg" && format !== "png" && format !== "webp") || (pages ?? 1) > 1) {
      throw new Error("Unsupported raster image");
    }
    image = await raster.rotate().resize({
      width: 1600, height: 1600, fit: "inside", withoutEnlargement: true,
    }).webp({ quality: 85 }).toBuffer();
  } catch {
    returnTo("photos", "invalid-upload");
  }

  const id = randomUUID();
  const path = "photos/uploads/" + id + ".webp";
  let outcome = "storage";
  try {
    const current = await readPhotoLibrary();
    if (current.revision !== field(form, "revision")) {
      outcome = "conflict";
    } else if (current.data.uploaded.length >= 50) {
      outcome = "photo-limit";
    } else {
      const next: PhotoLibrary = {
        ...current.data,
        uploaded: [...current.data.uploaded, { id, src: "/api/site-photos/" + id, alt, caption, uploaded: true }],
      };
      await put(path, image, { access: "private", contentType: "image/webp" });
      const saved = await writeAdminDocument(photosPath, next, current.revision);
      outcome = saved ? "uploaded" : "conflict";
      if (!saved) await del(path).catch(() => undefined);
    }
  } catch {
    // The image cannot be displayed until its library entry is saved.
  }
  returnTo("photos", outcome);
}

export async function deletePhoto(form: FormData) {
  await requireAdmin();
  const id = field(form, "id");
  let outcome = "storage";
  try {
    const current = await readPhotoLibrary();
    const remaining = current.data.uploaded.filter((photo) => photo.id !== id);
    if (current.revision !== field(form, "revision")) {
      outcome = "conflict";
    } else if (remaining.length === current.data.uploaded.length || photoIsPublic(id, current.data.selected)) {
      outcome = "invalid-photo";
    } else {
      const saved = await writeAdminDocument(photosPath, { ...current.data, uploaded: remaining }, current.revision);
      outcome = saved ? "removed" : "conflict";
      if (saved) await del("photos/uploads/" + id + ".webp").catch(() => undefined);
    }
  } catch {
    // Keep the library entry when its update could not be confirmed.
  }
  returnTo("photos", outcome);
}
