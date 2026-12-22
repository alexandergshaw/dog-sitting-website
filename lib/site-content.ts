import { cache } from "react";
import { type CalendarPlans, type DayPlan, initialAvailabilityRange, omahaToday, publicSlots, serviceLimits } from "./availability";
import { readAdminDocument, storageConfigured } from "./admin-store";
import { defaultBookingHours, validBookingHours } from "./booking-hours";
import { googleBookings, googleServiceEmail, readGoogleSettings, recentGoogleBookings } from "./google-calendar";
import { defaultLibrary, type PhotoLibrary, publicPhotos } from "./site-photos";
import { defaultRates, defaultReviews, publishedReviews, readCustomerReviews, readRates } from "./site-editor";
import { appearancePath, appearanceWithServices, defaultAppearance } from "./site-appearance";
import { typographyPath, type Typography } from "./site-typography";

export const calendarPath = "calendar/plans-v1.json";
export const calendarDefaultPath = "calendar/default-capacity-v1.json";
export const bookingHoursPath = "calendar/booking-hours-v1.json";
export const photosPath = "photos/library-v1.json";

export function readCalendar() {
  return readAdminDocument<CalendarPlans>(calendarPath, {});
}

export function readCalendarDefault() {
  return readAdminDocument<DayPlan | null>(calendarDefaultPath, null);
}

export async function readBookingHours() {
  const result = await readAdminDocument(bookingHoursPath, defaultBookingHours);
  if (!validBookingHours(result.data)) throw new Error("Invalid booking hours.");
  return result;
}

export async function readCalendarCapacity() {
  const [plans, dailyDefault] = await Promise.all([readCalendar(), readCalendarDefault()]);
  return { plans: plans.data, dailyDefault: dailyDefault.data };
}

export function readPhotoLibrary() {
  return readAdminDocument<PhotoLibrary>(photosPath, defaultLibrary);
}

export async function readAppearance() {
  const { data, revision } = await readAdminDocument(appearancePath, defaultAppearance);
  return { data: appearanceWithServices(data), revision };
}

export const publicAppearance = cache(async () => {
  if (!storageConfigured()) return defaultAppearance;
  const result = await readAppearance().catch(() => null);
  return result?.data ?? defaultAppearance;
});

export function readTypography() {
  return readAdminDocument<Typography>(typographyPath, {});
}

export const publicTypography = cache(async () => {
  if (!storageConfigured()) return {};
  return (await readTypography().catch(() => null))?.data ?? {};
});

export async function siteAvailability(today: string, fresh = false, range = initialAvailabilityRange(today)) {
  const first = range.first < today ? today : range.first;
  if (first > range.last) return { slots: {}, canRequest: false };
  const [{ plans, dailyDefault }, { data: google }] = await Promise.all([readCalendarCapacity(), readGoogleSettings()]);
  if (!google.bookingCalendarId) return { slots: publicSlots(plans, today, {}, dailyDefault, range), canRequest: false };
  if (!googleServiceEmail()) return { slots: {}, canRequest: false };
  const booked = fresh ? (await googleBookings(google, first, range.last)).byDate : await recentGoogleBookings(google, first, range.last);
  return booked ? { slots: publicSlots(plans, today, booked, dailyDefault, range), limits: serviceLimits(dailyDefault), canRequest: true } :
    { slots: {}, canRequest: false };
}

export async function getSiteContent() {
  const publishedAt = Date.now();
  const today = omahaToday(new Date(publishedAt));
  const fallback = {
    today, publishedAt, slots: {}, limits: null, canRequest: false, photos: publicPhotos(defaultLibrary),
    rates: defaultRates, reviews: defaultReviews, hours: defaultBookingHours,
  };
  if (!storageConfigured()) return fallback;
  const [calendar, photos, rates, reviews, hours] = await Promise.allSettled([
    siteAvailability(today),
    readPhotoLibrary().then(({ data }) => publicPhotos(data)),
    readRates().then(({ data }) => data),
    readCustomerReviews().then(({ data }) => publishedReviews(data)),
    readBookingHours(),
  ]);
  return {
    today,
    publishedAt,
    ...(calendar.status === "fulfilled" ? calendar.value : { slots: fallback.slots, canRequest: false }),
    limits: calendar.status === "fulfilled" ? calendar.value.limits ?? null : null,
    photos: photos.status === "fulfilled" ? photos.value :
      { hero: undefined, george: undefined, milo: undefined, gallery: [] },
    rates: rates.status === "fulfilled" ? rates.value : { boarding: null, daycare: null },
    reviews: reviews.status === "fulfilled" ? reviews.value : [],
    hours: hours.status === "fulfilled" ? hours.value.data : null,
  };
}
