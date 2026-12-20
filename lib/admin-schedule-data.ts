import { buildSchedule, scheduleWeek } from "./admin-schedule";
import { readBookingRequests } from "./booking-requests";
import { readGoogleSettings, readRoverSchedule } from "./google-calendar";

export async function readAdminSchedule(date: string | undefined, today: string) {
  const week = scheduleWeek(date, today);
  return { week, ...await readAdminScheduleDays(week.dates) };
}

export async function readAdminScheduleDays(dates: string[]) {
  const from = dates[0];
  const through = dates.at(-1);
  if (!from || !through) throw new Error("A Schedule range needs at least one date");
  const [website, rover] = await Promise.all([
    readBookingRequests().catch(() => null),
    readGoogleSettings().then(async ({ data }) => ({
      settings: data,
      events: data.roverCalendarId ? await readRoverSchedule(data.roverCalendarId, from, through) : [],
    })).catch(() => null),
  ]);
  const { days, skippedRover } = buildSchedule(dates, website?.data.requests ?? [], rover?.events ?? [], rover?.settings);
  const incomplete = !website || !rover || !rover.settings.roverCalendarId || skippedRover > 0;
  return { days, skippedRover, website: Boolean(website), requests: website?.data.requests ?? [],
    change: website?.data.change, approval: website?.data.approval, rover, incomplete };
}
