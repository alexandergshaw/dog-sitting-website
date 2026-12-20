"use server";

import { redirect } from "next/navigation";
import { adminSignedIn } from "@/lib/admin-auth";
import { storageConfigured } from "@/lib/admin-store";
import { claimOwnerTest, finishOwnerTest } from "@/lib/booking-operations-store";
import { readAlertSettings } from "@/lib/owner-alerts";
import { ownerDeliveryReady, sendOwnerMessage, validOwnerDestination, type OwnerChannel } from "@/lib/owner-delivery";

function finish(status: string): never {
  redirect("/admin?section=operations&status=" + status + "#operations-delivery");
}

async function testDelivery(channel: OwnerChannel) {
  const { data } = await readAlertSettings();
  if (!validOwnerDestination(channel, data) || !ownerDeliveryReady(channel)) return "owner-test-unavailable";
  const attempt = await claimOwnerTest(channel, Date.now());
  if (!attempt) return "owner-test-recent";
  const result = await sendOwnerMessage(channel, data, {
    subject: "Omaha Dog Den Owner Email Test",
    text: "This is an Omaha Dog Den owner alert test. No booking was created or changed.",
  }, "omaha-owner-test/" + attempt);
  await finishOwnerTest(channel, attempt, result);
  return result.outcome === "sent" ? "owner-test-accepted" : "owner-test-check";
}

export async function sendOwnerDeliveryTest(form: FormData) {
  if (!await adminSignedIn()) redirect("/admin?section=operations&status=signin");
  if (!storageConfigured()) finish("storage");
  const channel = form.get("channel");
  if (channel !== "email" && channel !== "text") finish("owner-test-unavailable");
  const state = await testDelivery(channel).catch(() => "owner-test-check");
  finish(state);
}
