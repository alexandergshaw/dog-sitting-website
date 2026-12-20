import { buildSchedule, scheduleWeek } from "./admin-schedule";
import { readBookingRequests } from "./booking-requests";
import { readGoogleSettings, readRoverSchedule } from "./google-calendar";

export async function readAdminSchedule(date: string | undefined, today: string) {
  const week = scheduleWeek(date, today);
  const [website, rover] = await Promise.all([
    readBookingRequests().catch(() => null),
    readGoogleSettings().then(async ({ data }) => ({
      settings: data,
      events: data.roverCalendarId ? await readRoverSchedule(data.roverCalendarId, week.start, week.end) : [],
    })).catch(() => null),
  ]);
  const { days, skippedRover } = buildSchedule(week.dates, website?.data.requests ?? [], rover?.events ?? [], rover?.settings);
  const incomplete = !website || !rover || !rover.settings.roverCalendarId || skippedRover > 0;
  return { week, days, skippedRover, website: Boolean(website), requests: website?.data.requests ?? [],
    change: website?.data.change, approval: website?.data.approval, rover, incomplete };
}
