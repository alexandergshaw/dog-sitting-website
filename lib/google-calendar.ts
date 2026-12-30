import { getVercelOidcToken } from "@vercel/oidc";
import { Temporal } from "@js-temporal/polyfill";
import { type AuthClient, IdentityPoolClient, JWT } from "google-auth-library";
import { unstable_cache } from "next/cache";
import { advanceBookingDate, calendarDayCount, finalCalendarDate, initialAvailabilityRange, weeklyRule } from "./availability";
import { daycareVisitDetails, handoffWindow, omahaTimeZone, weeklyHandoffRule, type BookingDetails } from "./booking-details";
import type { VisitInstances, VisitSchedule, VisitTimes } from "./booking-visit";
import { readAdminDocument } from "./admin-store";
import { type GoogleEvent, type GoogleSettings, indexGoogleBookings, roverHandoffLookaroundDays, serviceLabel, shiftDay } from "./google-bookings";

const api = "https://www.googleapis.com/calendar/v3/calendars/";
const scope = "https://www.googleapis.com/auth/calendar.events";
export const googleSettingsPath = "calendar/google-settings-v1.json";
export const googleBookingsTag = "omaha-google-bookings";
const emptySettings: GoogleSettings = {
  bookingCalendarId: "", roverCalendarId: "", boardingText: "boarding",
  daycareText: "daycare", confirmedText: "", oneDogPerBooking: false,
};

type CalendarCredentials = { value: string; client: AuthClient; email: string };
let auth: CalendarCredentials | undefined;

function credentials() {
  const audience = process.env.DOG_DEN_GOOGLE_WORKLOAD_AUDIENCE;
  const email = process.env.DOG_DEN_GOOGLE_SERVICE_EMAIL;
  if (audience || email) {
    if (!audience || !email ||
        !/^\/\/iam\.googleapis\.com\/projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/.test(audience) ||
        !/^[a-z\d-]+@[a-z\d-]+\.iam\.gserviceaccount\.com$/.test(email)) return null;
    const value = audience + ":" + email;
    if (auth?.value === value) return auth;
    auth = {
      value, email,
      client: new IdentityPoolClient({
        type: "external_account",
        audience,
        subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
        token_url: "https://sts.googleapis.com/v1/token",
        service_account_impersonation_url: "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" +
          encodeURIComponent(email) + ":generateAccessToken",
        subject_token_supplier: { getSubjectToken: () => getVercelOidcToken({ audience: "https:" + audience }) },
        scopes: [scope],
      }),
    };
    return auth;
  }

  const value = process.env.DOG_DEN_GOOGLE_SERVICE_ACCOUNT;
  if (!value) return null;
  if (auth?.value === value) return auth;
  try {
    const json = JSON.parse(value);
    if (json.type !== "service_account" || typeof json.client_email !== "string" ||
        !json.client_email.endsWith(".iam.gserviceaccount.com") || typeof json.private_key !== "string") {
      return null;
    }
    auth = {
      value, email: json.client_email,
      client: new JWT({ email: json.client_email, key: json.private_key, scopes: [scope] }),
    };
    return auth;
  } catch {
    return null;
  }
}

export function googleServiceEmail() {
  return credentials()?.email;
}

export function readGoogleSettings() {
  return readAdminDocument(googleSettingsPath, emptySettings);
}

function eventsUrl(calendarId: string) {
  return api + encodeURIComponent(calendarId) + "/events";
}

class GoogleCalendarError extends Error {
  constructor(readonly status: number) {
    super("Google Calendar rejected the request");
  }
}

