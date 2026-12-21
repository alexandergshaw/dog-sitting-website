"use server";

import { redirect } from "next/navigation";
import { adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured } from "@/lib/admin-store";
import { scheduleWeek } from "@/lib/admin-schedule";
import { readAdminSchedule } from "@/lib/admin-schedule-data";
import { isCalendarDay, omahaToday } from "@/lib/availability";
import { updateScheduleDrive } from "@/lib/schedule-drives";
import { scheduleDate, updateScheduleObligation } from "@/lib/schedule-obligations";

export async function saveScheduleObligation(form: FormData) {
  if (!await adminSignedIn()) redirect("/admin?section=calendar&status=signin");
  if (!storageConfigured()) redirect("/admin?section=calendar&status=storage");
  const today = omahaToday();
  const fallback = scheduleDate(String(form.get("originalDate") ?? ""), today) ?? today;
  const { date, status } = await updateScheduleObligation(form, today)
    .catch(() => ({ date: fallback, status: "obligation-error" }));
  redirect("/admin?" + new URLSearchParams({ section: "calendar", date, status, focus: "day" }) + "#schedule-" + date);
}

export async function saveScheduleDrive(form: FormData) {
  if (!await adminSignedIn()) redirect("/admin?section=calendar&status=signin");
  if (!storageConfigured()) redirect("/admin?section=calendar&status=storage");
  const id = form.get("id");
  const date = form.get("date");
  const intent = form.get("intent");
  const today = omahaToday();
  const week = scheduleWeek(typeof date === "string" ? date : undefined, today);
  const params = new URLSearchParams({ section: "calendar", date: week.start });
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) ||
      typeof date !== "string" || !isCalendarDay(date) || !week.dates.includes(date) ||
      (intent !== "assign" && intent !== "clear")) {
    params.set("status", "invalid-drive");
    redirect("/admin?" + params.toString());
  }
  params.set("date", date);
  params.set("focus", "day");
  const { days, incomplete } = await readAdminSchedule(date, today);
  const handoff = days.find(day => day.date === date)?.handoffs.find(visit => visit.id === id);
  if (!handoff) {
    params.set("status", incomplete ? "drive-error" : "invalid-drive");
    redirect("/admin?" + params.toString() + "#schedule-" + date);
  }
  const saved = await updateScheduleDrive(id, date, intent === "assign", today, handoff.legacyDriveId).catch(() => false);
  params.set("status", saved ? "drive-saved" : "drive-error");
  redirect("/admin?" + params.toString() + "#schedule-" + date);
}
