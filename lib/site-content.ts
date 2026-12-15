import { type CalendarPlans, omahaToday, publicSlots } from "@/lib/availability";
import { readAdminDocument, storageConfigured } from "@/lib/admin-store";
import { defaultLibrary, type PhotoLibrary, publicPhotos } from "@/lib/site-photos";

export const calendarPath = "calendar/plans-v1.json";
export const photosPath = "photos/library-v1.json";

export function readCalendar() {
  return readAdminDocument<CalendarPlans>(calendarPath, {});
}

export function readPhotoLibrary() {
  return readAdminDocument<PhotoLibrary>(photosPath, defaultLibrary);
}

export async function getSiteContent() {
  const publishedAt = Date.now();
  const today = omahaToday(new Date(publishedAt));
  const fallback = { today, publishedAt, slots: {}, photos: publicPhotos(defaultLibrary) };
  if (!storageConfigured()) return fallback;
  const [calendar, photos] = await Promise.allSettled([
    readCalendar().then(({ data }) => publicSlots(data, today)),
    readPhotoLibrary().then(({ data }) => publicPhotos(data)),
  ]);
  return {
    today,
    publishedAt,
    slots: calendar.status === "fulfilled" ? calendar.value : fallback.slots,
    photos: photos.status === "fulfilled" ? photos.value :
      { hero: undefined, george: undefined, milo: undefined, gallery: [] },
  };
}
