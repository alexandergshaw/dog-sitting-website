import { randomUUID } from "node:crypto";
import { readAdminDocument, writeAdminDocument } from "./admin-store";
import type { DeliveryAttempt, OwnerChannel } from "./owner-delivery";

type Job = { at: number; ok: boolean; lastSuccessAt?: number };
export type OwnerRun = { attempt: string; at: number; outcome: DeliveryAttempt["outcome"] | "sending" | "skipped"; providerId?: string };
type Briefing = OwnerRun & { day: string };
type Operations = { heartbeat?: Job; briefing?: Briefing; tests?: Partial<Record<OwnerChannel, OwnerRun>> };
const path = "calendar/booking-operations-v1.json";

export function readOperations() {
  return readAdminDocument<Operations>(path, {});
}

async function changeOperations<T>(edit: (state: Operations) => { value: T; state?: Operations }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, revision } = await readOperations();
    const result = edit(data);
    if (!result.state || await writeAdminDocument(path, result.state, revision)) return result.value;
  }
  throw new Error("Booking operations were updated concurrently.");
}

export function recordAlertHeartbeat(ok: boolean, at: number) {
  return changeOperations(state => {
    const last = state.heartbeat;
    const lastSuccessAt = last?.lastSuccessAt ?? (last?.ok ? last.at : undefined);
    if (last && last.at > at) {
      if (!ok || (lastSuccessAt ?? 0) >= at) return { value: undefined };
      return { value: undefined, state: { ...state, heartbeat: { ...last, lastSuccessAt: at } } };
    }
    if (last && last.ok === ok && at - last.at < 120_000) return { value: undefined };
    return { value: undefined, state: { ...state, heartbeat: { ok, at,
      lastSuccessAt: ok ? at : lastSuccessAt } } };
  });
}

export function claimBriefing(day: string, now: number, skip: boolean) {
  return changeOperations<string | null>(state => {
    if (state.briefing && state.briefing.day >= day) return { value: null };
    const attempt = randomUUID();
    return { value: attempt, state: { ...state, briefing: { day, attempt, at: now, outcome: skip ? "skipped" : "sending" } } };
  });
}

export function finishBriefing(attempt: string, result: DeliveryAttempt) {
  return changeOperations(state => {
    if (state.briefing?.attempt !== attempt || state.briefing.outcome !== "sending") return { value: undefined };
    return { value: undefined, state: { ...state, briefing: { ...state.briefing, ...result } } };
  });
}

export function claimOwnerTest(channel: OwnerChannel, at: number) {
  return changeOperations<string | null>(state => {
    const last = state.tests?.[channel];
    if (last && at - last.at < 120_000) return { value: null };
    const attempt = randomUUID();
    return { value: attempt, state: { ...state, tests: { ...state.tests, [channel]: { attempt, at, outcome: "sending" } } } };
  });
}

export function finishOwnerTest(channel: OwnerChannel, attempt: string, result: DeliveryAttempt) {
  return changeOperations(state => {
    const last = state.tests?.[channel];
    if (last?.attempt !== attempt || last.outcome !== "sending") return { value: undefined };
    return { value: undefined, state: { ...state, tests: { ...state.tests, [channel]: { ...last, ...result } } } };
  });
}