async function authorized<T>(url: string, data?: GoogleEvent, deadline?: AbortSignal,
  mutation?: { method: "PATCH" | "DELETE"; etag: string }): Promise<T> {
  const configured = credentials();
  if (!configured) throw new Error("Google Calendar service account is unavailable");
  const signal = deadline ? AbortSignal.any([deadline, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  signal.throwIfAborted();
  const tokenRequest = configured.client.getAccessToken();
  const { token } = await new Promise<Awaited<typeof tokenRequest>>((resolve, reject) => {
    const aborted = () => reject(signal.reason);
    signal.addEventListener("abort", aborted, { once: true });
    void tokenRequest.then(resolve, reject).finally(() => signal.removeEventListener("abort", aborted));
  });
  if (!token) throw new Error("Google Calendar authorization failed");
  const response = await fetch(url, {
    method: mutation?.method ?? (data ? "POST" : "GET"),
    headers: { Authorization: "Bearer " + token, ...(data ? { "Content-Type": "application/json" } : {}),
      ...(mutation ? { "If-Match": mutation.etag } : {}) },
    body: data && JSON.stringify(data),
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new GoogleCalendarError(response.status);
  if (response.status === 204 && mutation?.method === "DELETE") return undefined as T;
  return response.json() as Promise<T>;
}

async function events(calendarId: string, start: string, end: string, mustWrite: boolean, signal: AbortSignal, rover = false) {
  const results: GoogleEvent[] = [];
  const pages = new Set<string>();
  let pageToken: string | undefined;
  const upperDay = advanceBookingDate(end, rover ? roverHandoffLookaroundDays : 2);
  const timeMax = upperDay + (upperDay === finalCalendarDate ? "T23:59:59Z" : "T00:00:00Z");
  do {
    const query = new URLSearchParams({
      timeMin: shiftDay(start, rover ? -roverHandoffLookaroundDays : -1) + "T00:00:00Z",
      timeMax,
      timeZone: "America/Chicago",
      singleEvents: "true",
      showDeleted: "false",
      maxResults: "250",
      fields: "accessRole,nextPageToken,items(id,status,summary,start,end,extendedProperties/private" +
        (rover ? ",description)" : ")"),
    });
    if (pageToken) query.set("pageToken", pageToken);
    const data = await authorized<{ accessRole?: string; nextPageToken?: string; items?: GoogleEvent[] }>(
      eventsUrl(calendarId) + "?" + query, undefined, signal,
    );
    const roles = mustWrite ? ["writer", "owner"] : ["reader", "writer", "writerWithoutPrivateAccess", "owner"];
    if (!data.accessRole || !roles.includes(data.accessRole)) throw new Error("Google Calendar access is insufficient");
    results.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
    if (results.length > 2000 || (pageToken && (pages.has(pageToken) || pages.size >= 20))) {
      throw new Error("Google Calendar response exceeded booking limits");
    }
    if (pageToken) pages.add(pageToken);
  } while (pageToken);
  return results;
}

export function readRoverSchedule(calendarId: string, from: string, through: string) {
  return events(calendarId, from, through, false, AbortSignal.timeout(8000), true);
}

export async function googleBookings(settings: GoogleSettings, today: string, through = initialAvailabilityRange(today).last) {
  const days = calendarDayCount(today, through, today);
  if (!days) throw new Error("Invalid Calendar availability range");
  // Google expands recurring events. Bound each query and share a deadline
  // across the entire private check. A failed window rejects the whole read.
  const signal = AbortSignal.timeout(16_000);
  const windowDays = 92;
  const byDate: ReturnType<typeof indexGoogleBookings> = {};
  const batchDays = 4 * windowDays;
  for (let batch = 0; batch < days; batch += batchDays) {
    signal.throwIfAborted();
    const windows = [];
    for (let offset = batch; offset < Math.min(days, batch + batchDays); offset += windowDays) {
      const start = advanceBookingDate(today, offset);
      const end = advanceBookingDate(today, Math.min(days, offset + windowDays) - 1);
      windows.push(bookingWindow(settings, start, end, signal));
    }
    Object.assign(byDate, ...await Promise.all(windows));
  }
  return { byDate, verifiedAt: Date.now() };
}

async function bookingWindow(settings: GoogleSettings, today: string, through: string, signal: AbortSignal) {
  const separateRover = settings.roverCalendarId && settings.roverCalendarId !== settings.bookingCalendarId;
  const [website, rover] = await Promise.all([
    events(settings.bookingCalendarId, today, through, true, signal, settings.roverCalendarId === settings.bookingCalendarId),
    separateRover ? events(settings.roverCalendarId, today, through, false, signal, true) : [],
  ]);
  return indexGoogleBookings([
    { events: website, canBeRover: settings.roverCalendarId === settings.bookingCalendarId },
    { events: rover, canBeRover: true },
  ], settings, today, through);
}

const cachedGoogleBookings = unstable_cache(
  googleBookings,
  ["omaha-dog-den-google-calendar-bookings-v3"], { revalidate: 90, tags: [googleBookingsTag] },
);

export async function recentGoogleBookings(settings: GoogleSettings, today: string, through = initialAvailabilityRange(today).last) {
  try {
    const cached = await cachedGoogleBookings(settings, today, through);
    if (cached && Date.now() - cached.verifiedAt <= 180_000) return cached.byDate;
    // After a quiet period, Next can return its old result while it revalidates.
    // Check synchronously before telling visitors that availability is unavailable.
    return (await googleBookings(settings, today, through)).byDate;
  } catch (error) {
    const reason = error instanceof GoogleCalendarError ? `Google HTTP ${error.status}` :
      error instanceof Error && error.name === "TimeoutError" ? "deadline exceeded" : "calendar read failed";
    console.warn("[booking availability]", reason);
    return null;
  }
}

export type CalendarBooking = VisitSchedule & {
  id: string;
  eventKey?: string;
  dogs: number;
  details?: BookingDetails;
};

function sameBooking(event: GoogleEvent, booking: CalendarBooking) {
  const details = event.extendedProperties?.private;
  return event.status !== "cancelled" && details?.dogDenBooking === booking.id &&
    details.service === booking.service && details.dogs === String(booking.dogs) &&
    event.start?.date === booking.first && event.end?.date === shiftDay(booking.visits ? booking.first : booking.last, 1) &&
    sameRecurrence(event.recurrence, bookingRecurrence(booking));
}

function bookingRecurrence(booking: CalendarBooking) {
  if (booking.ongoing) return [weeklyRule(booking.ongoing)];
  return booking.visits && ["RDATE;VALUE=DATE:" + booking.visits.slice(1).map(date => date.replaceAll("-", "")).join(",")];
}

function sameRecurrence(actual?: string[], expected?: string[]) {
  if (!expected) return !actual?.length;
  if (expected[0]?.startsWith("RRULE:")) {
    const normalize = (rule: string) => rule.slice(6).toUpperCase().split(";")
      .filter(part => part !== "INTERVAL=1" && !/^WKST=(?:MO|TU|WE|TH|FR|SA|SU)$/.test(part))
      .map(part => part.startsWith("BYDAY=") ? "BYDAY=" + part.slice(6).split(",").sort().join(",") : part)
      .sort().join(";");
    return actual?.length === 1 && actual[0].startsWith("RRULE:") && normalize(actual[0]) === normalize(expected[0]);
  }
  const dates = (lines: string[]) => lines.flatMap(line => {
    const [property, values = ""] = line.split(":");
    const [name, ...parameters] = property.split(";");
    if (name !== "RDATE" || parameters.some(parameter => !/^(?:VALUE=DATE(?:-TIME)?|TZID=[A-Za-z0-9_+/-]+)$/.test(parameter))) return ["invalid"];
    const zone = parameters.find(parameter => parameter.startsWith("TZID="))?.slice(5);
    return values.split(",").map(value => {
      if (/^\d{8}(?:T\d{6}Z)?$/.test(value)) return value;
      if (!zone || !/^\d{8}T\d{6}$/.test(value)) return "invalid";
      try {
        return icalUtc(Temporal.PlainDateTime.from(value).toZonedDateTime(zone, { disambiguation: "reject" }).toInstant().toString());
      } catch {
        return "invalid";
      }
    });
  }).sort().join(",");
  return Boolean(actual?.length) && dates(actual!) === dates(expected);
}

function icalUtc(value: string) {
  return new Date(value).toISOString().replace(".000", "").replaceAll(/[-:]/g, "");
}

function eventId(booking: CalendarBooking) {
  return "dogden" + (booking.eventKey ?? booking.id).replaceAll("-", "");
}

export async function googleBookingState(calendarId: string, booking: CalendarBooking): Promise<"missing" | "matching" | "cancelled" | "different"> {
  const events = eventsUrl(calendarId);
  const url = events + "/" + eventId(booking);
  const signal = AbortSignal.timeout(16_000);
  const state = async () => {
    try {
      const data = await authorized<GoogleEvent>(url, undefined, signal);
      if (data.status === "cancelled") return "cancelled";
      return sameBooking(data, booking) ? "matching" : "different";
    } catch (error) {
      if (error instanceof GoogleCalendarError && error.status === 404) return "missing";
      if (error instanceof GoogleCalendarError && error.status === 410) return "cancelled";
      throw error;
    }
  };
  const checkAccess = async () => {
    const { accessRole } = await authorized<{ accessRole?: string }>(
      events + "?maxResults=1&fields=accessRole", undefined, signal,
    );
    if (accessRole !== "writer" && accessRole !== "owner") throw new Error("Google Calendar write access is unavailable");
  };
  const initial = await state();
  if (initial !== "missing") return initial;
  // Google also returns 404 when access to the calendar itself has been lost.
  await checkAccess();
  const rechecked = await state();
  if (rechecked === "missing") await checkAccess();
  return rechecked;
}

export async function writeGoogleBooking(calendarId: string, booking: CalendarBooking) {
  try {
    const data = await authorized<GoogleEvent>(eventsUrl(calendarId) + "?sendUpdates=none", {
      id: eventId(booking),
      summary: "Omaha Dog Den – " + serviceLabel[booking.service],
      start: { date: booking.first, ...(booking.visits && { timeZone: omahaTimeZone }) },
      end: { date: shiftDay(booking.visits ? booking.first : booking.last, 1),
        ...(booking.visits && { timeZone: omahaTimeZone }) },
      recurrence: bookingRecurrence(booking),
      extendedProperties: {
        private: { dogDenBooking: booking.id, service: booking.service, dogs: String(booking.dogs) },
      },
    });
    if (!sameBooking(data, booking)) throw new Error("Google Calendar did not confirm the event");
  } catch (error) {
    if (await googleBookingState(calendarId, booking) !== "matching") throw error;
  }
}

function handoffMatches(event: GoogleEvent, expected: GoogleEvent) {
  const actual = event.extendedProperties?.private;
  const details = expected.extendedProperties?.private;
  const sameTime = (left?: string, right?: string) => !!left && !!right && Date.parse(left) === Date.parse(right);
  const ongoing = expected.recurrence?.[0]?.startsWith("RRULE:");
  return event.status !== "cancelled" && actual?.dogDenBooking === details?.dogDenBooking &&
    actual?.dogDenHandoff === details?.dogDenHandoff &&
    sameTime(event.start?.dateTime, expected.start?.dateTime) && sameTime(event.end?.dateTime, expected.end?.dateTime) &&
    (!ongoing || (event.start?.timeZone === expected.start?.timeZone && event.end?.timeZone === expected.end?.timeZone)) &&
    sameRecurrence(event.recurrence, expected.recurrence);
}

function bookingHandoffs(booking: CalendarBooking): GoogleEvent[] {
  if (!booking.details) return [];
  const handoffs = [
    { kind: "dropoff", title: "Drop-Off", suffix: "d", scheduled: booking.details.dropoff },
    { kind: "pickup", title: "Pickup", suffix: "p", scheduled: booking.details.pickup },
  ] as const;
  return handoffs.map(({ kind, title, suffix, scheduled }) => {
    const { start, end } = handoffWindow(scheduled);
    const id = eventId(booking) + suffix;
    const repeated = !booking.ongoing && booking.visits?.slice(1).map(date => {
      const visit = daycareVisitDetails(booking.details!, date);
      if (!visit) throw new Error("Invalid weekly daycare handoff");
      return icalUtc(handoffWindow(visit[kind]).start);
    });
    return {
      id, summary: "Omaha Dog Den – " + title,
      start: { dateTime: start, timeZone: omahaTimeZone },
      end: { dateTime: end, timeZone: omahaTimeZone },
      ...(booking.ongoing ? { recurrence: [weeklyHandoffRule(booking.ongoing, scheduled, start)] } :
        repeated ? { recurrence: ["RDATE:" + repeated.join(",")] } : {}),
      extendedProperties: { private: { dogDenBooking: booking.id, dogDenHandoff: kind } },
    };
  });
}

function googleEvent(url: string, signal?: AbortSignal) {
  return authorized<GoogleEvent>(url, undefined, signal).catch((error: unknown) => {
    if (error instanceof GoogleCalendarError && (error.status === 404 || error.status === 410)) return null;
    throw error;
  });
}

const visitParts = ["stay", "dropoff", "pickup"] as const;
type VisitPart = typeof visitParts[number];

function visitMaster(booking: CalendarBooking, part: VisitPart) {
  return eventId(booking) + (part === "stay" ? "" : part === "dropoff" ? "d" : "p");
}

function visitEventTimes(part: VisitPart, times: VisitTimes) {
  if (part === "stay") {
    const date = times.dropoff.slice(0, 10);
    return { start: { date }, end: { date: shiftDay(date, 1) } };
  }
  const { start, end } = handoffWindow(times[part]);
  return { start: { dateTime: start, timeZone: omahaTimeZone }, end: { dateTime: end, timeZone: omahaTimeZone } };
}

function matchingDate(actual: GoogleEvent["start"], expected: GoogleEvent["start"]) {
  return Boolean(actual && expected && (expected.date ? actual.date === expected.date :
    actual.dateTime && expected.dateTime && Date.parse(actual.dateTime) === Date.parse(expected.dateTime)));
}

export async function findGoogleVisitInstances(calendarId: string, booking: CalendarBooking, original: string): Promise<VisitInstances> {
  const base = booking.details && daycareVisitDetails(booking.details, original);
  if (!booking.ongoing || !base) throw new Error("The original visit could not be identified");
  const signal = AbortSignal.timeout(16_000);
  const find = async (part: VisitPart) => {
    const master = visitMaster(booking, part);
    const expected = visitEventTimes(part, base).start;
    const query = new URLSearchParams({
      timeMin: shiftDay(original, -2) + "T00:00:00Z",
      timeMax: advanceBookingDate(original, 3) + "T23:59:59Z",
      showDeleted: "true",
      fields: "nextPageToken,items(id,recurringEventId,originalStartTime)",
    });
    const result = await authorized<{ items?: GoogleEvent[]; nextPageToken?: string }>(
      eventsUrl(calendarId) + "/" + master + "/instances?" + query, undefined, signal);
    const matches = result.items?.filter(event => event.recurringEventId === master &&
      matchingDate(event.originalStartTime, expected));
    if (result.nextPageToken || matches?.length !== 1 || !matches[0].id || matches[0].id === master) {
      throw new Error("The original Google visit was not uniquely identified");
    }
    return { id: matches[0].id, originalStart: expected.date ?? expected.dateTime! };
  };
  const [stay, dropoff, pickup] = await Promise.all(visitParts.map(find));
  return { stay, dropoff, pickup };
}

export async function syncGoogleVisit(calendarId: string, booking: CalendarBooking, instances: VisitInstances,
  from: VisitTimes, to: VisitTimes | null, beforeWrite: () => Promise<boolean>) {
  const signal = AbortSignal.timeout(22_000);
  const changes = await Promise.all(visitParts.map(async part => {
    const saved = instances[part];
    const master = visitMaster(booking, part);
    if (saved.id === master) throw new Error("The visit identifier points to the series");
    const url = eventsUrl(calendarId) + "/" + encodeURIComponent(saved.id);
    const original = part === "stay" ? { date: saved.originalStart } : { dateTime: saved.originalStart };
    const current = await googleEvent(url, signal);
    const matches = (event: GoogleEvent | null) => Boolean(event?.id === saved.id && event.recurringEventId === master &&
      matchingDate(event.originalStartTime, original));
    const next = to ? visitEventTimes(part, to) : null;
    const reached = (event: GoogleEvent | null) => matches(event) && (next ?
      event?.status !== "cancelled" && matchingDate(event?.start, next.start) && matchingDate(event?.end, next.end) :
      event?.status === "cancelled");
    if (reached(current)) return;
    const previous = visitEventTimes(part, from);
    if (!matches(current) || !current?.etag || current.status === "cancelled" ||
        !matchingDate(current.start, previous.start) || !matchingDate(current.end, previous.end)) {
      throw new Error("The Google visit was changed outside the Care Calendar");
    }
    return { url, etag: current.etag, body: next ?? { status: "cancelled" }, reached };
  }));
  // A first attempt can still release the booking lock if any source was missing or changed.
  // From this point on an interrupted request must resume the same provider instances.
  if (!await beforeWrite()) throw new Error("The visit change is no longer reserved");
  await Promise.all(changes.map(async change => {
    if (!change) return;
    try {
      const saved = await authorized<GoogleEvent>(change.url + "?sendUpdates=none", change.body, signal,
        { method: "PATCH", etag: change.etag });
      if (change.reached(saved)) return;
    } catch {
      // A response may be lost after Google saves the instance.
    }
    if (!change.reached(await googleEvent(change.url, signal))) throw new Error("Google visit sync is incomplete");
  }));
}

export async function writeGoogleHandoffs(calendarId: string, booking: CalendarBooking, reschedule = false) {
  const events = eventsUrl(calendarId);
  const signal = AbortSignal.timeout(22_000);
  await Promise.all(bookingHandoffs(booking).map(async expected => {
    const url = events + "/" + expected.id;
    const current = await googleEvent(url, signal);
    if (current) {
      if (handoffMatches(current, expected)) return;
      if (!reschedule || current.status === "cancelled" || !current.etag ||
          current.extendedProperties?.private?.dogDenBooking !== booking.id ||
          current.extendedProperties?.private?.dogDenHandoff !== expected.extendedProperties?.private?.dogDenHandoff) {
        throw new Error("Booking handoff no longer matches");
      }
    }
    try {
      const saved = current?.etag ?
        await authorized<GoogleEvent>(url + "?sendUpdates=none", { start: expected.start, end: expected.end,
          recurrence: expected.recurrence }, signal,
          { method: "PATCH", etag: current.etag }) :
        await authorized<GoogleEvent>(events + "?sendUpdates=none", expected, signal);
      if (!handoffMatches(saved, expected)) throw new Error("Google did not confirm the booking handoff");
    } catch {
      const saved = await googleEvent(url, signal);
      if (!saved || !handoffMatches(saved, expected)) throw new Error("Booking handoff could not be verified");
    }
  }));
}

export async function removeGoogleBooking(calendarId: string, booking: CalendarBooking) {
  const events = eventsUrl(calendarId);
  const signal = AbortSignal.timeout(32_000);
  async function verifyWriter() {
    const { accessRole } = await authorized<{ accessRole?: string }>(events + "?maxResults=1&fields=accessRole", undefined, signal);
    if (accessRole !== "writer" && accessRole !== "owner") throw new Error("Google Calendar write access is unavailable");
  }

  async function readForRemoval(url: string) {
    const first = await googleEvent(url, signal);
    if (first) return first;
    // Google also returns 404 when access to the calendar itself is lost.
    await verifyWriter();
    const second = await googleEvent(url, signal);
    if (!second) await verifyWriter();
    return second;
  }

  await verifyWriter();

  async function remove(id: string, handoff?: string) {
    const url = events + "/" + id;
    const current = await readForRemoval(url);
    if (!current || current.status === "cancelled") return;
    const properties = current.extendedProperties?.private;
    if (!current.etag || properties?.dogDenBooking !== booking.id || properties.dogDenHandoff !== handoff) {
      throw new Error("Google Calendar event is not owned by this booking");
    }
    try {
      await authorized<void>(url + "?sendUpdates=none", undefined, signal, { method: "DELETE", etag: current.etag });
    } catch {
      const latest = await readForRemoval(url);
      if (latest && latest.status !== "cancelled") throw new Error("Google Calendar event still active");
    }
  }

  await Promise.all(bookingHandoffs(booking).map(event =>
    remove(event.id!, event.extendedProperties?.private?.dogDenHandoff)));
  await remove(eventId(booking));
}
