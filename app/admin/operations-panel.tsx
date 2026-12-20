import Link from "next/link";
import { operationsTime, ownerBriefingText, readBookingOperations } from "@/lib/booking-operations";
import { readOperations, type OwnerRun } from "@/lib/booking-operations-store";
import { bookingDogNames, omahaTimestamp } from "@/lib/booking-details";
import { readAlertSettings } from "@/lib/owner-alerts";
import { ownerDeliveryReady, ownerDeliveryStatus, validOwnerDestination, type OwnerChannel } from "@/lib/owner-delivery";
import { sendOwnerDeliveryTest } from "./operations-actions";

async function recentRunStatus(channel: OwnerChannel, now: number, run?: OwnerRun) {
  if (!run) return "No attempt recorded";
  if (run.outcome === "skipped") return "Quiet day · skipped";
  if (run.outcome === "retry") return "Provider asked to retry · this attempt was not sent";
  if (run.outcome === "sending" && now - run.at > 120_000) return "Delivery unconfirmed";
  return ownerDeliveryStatus(channel, { outcome: run.outcome, providerId: run.providerId });
}

function reminderStatus(key: string, state: "reserved" | "sending" | "sent" | "retry" | "failed" | "unconfirmed", at: number, now: number) {
  if (state !== "retry" && state !== "sending" && state !== "reserved") return undefined;
  const separator = key.indexOf(":");
  let expired = false;
  try { expired = omahaTimestamp(key.slice(separator + 1)) <= now; } catch { expired = true; }
  if (state === "sending" && (expired || key.startsWith("text:") && now - at > 120_000)) return "Delivery unconfirmed";
  return expired ? "Not sent before drop-off" : undefined;
}

export async function BookingOperationsAdmin() {
  const [operations, result, settingsResult] = await Promise.all([
    readBookingOperations(), readOperations().catch(() => null), readAlertSettings().catch(() => null),
  ]);
  const { now } = operations;
  const state = result?.data;
  const settings = settingsResult?.data;
  const brief = ownerBriefingText(operations);
  const lastSuccess = state?.heartbeat?.lastSuccessAt ?? (state?.heartbeat?.ok ? state.heartbeat.at : undefined);
  const recentReminders = operations.schedule.requests.flatMap(request => (request.alerts ?? []).map(alert => ({
    alert, name: request.details ? bookingDogNames(request.details) : "Website booking",
  }))).sort((a, b) => b.alert.at - a.alert.at).slice(0, 5);
  const statusRows = await Promise.all(recentReminders.map(async row => ({
    ...row, status: reminderStatus(row.alert.key, row.alert.state, row.alert.at, now) ??
      await ownerDeliveryStatus(row.alert.key.startsWith("email:") ? "email" : "text",
      { outcome: row.alert.state, providerId: row.alert.providerId }),
  })));
  const [briefStatus, emailTest, textTest] = await Promise.all([
    recentRunStatus("email", now, state?.briefing),
    recentRunStatus("email", now, state?.tests?.email),
    recentRunStatus("text", now, state?.tests?.text),
  ]);
  const stale = Boolean(state?.heartbeat && now - state.heartbeat.at > 5 * 60_000);

  return (
    <section className="admin-operations" aria-labelledby="operations-title">
      <h2 id="operations-title">Booking Operations</h2>
      <div className="operations-grid">
        <section className="admin-panel" aria-labelledby="operations-exceptions">
          <h3 id="operations-exceptions">Needs Attention</h3>
          {operations.schedule.rover && !operations.schedule.rover.settings.roverCalendarId && <p>
            Rover isn’t connected. <Link className="text-link" href="/admin?section=google">Connect Google Calendar</Link>
          </p>}
          {operations.issues.length === 0 ? <p>No current exceptions.</p> : <ul className="operations-issues">
            {operations.issues.map(issue => <li key={issue.id}>
              <Link className="text-link" href={issue.href}>{issue.title}</Link>
              <p>{issue.description}</p>
            </li>)}
          </ul>}
        </section>
        <section className="admin-panel" aria-labelledby="operations-briefing">
          <h3 id="operations-briefing">Daily Briefing</h3>
          <p>{settings?.briefing === false ? "Paused in Alerts." : "Scheduled during the 7 AM Omaha hour. Quiet days are skipped."}</p>
          <p>{briefStatus}{state?.briefing && " · " + operationsTime(state.briefing.at)}</p>
          <Link href="/admin?section=alerts" className="text-link">Manage Briefing and Alerts</Link>
          <details>
            <summary>Preview Today’s Briefing</summary>
            <pre>{brief.text}</pre>
          </details>
        </section>
      </div>
      <section className="admin-panel" id="operations-delivery" aria-labelledby="operations-delivery-title" tabIndex={-1}>
        <h3 id="operations-delivery-title">Alert Scheduler and Delivery</h3>
        {!result ? <p>Delivery history couldn’t be read.</p> : <>
          <p>{state?.heartbeat ? (stale ? "Scheduler heartbeat is stale" : state.heartbeat.ok ? "Last scheduler run succeeded" :
            "Last scheduler run failed") + " · " + operationsTime(state.heartbeat.at) : "No owner reminder scheduler run has been observed."}</p>
          {lastSuccess && <p>Last successful run · {operationsTime(lastSuccess)}</p>}
          <p>{process.env.DOG_DEN_RESEND_STATUS_KEY ? "Email delivery lookup is enabled." :
            "Email acceptance is recorded. Inbox delivery can be verified by checking the recipient’s inbox."}</p>
        </>}
        {statusRows.length > 0 && <ul className="operations-issues">{statusRows.map(({ alert, name, status }) =>
          <li key={alert.attempt}><strong>{name} · {alert.key.startsWith("email:") ? "Email" : "Text"}</strong>
            <p>{status} · {operationsTime(alert.at)}</p></li>)}</ul>}
        <p>Send a test to a saved owner destination.</p>
        <form className="actions" action={sendOwnerDeliveryTest}>
          <button className="button" type="submit" name="channel" value="email"
            disabled={!settings || !ownerDeliveryReady("email") || !validOwnerDestination("email", settings)}>Send Test Email</button>
          <button className="button" type="submit" name="channel" value="text"
            disabled={!settings || !ownerDeliveryReady("text") || !validOwnerDestination("text", settings)}>Send Test Text</button>
        </form>
        <dl className="operations-test-status">
          <div><dt>Last Email Test</dt><dd>{emailTest}{state?.tests?.email && " · " + operationsTime(state.tests.email.at)}</dd></div>
          <div><dt>Last Text Test</dt><dd>{textTest}{state?.tests?.text && " · " + operationsTime(state.tests.text.at)}</dd></div>
        </dl>
        {!ownerDeliveryReady("text") && <p className="admin-help">Text tests need a connected Twilio Messaging Service.</p>}
      </section>
    </section>
  );
}
