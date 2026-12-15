import { type CalendarPlans, omahaToday, publicSlots } from "@/lib/availability";
import { readAdminDocument, storageConfigured } from "@/lib/admin-store";
import { googleServiceEmail, readGoogleSettings, recentGoogleBookings } from "@/lib/google-calendar";
import { defaultLibrary, type PhotoLibrary, publicPhotos } from "@/lib/site-photos";

export const calendarPath = "calendar/plans-v1.json";
export const photosPath = "photos/library-v1.json";

export function readCalendar() {
  return readAdminDocument<CalendarPlans>(calendarPath, {});
}

export function readPhotoLibrary() {
  return readAdminDocument<PhotoLibrary>(photosPath, defaultLibrary);
}

async function siteAvailability(today: string) {
  const [{ data: plans }, { data: google }] = await Promise.all([readCalendar(), readGoogleSettings()]);
  if (!google.bookingCalendarId) return { slots: publicSlots(plans, today), canRequest: false };
  if (!googleServiceEmail()) return { slots: {}, canRequest: false };
  const booked = await recentGoogleBookings(google, today);
  return booked ? { slots: publicSlots(plans, today, booked), canRequest: true } :
    { slots: {}, canRequest: false };
}

export async function getSiteContent() {
  const publishedAt = Date.now();
  const today = omahaToday(new Date(publishedAt));
  const fallback = { today, publishedAt, slots: {}, canRequest: false, photos: publicPhotos(defaultLibrary) };
  if (!storageConfigured()) return fallback;
  const [calendar, photos] = await Promise.allSettled([
    siteAvailability(today),
    readPhotoLibrary().then(({ data }) => publicPhotos(data)),
  ]);
  return {
    today,
    publishedAt,
    ...(calendar.status === "fulfilled" ? calendar.value : { slots: fallback.slots, canRequest: false }),
    photos: photos.status === "fulfilled" ? photos.value :
      { hero: undefined, george: undefined, milo: undefined, gallery: [] },
  };
}
