import { bookingDateText, bookingHasFuture, omahaToday, type CalendarPlans, type DayPlan } from "./availability";
import { bookingDogNames, omahaTimeZone } from "./booking-details";
import { readAdminSchedule } from "./admin-schedule-data";
import type { ScheduleDay } from "./admin-schedule";
import { readOperations, claimBriefing, finishBriefing } from "./booking-operations-store";
import type { BookingRequest } from "./booking-requests";
import { readAlertSettings } from "./owner-alerts";
import { ownerDeliveryReady, sendOwnerMessage, validOwnerDestination } from "./owner-delivery";
import { readScheduleDrives, scheduleDriveAssigned } from "./schedule-drives";
import { siteUrl } from "./site";
import { readCalendarCapacity } from "./site-content";

const scheduleHref = "/admin?section=calendar";
const hours = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, hour: "numeric", hourCycle: "h23" });
const clock = new Intl.DateTimeFormat("en-US", { timeZone: omahaTimeZone, dateStyle: "medium", timeStyle: "short" });

export function operationsTime(at: number) { return clock.format(at); }

type Issue = { id: string; title: string; description: string; href: string };
type CapacitySettings = { plans: CalendarPlans; dailyDefault: DayPlan | null };

export function bookingExceptions(requests: BookingRequest[], days: ScheduleDay[], missing: {
  website: boolean; rover: boolean; roverUnread: number; drives: boolean; capacity: boolean;
}, capacity: CapacitySettings | null, today: string, now: number) {
  const issues: Issue[] = [];
  const admin = (section: string) => "/admin?section=" + section;
  if (missing.website) issues.push({ id: "website", title: "Website bookings unavailable", description: "The private booking store couldn’t be read.", href: admin("bookings") });
  if (missing.rover || missing.roverUnread) issues.push({ id: "rover", title: "Check the Rover feed", description: missing.rover ?
    "The configured feed couldn’t be read." : "Some Rover events need review before they can be scheduled.", href: admin("google") });
  if (missing.drives) issues.push({ id: "drives", title: "Drive assignments unavailable", description: "The private drive list couldn’t be read.", href: scheduleHref });
  if (missing.capacity) issues.push({ id: "capacity", title: "Capacity unavailable", description: "Capacity settings couldn’t be read.", href: admin("calendar") });

  for (const request of requests) {
    const href = admin("bookings") + "&request=" + request.id;
    const dog = request.details ? bookingDogNames(request.details) : "Website booking";
    if (request.status === "pending" && (now - request.createdAt >= 24 * 60 * 60_000 || request.first <= today)) {
      issues.push({ id: request.id + "-pending", title: "Request Needs Review", description: dog + " · " + bookingDateText(request.first), href });
    }
    if (request.status === "pending" && !request.ownerNotifiedAt && (request.requestEmail?.attempts ?? 0) >= 2) {
      issues.push({ id: request.id + "-notice", title: "Request Email Unconfirmed", description: dog + " · The owner email is still unconfirmed.", href });
    }
    if (request.confirmationEmail && !request.confirmationEmail.sentAt && now - request.confirmationEmail.approvedAt >= 15 * 60_000) {
      issues.push({ id: request.id + "-confirmation", title: "Guest Email Unconfirmed", description: dog + " · Check the booking’s confirmation or update.", href });
    }
    if (request.status === "approved" && bookingHasFuture(request, today) &&
        request.alerts?.some(al => al.state === "failed" || al.state === "unconfirmed")) {
      issues.push({ id: request.id + "-alert", title: "Owner Reminder Needs Review", description: dog + " · One or more alerts failed or could not be confirmed.", href: admin("operations") + "#operations-delivery" });
    }
  }

  for (const day of days) {
    if (day.date < today) continue;
    const href = scheduleHref + "&date=" + day.date + "#schedule-" + day.date;
    const untimed = day.handoffs.filter(handoff => handoff.time === undefined);
    if (untimed.length) issues.push({ id: day.date + "-handoffs", title: "Handoff Times Missing",
      description: bookingDateText(day.date) + " · " + untimed.length + " " + (untimed.length === 1 ? "handoff" : "handoffs") + " to check.", href });
    const plan = capacity?.plans[day.date] ?? capacity?.dailyDefault;
    if (!plan) continue;
    const daycare = day.stays.filter(stay => stay.service === "daycare").reduce((sum, stay) => sum + (stay.dogs ?? 0), 0);
    const boarding = day.stays.filter(stay => stay.service === "boarding").reduce((sum, stay) => sum + (stay.dogs ?? 0), 0);
    const over = plan.mode === "shared" ? daycare + boarding + plan.shared.booked > plan.shared.capacity :
      daycare + plan.daycare.booked > plan.daycare.capacity || boarding + plan.boarding.booked > plan.boarding.capacity;
    if (over) issues.push({ id: day.date + "-over", title: "Capacity Conflict",
      description: bookingDateText(day.date) + " · Known bookings exceed the saved limit.", href });
  }
  return issues;
}

