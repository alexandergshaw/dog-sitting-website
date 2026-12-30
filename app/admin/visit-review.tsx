import Link from "next/link";
import { advanceBookingDate, bookingDateWithYear, ongoingPreviewDays, recurringWeekdayNames, slotsForService, weeklyVisitDates } from "@/lib/availability";
import { bookingReference } from "@/lib/booking-channels";
import { bookingDogNames, confirmationHandoff } from "@/lib/booking-details";
import { dollarAmount } from "@/lib/booking-payment";
import { replyVersionFor, type BookingRequest, type readBookingRequests } from "@/lib/booking-requests";
import { siteAvailability } from "@/lib/site-content";
import { readRates } from "@/lib/site-editor";
import { visitDecisionBlocks } from "@/lib/visit-decisions";
import { ReplyWatch, RetryVisitApproval, VisitDecisionForm } from "./visit-decision-form";
import styles from "./visit-review.module.css";

type Approval = Awaited<ReturnType<typeof readBookingRequests>>["data"]["approval"];

export function awaitingVisits(request: BookingRequest) {
  return request.status === "pending" && request.service === "daycare" && request.visits?.length && request.details;
}

export function visitHref(id: string, date: string) {
  return "/admin?section=calendar&review=" + id + "&date=" + date + "#visit-review";
}

export function ReplyStatus({ request, date }: { request: BookingRequest; date?: string }) {
  return Object.entries(request.offers ?? {}).map(([original, proposed]) => {
    if (date && date !== original && date !== proposed) return null;
    const response = request.proposals?.[original];
    return <span key={original} className={styles.reply} data-answer={response?.reply}>
      {response?.reply ? "Customer " + response.reply : "Awaiting reply"} · {bookingDateWithYear(proposed)}
    </span>;
  });
}

async function VisitEditor({ request, today, date }: { request: BookingRequest; today: string; date: string }) {
  const { id, visits, ongoing, first, last, offers, dogs } = request;
  const through = advanceBookingDate(date > today ? date : today, ongoingPreviewDays - 1);
  const days = ongoing && through > last ? weeklyVisitDates(first, through, ongoing) : visits!;
  const targets = days.map(day => offers?.[day] ?? day).sort();
  const [rates, availability] = await Promise.all([
    readRates().then(result => result.data).catch(() => null),
    siteAvailability(today, true, { first: targets[0], last: targets.at(-1)! }).catch(() => null),
  ]);
  const open: Record<string, number> = {};
  for (const target of targets) {
    const count = availability?.canRequest ? slotsForService(availability.slots[target], "daycare") : undefined;
    if (count != null) open[target] = count;
  }
  return <VisitDecisionForm key={id + (request.replyVersion ?? "")}
    proposals={request.proposals} replyVersion={request.replyVersion} id={id} days={days} ongoing={ongoing} offers={offers} today={today}
    open={open} dogs={dogs} perVisit={rates?.daycare == null ? undefined : rates.daycare * dogs} />;
}

export function VisitReviewPanel({ requests, reviewId, approval, today, date }: {
  requests: BookingRequest[]; reviewId?: string; approval?: Approval; today: string; date: string;
}) {
  const pending = requests.filter(awaitingVisits);
  const selected = requests.find(item => item.id === reviewId && (awaitingVisits(item) || item.review));
  if (!pending.length && !selected && !reviewId) return null;
  const locked = approval && approval.id === selected?.id ? approval : undefined;
  const summary = selected?.review ?? locked?.review;
  const root = selected?.parentId ?? selected?.id;
  const related = (item: BookingRequest) => (item.parentId ?? item.id) === root;
  const list = pending.filter(item => item.id !== selected?.id).sort((a, b) => Number(related(b)) - Number(related(a)));
  return <section className={styles.panel} id="visit-review" aria-labelledby="visit-review-title">
    <h3 id="visit-review-title">Daycare Requests</h3>
    {pending.some(item => item.proposals) && <ReplyWatch key={replyVersionFor(requests)} version={replyVersionFor(requests)} />}
    {reviewId && !selected && <p role="status">This request is no longer pending. Check Bookings for the latest decision.</p>}
    {selected?.details && <article className={styles.detail}>
      <div>
        <h4><strong>{bookingDogNames(selected.details)}</strong> · {bookingReference(selected.id)}</h4>
        <p>{selected.email} · {confirmationHandoff(selected.details.dropoff).scheduled} – {confirmationHandoff(selected.details.pickup).scheduled}</p>
        <Link className="text-link" href={"/admin?section=bookings&request=" + selected.id}>Booking Details</Link>
        {selected.parentId && <> · <Link className="text-link" href={"/admin?section=bookings&request=" + selected.parentId}>
          Original Request {bookingReference(selected.parentId)}</Link></>}
      </div>
      {summary && <div className={styles.summary}>
        {selected.review && (selected.status === "cancelled" || selected.confirmationEmail?.change === "updated" ?
          <p>Original decisions · This booking has since been {selected.status === "cancelled" ? "cancelled" : "updated"}.</p> :
          <p role="status">Saved decisions · {selected.confirmationEmail?.sentAt ?
          "Email accepted by provider" : "Email delivery unconfirmed"}</p>)}
        {visitDecisionBlocks(summary).map(block => <div key={block.heading}>
          <strong>{block.heading}</strong>
          {block.lines.map(line => <p key={line}>{line}</p>)}
        </div>)}
      </div>}
      {locked?.review ? <>
        {locked.totalCents != null && <p>Saved total ${dollarAmount(locked.totalCents)}</p>}
        {locked.note && <p>{locked.note}</p>}
        <RetryVisitApproval id={selected.id} />
      </> : locked ? <p>Resume the approval in Booking Details.</p> :
        !selected.review && <VisitEditor request={selected} today={today} date={date} />}
    </article>}
    {list.map(item => <div key={item.id} className={styles.item}>
      <div>
        <strong>{bookingDogNames(item.details!)}</strong> · {bookingReference(item.id)}
        {related(item) && <span> · Same request</span>}
        <p>{bookingDateWithYear(item.first)} · {item.ongoing ? "Weekly · " + recurringWeekdayNames(item.ongoing) :
          item.visits!.length === 1 ? "1 visit" : item.visits!.length + " visits"}
        </p>
        <ReplyStatus request={item} />
      </div>
      <Link className="text-link" href={visitHref(item.id, item.first > today ? item.first : today)}>Review Visits</Link>
    </div>)}
  </section>;
}
