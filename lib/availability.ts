const dayFormat = /^\d{4}-\d{2}-\d{2}$/;
const zonedTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const emptyAvailability = { slots: {}, validUntil: null };

type Availability = { slots: Record<string, number>; validUntil: number | null };

function isCalendarDay(value: string): boolean {
  if (!dayFormat.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function readAvailability(feed: unknown, today: string, now: number): Availability {
  if (!feed || typeof feed !== "object" || !("validUntil" in feed) || !("openSlots" in feed)) return emptyAvailability;
  const { validUntil, openSlots } = feed;
  const deadline = typeof validUntil === "string" && zonedTimestamp.test(validUntil) &&
    isCalendarDay(validUntil.slice(0, 10)) ? Date.parse(validUntil) : NaN;
  if (!(deadline > now)) return emptyAvailability;
  if (!openSlots || typeof openSlots !== "object" || Array.isArray(openSlots)) return emptyAvailability;

  const [year, month] = today.split("-").map(Number);
  const through = new Date(Date.UTC(year, month + 2, 0)).toISOString().slice(0, 10);
  const slots = Object.fromEntries(
    Object.entries(openSlots).filter(([date, count]) => {
      if (date < today || date > through) return false;
      return isCalendarDay(date) &&
        typeof count === "number" && Number.isSafeInteger(count) && count >= 0;
    }),
  );
  return { slots, validUntil: deadline };
}

export async function getAvailability(today: string): Promise<Availability> {
  const feed = process.env.DOG_DEN_SLOT_FEED_URL;
  if (!feed) return emptyAvailability;

  try {
    const target = new URL(feed);
    if (target.protocol !== "https:") return emptyAvailability;
    const response = await fetch(target, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? readAvailability(await response.json(), today, Date.now()) : emptyAvailability;
  } catch {
    return emptyAvailability;
  }
}