export async function readBookingOperations(now = Date.now()) {
  const today = omahaToday(new Date(now));
  const [schedule, drives, capacity] = await Promise.all([
    readAdminSchedule(today, today), readScheduleDrives().catch(() => null), readCalendarCapacity().catch(() => null),
  ]);
  const issues = bookingExceptions(schedule.requests, schedule.days, {
    website: !schedule.website, rover: !schedule.rover, roverUnread: schedule.skippedRover,
    drives: !drives, capacity: !capacity,
  }, capacity, today, now);
  return { now, today, issues, schedule, drives: drives?.data ?? {} };
}

export function briefingIsDue(now: Date) {
  const hour = Number(hours.format(now));
  return hour >= 7 && hour < 8;
}

export async function sendOwnerBriefing(now = Date.now()) {
  if (!briefingIsDue(new Date(now))) return "outside-window";
  const today = omahaToday(new Date(now));
  const [{ data: settings }, { data: state }] = await Promise.all([readAlertSettings(), readOperations()]);
  if (settings.briefing === false || state.briefing?.day === today) return "already-handled";
  if (!ownerDeliveryReady("email") || !validOwnerDestination("email", settings)) return "email-unavailable";
  const operations = await readBookingOperations(now);
  const { text, quiet } = ownerBriefingText(operations);
  const attempt = await claimBriefing(today, now, quiet);
  if (!attempt || quiet) return quiet ? "quiet-day" : "already-handled";
  const result = await sendOwnerMessage("email", settings, { subject: "Omaha Dog Den Daily Briefing · " + bookingDateText(today), text },
    "omaha-daily-briefing/" + today);
  await finishBriefing(attempt, result);
  return result.outcome;
}

export function ownerBriefingText(operations: Awaited<ReturnType<typeof readBookingOperations>>) {
  const { today } = operations;
  const day = operations.schedule.days.find(item => item.date === today);
  const review = operations.issues.slice(0, 8);
  const stays = day?.stays ?? [];
  const handoffs = day?.handoffs ?? [];
  const pending = operations.schedule.requests.filter(request => request.status === "pending").length;
  const quiet = !stays.length && !handoffs.length && !review.length && !pending;

  const text = [
    "Omaha Dog Den · " + bookingDateText(today),
    "",
    "DOGS IN CARE",
    ...stays.map(stay => (stay.service === "daycare" ? "Daycare" : "Boarding") + " · " + stay.name),
    ...(!stays.length ? ["No care listed for today."] : []),
    "",
    "HANDOFFS · OMAHA TIME",
    ...handoffs.map(visit => [scheduleDriveAssigned(operations.drives, visit) && "My Drive", visit.kind === "dropoff" ? "Drop-off" : "Pickup",
      visit.label ?? "Time not recorded", visit.stay.name].filter(Boolean).join(" · ")),
    ...(!handoffs.length ? ["No handoffs listed for today."] : []),
    "",
    "NEEDS ATTENTION",
    ...(operations.schedule.rover && !operations.schedule.rover.settings?.roverCalendarId ?
      ["Rover feed is not connected. This briefing covers available Website data."] : []),
    ...(pending ? [pending + (pending === 1 ? " booking request is pending." : " booking requests are pending.")] : []),
    ...review.map(item => item.title + " · " + item.description),
    ...(!review.length && !pending ? ["No current exceptions."] : []),
    "",
    siteUrl + scheduleHref + "&date=" + today + "#schedule-" + today,
    siteUrl + "/admin?section=operations",
  ].join("\n");
  return { text, quiet };
}
