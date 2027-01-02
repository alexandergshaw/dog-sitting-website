import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyGuestOfApproval, notifyOwnerOfRequest, retryGuestConfirmations, retryPendingRequestEmails } from "./booking-notification";
import {
  type BookingRequest, guestReply, reopenVisitReview, decideWithoutReservation, findExistingRequest, beginCalendarEdit, bookingDropoffs, claimApproval, claimBookingChange, claimOwnerAlert, declineRequest, finishApproval,
  finishBookingChange, finishCalendarEdit, hasCapacity, markOwnerNotified, ongoingCapacityBeyond, queueRequest, readBookingRequests, requestFromForm,
  stillApproving, stillCalendarEditing, updateBookingPhone,
  abandonOngoingVisitChange, claimOngoingVisitChange, prepareOngoingVisitChange,
} from "./booking-requests";
import { bookingVoiceLink } from "../app/admin/booking-voice-link";
import { bookingFollowUp, bookingReference } from "./booking-channels";
import { bookingCalendarUrl } from "./booking-calendar-file";
import { suggestedTotal } from "./booking-payment";
import { advanceBookingDate, publicSlots, weeklyVisitDates } from "./availability";

vi.mock("./site-content", () => ({ siteAvailability: async () => ({ canRequest: false, slots: {} }) }));

const store = vi.hoisted(() => ({ value: undefined as unknown, revision: 0 }));
vi.mock("./admin-store", () => ({
  readAdminDocument: async (_path: string, fallback: unknown) => ({
    data: structuredClone(store.value ?? fallback), revision: String(store.revision),
  }),
  writeAdminDocument: async (_path: string, data: unknown, revision: string) => {
    if (revision !== String(store.revision)) return false;
    store.value = structuredClone(data);
    store.revision++;
    return true;
  },
}));

const day = "2026-12-15";
const calendarId = "website@example.com";
const booking = (number: number): BookingRequest => ({
  id: String(number), status: "pending", service: "daycare", email: `request${number}@example.com`,
  first: day, last: day, dogs: 1, createdAt: Date.now(),
});

function expectGuestButton({ html, text }: { html: string; text: string }, heading: string,
  label: string, url: string, icon: "google-calendar" | "venmo") {
  const block = html.split(`role="group" aria-label="${heading}"`)[1]?.split("</div>")[0] ?? "";
  const link = block.match(/<a\b[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
  expect(link).toContain(`href="${url.replaceAll("&", "&amp;")}"`);
  expect(link).toContain(label);
  expect(link).toContain("display:block");
  expect(link).toContain("border-radius:8px");
  expect(link).toContain(icon === "venmo" ? "background:#96471f" : "border:1px solid #96471f");
  expect(link).toContain(icon === "venmo" ? "color:#fffaf2" : "color:#96471f");
  const image = link.match(/<img\b[^>]*>/)?.[0] ?? "";
  const file = icon === "venmo" ? "venmo-white" : "google-calendar";
  expect(image).toContain(`src="https://omahadogden.com/email/${file}.png"`);
  expect(image).toContain(icon === "venmo" ? 'alt="Venmo"' : 'alt=""');
  expect(html.split(label)).toHaveLength(2);
  expect(text.split(label)).toHaveLength(2);
  expect(text).toContain(label + "\n" + url + "\n");
}

beforeEach(() => {
  store.value = undefined;
  store.revision = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(day + "T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("per-visit decisions", () => {
  const visits = [7, 14, 21, 28].map(offset => advanceBookingDate(day, offset));
  const [first, second, third, last] = visits;
  const alternate = advanceBookingDate(second, 1);
  const choices = { [first]: "approve", [second]: alternate, [third]: "decline", [last]: "approve" };
  function seed() {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const send = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    const request: BookingRequest = { ...booking(1), visits, first, last,
      details: { dogName: "Maple", weight: 10, crateTrained: true, dropoff: first + "T08:30", pickup: first + "T17:15" } };
    store.value = { requests: [request] };
    return { request, send };
  }

  async function proposeDates() {
    const { request, send } = seed();
    expect(await decideWithoutReservation(request.id, { [first]: alternate, [second]: advanceBookingDate(second, 2) }, "")).toBe("reviewed");
    await notifyGuestOfApproval(request.id);
    const email = JSON.parse(send.mock.calls[0][1].body);
    const tokens = (email.text as string).split("\n").filter(line => line.startsWith("https://omahadogden.com/daycare-reply#"))
      .map(line => line.split("#")[1]);
    expect(tokens).toHaveLength(4);
    const child = (await readBookingRequests()).data.requests[1];
    return { child, tokens, send };
  }

  it("binds a private reply to one action and one proposal, never mutating on preview or repeat", async () => {
    const { tokens: [accept, decline], send } = await proposeDates();
    const before = store.revision;
    expect(await guestReply(accept, "preview")).toMatchObject({ status: "ready", original: first, proposed: alternate });
    expect(await guestReply(accept.replace("accept.", "decline."), "respond")).toEqual({ status: "unavailable" });
    expect(await guestReply(decline + "x", "respond")).toEqual({ status: "unavailable" });
    expect(store.revision).toBe(before);
    const receipt = await guestReply(accept, "respond");
    expect(receipt.status).toBe("accepted");
    expect(Object.keys(receipt).sort()).toEqual(["dropoff", "original", "pickup", "proposed", "status"]);
    expect(await guestReply(decline, "respond")).toEqual(receipt);
    expect(store.revision).toBe(before + 1);
    expect(send).toHaveBeenCalledTimes(1);
    const child = (await readBookingRequests()).data.requests[1];
    expect(child.proposals?.[first]).toMatchObject({ reply: "accepted", repliedAt: Date.now() });
    expect(child.status).toBe("pending");
    expect(child.proposals?.[second].reply).toBeUndefined();
  });

  it("preserves a sibling link and answer across splits but retires a replaced date even if later proposed again", async () => {
    const { child, tokens: [accept, , other, no] } = await proposeDates();
    await guestReply(other, "respond");
    const version = (await readBookingRequests()).data.requests[1].replyVersion!;
    expect(await decideWithoutReservation(child.id, { [first]: "2027-03-15" }, "", version)).toBe("reviewed");
    const newChild = (await readBookingRequests()).data.requests[2];
    expect(newChild.proposals?.[second].reply).toBe("accepted");
    expect(await decideWithoutReservation(newChild.id, { [first]: alternate }, "")).toBe("reviewed");
    expect(await guestReply(accept, "respond")).toEqual({ status: "unavailable" });
    expect((await guestReply(no, "respond")).status).toBe("accepted");
    const lastChild = (await readBookingRequests()).data.requests[3];
    expect(lastChild.proposals?.[first].id).not.toBe(child.proposals?.[first].id);
  });

  it("rejects stale owner writes, overrides of a guest decline and unverified confirmations", async () => {
    const { child, tokens: [, decline] } = await proposeDates();
    await guestReply(decline, "respond");
    const version = (await readBookingRequests()).data.requests[1].replyVersion!;
    expect(await decideWithoutReservation(child.id, { [first]: "decline" }, "")).toBe("missing");
    expect((await claimApproval(child.id, calendarId, "", 2000, { [first]: "accept" })).status).toBe("missing");
    for (const action of ["recorded", "accept", "approve"]) {
      expect((await claimApproval(child.id, calendarId, "", 2000, { [first]: action }, version)).status).toBe("invalid-visits");
    }
    expect((await claimApproval(child.id, calendarId, "", 2000, { [second]: "recorded" }, version)).status).toBe("invalid-visits");
    expect(await decideWithoutReservation(child.id, { [first]: "decline" }, "", version)).toBe("reviewed");
  });

  it("serializes competing replies and blocks replies to a frozen approval or elapsed offer", async () => {
    const { child, tokens: [accept, decline, other] } = await proposeDates();
    const states = await Promise.all([guestReply(accept, "respond"), guestReply(decline, "respond")]);
    expect(states[0]).toEqual(states[1]);
    const version = (await readBookingRequests()).data.requests[1].replyVersion!;
    const claim = await claimApproval(child.id, calendarId, "", 2000, { [last]: "approve" }, version);
    if (claim.status !== "claimed") throw Error(claim.status);
    expect(await guestReply(other, "respond")).toEqual({ status: "busy" });
    await finishApproval(claim.attempt, "approved");
    expect((await guestReply(other, "preview")).status).toBe("ready");
    vi.setSystemTime(new Date("2027-01-02T18:00:00Z"));
    expect(await guestReply(other, "respond")).toEqual({ status: "unavailable" });
  });

  it("emails a mixed fixed series once, with payment and a calendar for approved visits only", async () => {
    const { request, send } = seed();
    const claim = await claimApproval(request.id, calendarId, "Does this work?", 4000, choices);
    if (claim.status !== "claimed") throw Error(claim.status);
    expect(claim.booking.visits).toEqual([first, last]);
    expect(await finishApproval(claim.attempt, "approved")).toBe(true);
    expect(await finishApproval(claim.attempt, "approved")).toBe(false);
    await notifyGuestOfApproval(request.id);
    await retryGuestConfirmations();
    expect(send).toHaveBeenCalledTimes(1);
    const message = JSON.parse(send.mock.calls[0][1].body);
    expect(message.text).toContain("Does this work?");
    expect(message.text).toContain("$40.00");
    expect(message.html).toContain("Suggested Dates");
    expect(message.html).toContain("Declined Visits");
    expect(message.html).toContain("Add All Visits to Calendar");
    const ics = Buffer.from(message.attachments[0].content, "base64").toString();
    for (const date of [first, last]) expect(ics).toContain(date.replaceAll("-", ""));
    for (const date of [second, third, alternate]) expect(ics).not.toContain(date.replaceAll("-", ""));
    const { data: { requests } } = await readBookingRequests();
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ parentId: request.id, visits: [second], offers: { [second]: alternate } });
    expect((await findExistingRequest({ ...request, id: "2" }))?.id).toBe(request.id);
    expect((await findExistingRequest({ ...request, id: "3", visits: [first, last] }))?.id).toBe(request.id);
    expect(await decideWithoutReservation(request.id, choices, "")).toBe("missing");
    expect((await claimApproval(requests[1].id, calendarId)).status).toBe("invalid-visits");
    expect(await declineRequest(requests[1].id)).toBe("missing");
    expect(await decideWithoutReservation(requests[1].id, { [second]: first }, "")).toBe("invalid-visits");
  });

  it("keeps an unanswered proposal retryable without issuing a calendar, payment, or fresh owner notification", async () => {
    const { request, send } = seed();
    expect(await decideWithoutReservation(request.id, { [first]: "decline", [second]: alternate }, "")).toBe("reviewed");
    send.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await notifyGuestOfApproval(request.id);
    vi.advanceTimersByTime(301_000);
    await retryGuestConfirmations();
    await retryPendingRequestEmails();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
    const message = JSON.parse(send.mock.calls[0][1].body);
    expect(message.attachments).toBeUndefined();
    expect(message.text).toMatch(/Declined Visits[\s\S]+Suggested Dates[\s\S]+Still Pending/);
    expect(message.html).not.toMatch(/Venmo|Booking Confirmed|Booking Request Declined/);
    const child = (await readBookingRequests()).data.requests[1];
    const claim = await claimApproval(child.id, calendarId, "", 2000, { [second]: "accept" });
    if (claim.status !== "claimed") throw Error(claim.status);
    expect(claim.booking.first).toBe(alternate);
    expect(await finishApproval(claim.attempt, "approved")).toBe(true);
    expect((await readBookingRequests()).data.requests[2].visits).toEqual([third, last]);
  });

  it("blocks overlapping linked dates in either order, including moved weekly visits and pending offers", async () => {
    const { request } = seed();
    const from = "2036-02-19", proposed = "2036-02-22";
    const current = { dropoff: proposed + "T08:30", pickup: proposed + "T17:15" };
    const edit = { expected: from + "T08:30|" + from + "T17:15|0", times: current };
    const weekly: BookingRequest = { ...request, id: "series", status: "approved", parentId: request.id,
      first: from, last: "2036-04-12", ongoing: [2, 4], visits: weeklyVisitDates(from, "2036-04-12", [2, 4]) };
    const proposal = { ...request, offers: { [second]: proposed } };
    store.value = { requests: [weekly, proposal] };
    expect(await claimOngoingVisitChange(weekly.id, calendarId, from, edit)).toEqual({ status: "overlap" });
    const agreed = await claimApproval(request.id, calendarId, "", 2000, { [second]: "accept" });
    if (agreed.status !== "claimed") throw Error(agreed.status);
    await finishApproval(agreed.attempt, "approved");
    expect(await claimOngoingVisitChange(weekly.id, calendarId, from, edit)).toEqual({ status: "overlap" });
    expect((await readBookingRequests()).data.change).toBeUndefined();
    store.value = { requests: [{ ...weekly, visitExceptions: { [from]: { times: current } } }, proposal] };
    expect((await claimApproval(request.id, calendarId, "", 2000, { [second]: "accept" })).status).toBe("invalid-visits");
    expect((await readBookingRequests()).data.approval).toBeUndefined();
    store.value = { requests: [{ ...weekly, visitExceptions: { [from]: { times: null } } }, proposal] };
    expect((await claimApproval(request.id, calendarId, "", 2000, { [second]: "accept" })).status).toBe("claimed");
  });

  it("reopens a cancelled partial write without changing the reference or recycling its calendar identity", async () => {
    const { request, send } = seed();
    const claim = await claimApproval(request.id, calendarId, "", 4000, choices);
    if (claim.status !== "claimed") throw Error(claim.status);
    expect(await reopenVisitReview("stale")).toBe(false);
    expect(await reopenVisitReview(claim.attempt)).toBe(true);
    expect(await finishApproval(claim.attempt, "approved")).toBe(false);
    await retryGuestConfirmations();
    expect(send).not.toHaveBeenCalled();
    const { data } = await readBookingRequests();
    expect(data.approval).toBeUndefined();
    expect(data.requests).toMatchObject([{ ...request, eventKey: expect.any(String) }]);
    const retry = await claimApproval(request.id, calendarId, "", 2000, { [last]: "approve" });
    if (retry.status !== "claimed") throw Error(retry.status);
    expect(retry.booking.eventKey).toBe(data.requests[0].eventKey);
    await finishApproval(retry.attempt, "approved");
    expect((await readBookingRequests()).data.requests[1].eventKey).toBeUndefined();
  });

  it("freezes an interrupted split and preserves the full original when capacity is lost", async () => {
    const { request } = seed();
    const claim = await claimApproval(request.id, calendarId, "One note", 4050, choices);
    if (claim.status !== "claimed") throw Error(claim.status);
    expect(await decideWithoutReservation(request.id, { [first]: "decline" }, "")).toBe("approving");
    vi.advanceTimersByTime(61_000);
    expect((await claimApproval(request.id, calendarId)).status).toBe("invalid-visits");
    expect((await claimApproval(request.id, calendarId, "", 2000, { [third]: "approve" })).status).toBe("approving");
    const retry = await claimApproval(request.id, calendarId, "", undefined, "retry");
    if (retry.status !== "claimed") throw Error(retry.status);
    expect(retry.booking).toEqual(claim.booking);
    expect((await readBookingRequests()).data.approval).toMatchObject({ totalCents: 4050, note: "One note" });
    expect(await finishApproval(claim.attempt, "approved")).toBe(false);
    expect(await finishApproval(retry.attempt, "pending")).toBe(true);
    expect((await readBookingRequests()).data.requests).toEqual([request]);
  });
});

describe("private booking request queue", () => {
  function longRequest(service: string, duration: string) {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      first: "2027-01-01", service, duration, dogName: "Basil", dogWeight: "12", crateTrained: "yes",
      dropoffTime: "08:15", pickupTime: "17:30", email: "guest@example.invalid", channel: "text",
    })) form.set(key, value);
    return form;
  }

  it.each([["boarding", 93], ["daycare", 93], ["boarding", 1001], ["daycare", 1001]] as const)(
    "keeps %s for %i units in one pending request and verifies the pickup day", async (service, duration) => {
      const request = requestFromForm(longRequest(service, String(duration)), day)!;
      const last = advanceBookingDate("2027-01-01", duration - Number(service === "daycare"));
      expect(request).toMatchObject({ status: "pending", service, last, details: { pickup: last + "T17:30" } });
      expect(suggestedTotal(request, { daycare: 2000, boarding: 2000 })).toBe(duration * 2000);
      await queueRequest(request, day, "test");
      expect((await readBookingRequests()).data.requests).toEqual([request]);
      const slots = publicSlots({}, day, {}, { mode: "shared", shared: { capacity: 1, booked: 0 } }, request);
      expect(hasCapacity(request, day, slots)).toBe(true);
      slots[last] = { shared: 0 };
      expect(hasCapacity(request, day, slots)).toBe(false);
    });

  it("keeps dense fixed visits and skips past the first year without becoming ongoing", async () => {
    const form = longRequest("daycare", "1");
    const visits = weeklyVisitDates("2027-01-01", "2028-02-04", [1, 3, 5]).filter(date => date !== "2028-01-31");
    expect(visits.length).toBeGreaterThan(160);
    form.set("visits", JSON.stringify(visits));
    const request = requestFromForm(form, day)!;
    expect(request).toMatchObject({ visits, last: "2028-02-04", status: "pending" });
    expect(request.ongoing).toBeUndefined();
    expect(suggestedTotal(request, { daycare: 2000, boarding: 2000 })).toBe(visits.length * 2000);
    await queueRequest(request, day, "test");
    await queueRequest(requestFromForm(form, day)!, day, "test");
    expect((await readBookingRequests()).data.requests).toEqual([request]);
    const slots = publicSlots({}, day, {}, { mode: "shared", shared: { capacity: 1, booked: 0 } }, request);
    slots["2028-01-31"] = { shared: 0 };
    expect(hasCapacity(request, day, slots)).toBe(true);
    delete slots[request.last];
    expect(hasCapacity(request, day, slots)).toBe(false);
  });

  it("rejects invalid or overflowing durations and ambiguous visit payloads", () => {
    for (const duration of ["0", "-1", "1.2", "5e3", "9999999999999999999", "3000000"]) {
      expect(requestFromForm(longRequest("boarding", duration), day)).toBeNull();
    }
    const form = longRequest("daycare", "1");
    form.append("visits", '["2027-01-01","2028-01-01"]');
    form.append("visits", '["2027-01-01","2028-02-01"]');
    expect(requestFromForm(form, day)).toBeNull();
  });

  it("resumes exactly the prepared visit and updates only that visit's reminder", async () => {
    const series: BookingRequest = { ...booking(1), status: "approved", ongoing: [2],
      details: { dogName: "Poppy", weight: 12, crateTrained: true, dropoff: day + "T08:15", pickup: day + "T17:45" } };
    store.value = { requests: [series] };
    const original = "2027-04-06";
    const target = { dropoff: "2027-04-07T10:15", pickup: "2027-04-07T18:00" };
    const edit = { expected: original + "T08:15|" + original + "T17:45|0", times: target };
    const refs = {
      stay: { id: "a", originalStart: original }, dropoff: { id: "b", originalStart: original + "T12:45:00Z" },
      pickup: { id: "c", originalStart: original + "T22:15:00Z" },
    };
    const start = (date: string, next: { expected: string; times: typeof target | null } | null) =>
      claimOngoingVisitChange(series.id, calendarId, date, next);
    expect(await start(original, { ...edit, expected: "stale" })).toMatchObject({ status: "different" });
    expect(await start("2027-04-07", edit)).toMatchObject({ status: "missing" });
    const claim = await start(original, edit);
    if (claim.status !== "claimed") throw new Error("Expected a visit edit");
    expect(await finishBookingChange(claim.attempt)).toBe(false);
    expect(await prepareOngoingVisitChange(claim.attempt, refs)).toBe(true);
    expect(await abandonOngoingVisitChange(claim.attempt)).toBe(false);
    expect(await claimOwnerAlert(series.id, original + "T08:15", "held")).toBeNull();
    vi.advanceTimersByTime(61_000);
    expect(await claimBookingChange(series.id, calendarId, null)).toMatchObject({ status: "different" });
    expect(await start("2027-04-13", null)).toMatchObject({ status: "different" });
    expect(await start(original, { ...edit, times: null })).toMatchObject({ status: "different" });
    const retry = await start(original, null);
    if (retry.status !== "claimed") throw new Error("Expected a retry");
    expect(retry.visit).toMatchObject({ original, instances: refs, to: target, prepared: true });
    expect(await finishBookingChange(claim.attempt)).toBe(false);
    expect(await finishBookingChange(retry.attempt)).toBe(true);
    const updated = (await readBookingRequests()).data.requests[0];
    expect(updated).toMatchObject(series);
    expect(bookingDropoffs(updated, original, "2027-04-13")).toEqual([target.dropoff, "2027-04-13T08:15"]);
    expect(await claimOwnerAlert(series.id, original + "T08:15", "old")).toBeNull();
    expect(await start(original, edit)).toMatchObject({ status: "different" });
    const revised = target.dropoff + "|" + target.pickup;
    expect(await start(original, { expected: revised + "|0", times: null })).toMatchObject({ status: "different" });
    const skip = await start(original, { expected: revised + "|1", times: null });
    if (skip.status !== "claimed") throw new Error("Expected a skip");
    expect(skip.visit).toMatchObject({ instances: refs, from: target, to: null });
    expect(await prepareOngoingVisitChange(skip.attempt, refs)).toBe(true);
    expect(await finishBookingChange(skip.attempt)).toBe(true);
    const saved = (await readBookingRequests()).data.requests[0];
    expect(saved.status).toBe("approved");
    expect(saved.visitExceptions?.[original]).toMatchObject({ times: null, version: 2 });
    expect(bookingDropoffs(saved, original, "2027-04-13")).toEqual(["2027-04-13T08:15"]);
    expect(await claimOwnerAlert(series.id, target.dropoff, "skipped")).toBeNull();
    expect(await claimOwnerAlert(series.id, "2027-04-13T08:15", "next")).toBeTruthy();
  });
  it("protects ongoing capacity against later approved stays, default limits and dated overrides", () => {
    const first = "2026-12-21";
    const through = "2027-12-20";
    const later = "2028-01-03";
    const series = { ...booking(1), first, last: "2027-02-08", ongoing: [1] };
    const full = { mode: "separate" as const, daycare: { capacity: 0, booked: 0 }, boarding: { capacity: 2, booked: 0 } };
    const open = { ...full, daycare: { capacity: 2, booked: 0 } };
    const stay = { ...booking(2), status: "approved" as const, first: later, last: later, dogs: 2 };
    expect(ongoingCapacityBeyond(series, through, {}, open, [])).toBe(true);
    expect(ongoingCapacityBeyond(series, through, {}, open, [stay])).toBe(false);
    expect(ongoingCapacityBeyond(series, through, { [later]: full }, open, [])).toBe(false);
    expect(ongoingCapacityBeyond(series, through, {}, null, [])).toBe(false);
    expect(ongoingCapacityBeyond(series, through, {}, open, [{ ...stay, first, ongoing: [1] }])).toBe(false);
  });
  it("validates the initial eight weeks, keeps an approved ongoing series, and claims a later reminder", async () => {
    const first = "2026-12-21";
    const visits = weeklyVisitDates(first, advanceBookingDate(first, 55), [1, 3]);
    const form = new FormData();
    for (const [key, value] of Object.entries({
      service: "daycare", first, duration: "1", dogName: "Basil", dogWeight: "12", crateTrained: "yes",
      dropoffTime: "08:15", pickupTime: "16:45", email: "visitor@example.invalid",
      visits: JSON.stringify(visits), ongoing: "[1,3]",
    })) form.set(key, value);
    const series = requestFromForm(form, day)!;
    expect(series).toMatchObject({ first, last: "2027-02-10", ongoing: [1, 3], visits });
    form.set("visits", JSON.stringify(visits.filter((_, i) => i !== 1)));
    expect(requestFromForm(form, day)).toBeNull();
    form.set("visits", JSON.stringify(visits));
    form.set("ongoing", "[1,1]");
    expect(requestFromForm(form, day)).toBeNull();
    form.delete("ongoing");
    const finite = requestFromForm(form, day)!;
    await queueRequest({ ...series, status: "approved" }, day, "fixture");
    expect((await queueRequest(finite, day, "fixture")).status).toBe("requested");
    const future = "2027-04-05";
    await queueRequest({ ...booking(2), first: future, last: future }, future, "later-fixture");
    const retained = (await readBookingRequests()).data.requests;
    expect(retained.some(item => item.id === finite.id)).toBe(false);
    const ongoing = retained.find(item => item.id === series.id)!;
    expect(bookingDropoffs(ongoing, future, "2027-04-09")).toEqual(["2027-04-05T08:15", "2027-04-07T08:15"]);
    expect(await claimOwnerAlert(ongoing.id, "2027-04-06T08:15", "email:2027-04-06T08:15")).toBeNull();
    expect(await claimOwnerAlert(ongoing.id, "2027-04-07T08:15", "email:2027-04-07T08:15")).toMatchObject({ request: { id: ongoing.id } });
  });
  it("stores a far-future boarding request with a full-year date presentation marker", async () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      service: "boarding", first: "2040-02-29", duration: "2", dogName: "Ash", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
    })) form.set(key, value);
    const request = requestFromForm(form, day)!;
    expect(request).toMatchObject({ first: "2040-02-29", last: "2040-03-02", includeDateYear: true, status: "pending" });
    await queueRequest(request, day, "far-future-test");
    expect((await readBookingRequests()).data.requests[0]).toEqual(request);
  });

  it("shares one reference across direct channels and keeps Rover outside the queue", async () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      service: "daycare", first: "2026-12-16", duration: "1", dogName: "Ash", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
      customerPhone: "402-555-0147", channel: "text",
    })) form.set(key, value);
    const first = requestFromForm(form, day)!;
    await queueRequest(first, day, "text");
    const reference = bookingReference(first.id);
    expect(reference).toMatch(/^ODD-[0-9A-F]{12}$/);
    expect(bookingFollowUp(reference)).toContain(reference);
    expect(bookingFollowUp(reference)).not.toContain(first.email);
    for (const channel of ["nextdoor", "website"]) {
      form.set("channel", channel);
      form.set("customerPhone", "402-555-0148");
      const retry = await queueRequest(requestFromForm(form, day)!, day, channel);
      expect(retry).toMatchObject({ status: "requested", request: { id: first.id, channel: "text", customerPhone: "+14025550147" } });
    }
    form.set("channel", "rover");
    expect(requestFromForm(form, day)).toBeNull();
    expect((await readBookingRequests()).data.requests).toHaveLength(1);
  });

  it("retries a decline email without a calendar attachment or duplicate notice", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    const request: BookingRequest = { ...booking(1), customerPhone: "+14025550147", channel: "nextdoor",
      details: { dogName: "Ash", weight: 12, crateTrained: true, dropoff: day + "T09:00", pickup: day + "T17:00" } };
    await queueRequest(request, day, "nextdoor");
    expect(await declineRequest(request.id, "Try next week")).toBe("declined");
    await notifyGuestOfApproval(request.id);
    expect(await declineRequest(request.id, "Changing it would break idempotency")).toBe("missing");
    await retryGuestConfirmations();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000);
    await retryGuestConfirmations();
    await retryGuestConfirmations();
    expect(send).toHaveBeenCalledTimes(2);
    const [[url, first], [, second]] = send.mock.calls;
    expect(url).toBe("https://api.resend.com/emails");
    expect(first.body).toBe(second.body);
    expect(first.body).not.toContain("Venmo");
    expect(first.headers["Idempotency-Key"]).toBe(second.headers["Idempotency-Key"]);
    const body = JSON.parse(String(first.body));
    expect(body.subject).toContain("Booking Request Declined");
    expect(body.text).toContain("Try next week");
    expect(body.text).not.toContain("Add to Calendar");
    expect(body.html).toContain("Check Other Dates");
    expect(body.html).not.toContain("george-and-milo.jpg");
    expect(body.html).not.toMatch(/\/email\/(google-calendar|venmo)\.png/);
    expect(body.attachments).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(request.customerPhone);
  });

  it("validates and stores an optional phone without replacing it on a public retry", async () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      service: "daycare", first: "2026-12-16", duration: "1", dogName: "Sage", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
    })) form.set(key, value);
    expect(requestFromForm(form, day)?.customerPhone).toBeUndefined();
    form.set("customerPhone", "+1 (402) 555-0147");
    const request = requestFromForm(form, day)!;
    expect(request.customerPhone).toBe("+14025550147");
    await queueRequest(request, day, "first");
    form.set("customerPhone", "402-555-0148");
    expect(await queueRequest(requestFromForm(form, day)!, day, "retry"))
      .toMatchObject({ request: { id: request.id, customerPhone: "+14025550147" } });
    for (const invalid of ["555-0147", "+440000000000", "4025550147 ext. 2", "402 155 0147", "/?itemId=test"]) {
      form.set("customerPhone", invalid);
      expect(requestFromForm(form, day)).toBeNull();
    }
  });

  it("allows the owner to add, replace or clear a number and rejects stale changes", async () => {
    const request = booking(1);
    await queueRequest(request, day, "test");
    expect(await updateBookingPhone(request.id, "", "+14025550147")).toBe("phone-saved");
    expect(await updateBookingPhone(request.id, "", "+14025550148")).toBe("phone-conflict");
    expect(await updateBookingPhone(request.id, "+14025550147", "+14025550148")).toBe("phone-saved");
    const { data } = await readBookingRequests();
    expect(data.requests[0]).toEqual({ ...request, customerPhone: "+14025550148" });
    const url = new URL(bookingVoiceLink(data.requests[0].customerPhone!));
    expect(url.origin + url.pathname).toBe("https://voice.google.com/messages");
    expect(url.searchParams.get("authuser")).toBe("alex@omahadogden.com");
    expect(url.searchParams.get("itemId")).toBe("t.+14025550148");
    expect(new URL(bookingVoiceLink()).searchParams.get("itemId")).toBe("draft");
    expect(await updateBookingPhone(request.id, "+14025550148", "")).toBe("phone-saved");
    expect((await readBookingRequests()).data.requests[0].customerPhone).toBeUndefined();
    expect(await updateBookingPhone("other", "", "+14025550147")).toBe("missing");
  });

  it("accepts only explicit, valid weekly daycare visits and checks capacity on selected dates", () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      service: "daycare", first: "2026-12-16", duration: "1", dogName: "Basil", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
      visits: JSON.stringify(["2026-12-16", "2026-12-23"]),
    })) form.set(key, value);
    const request = requestFromForm(form, day);
    expect(request).toMatchObject({ first: "2026-12-16", last: "2026-12-23", visits: ["2026-12-16", "2026-12-23"],
      details: { dropoff: "2026-12-16T09:00", pickup: "2026-12-16T17:00" } });
    expect(hasCapacity(request!, day, { "2026-12-16": { shared: 1 }, "2026-12-17": { shared: 0 },
      "2026-12-23": { daycare: 1, boarding: 0 } })).toBe(true);
    expect(hasCapacity(request!, day, { "2026-12-16": { shared: 1 } })).toBe(false);
    form.set("service", "boarding");
    expect(requestFromForm(form, day)).toBeNull();
    form.set("service", "daycare");
    form.set("visits", '["2026-12-23","2026-12-16"]');
    expect(requestFromForm(form, day)).toBeNull();
  });

  it("keeps optional age and breed with the right dog and rejects invalid free text", () => {
    const form = new FormData();
    const other = { dogName: "Clover", dogWeight: "18.5", crateTrained: "no" };
    for (const [key, value] of Object.entries({
      service: "boarding", first: "2026-12-16", duration: "2", dogName: "Basil", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
      dogAge: " 8 months ", dogBreed: " Terrier mix ", additionalDogs: JSON.stringify([{ ...other, dogAge: "3 years", dogBreed: "  " }]),
    })) form.set(key, value);
    const details = requestFromForm(form, day)!.details!;
    expect(details).toMatchObject({ dogName: "Basil", age: "8 months", breed: "Terrier mix" });
    expect(details.additionalDogs).toEqual([{ dogName: "Clover", age: "3 years", weight: 18.5, crateTrained: false }]);
    for (const [key, limit] of [["dogAge", 24], ["dogBreed", 80]] as const) {
      form.set(key, "x".repeat(limit));
      expect(requestFromForm(form, day)).toBeTruthy();
      form.append(key, "duplicate");
      expect(requestFromForm(form, day)).toBeNull();
      for (const bad of ["x".repeat(limit + 1), "\nPoodle", "4\r5", "a\u2028b", new Blob(["file"])]) {
        form.set(key, bad);
        expect(requestFromForm(form, day)).toBeNull();
        form.delete(key);
        form.set("additionalDogs", JSON.stringify([{ ...other, [key]: bad }]));
        expect(requestFromForm(form, day)).toBeNull();
        form.set("additionalDogs", JSON.stringify([other]));
      }
    }
  });

  it("validates each dog, checks party capacity, and recognizes retries with the dogs reordered", async () => {
    const form = new FormData();
    const otherDog = { dogName: "Clover", dogWeight: "18.5", crateTrained: "no" };
    for (const [key, value] of Object.entries({
      service: "daycare", first: "2026-12-16", duration: "1", dogName: "Basil", dogWeight: "12",
      crateTrained: "yes", dropoffTime: "09:00", pickupTime: "17:00", email: "visitor@example.com",
      additionalDogs: JSON.stringify([otherDog]),
    })) form.set(key, value);
    const request = requestFromForm(form, day)!;
    expect(request).toMatchObject({ dogs: 2, details: { dogName: "Basil", additionalDogs: [
      { dogName: "Clover", weight: 18.5, crateTrained: false },
    ] } });
    expect(hasCapacity(request, day, { "2026-12-16": { daycare: 1 } })).toBe(false);
    expect(hasCapacity(request, day, { "2026-12-16": { daycare: 2 } })).toBe(true);
    await queueRequest(request, day, "test");
    for (const [key, value] of Object.entries(otherDog)) form.set(key, value);
    form.set("additionalDogs", JSON.stringify([{ dogName: "basil", dogWeight: "12", crateTrained: "yes" }]));
    expect(await queueRequest(requestFromForm(form, day)!, day, "test")).toMatchObject({ request: { id: request.id } });
    form.set("additionalDogs", JSON.stringify([{ ...otherDog, dogName: "Fern" }]));
    expect(await queueRequest(requestFromForm(form, day)!, day, "test")).not.toMatchObject({ request: { id: request.id } });
    for (const malformed of ["null", "[]x", "[null]", JSON.stringify([{ ...otherDog, crateTrained: true }]),
      JSON.stringify(Array.from({ length: 100 }, () => otherDog))]) {
      form.set("additionalDogs", malformed);
      expect(requestFromForm(form, day)).toBeNull();
    }
  });

  it("sends a guest confirmation only after approval and retries with an identical payload", async () => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await queueRequest({ ...booking(1), includeDateYear: true, details: {
      dogName: "Basil", weight: 12, crateTrained: true, dropoff: day + "T13:00", pickup: day + "T17:00",
    } }, day, "source");
    await notifyGuestOfApproval("1");
    expect(fetchMock).not.toHaveBeenCalled();
    const claim = await claimApproval("1", calendarId, "<A note for Basil>", 3519);
    if (claim.status !== "claimed") throw new Error("Expected approval claim");
    expect(await finishApproval(claim.attempt, "approved")).toBe(true);
    await Promise.all([notifyGuestOfApproval("1"), notifyGuestOfApproval("1")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await retryGuestConfirmations();
    await retryGuestConfirmations();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const options = fetchMock.mock.calls[0][1];
    expect(options.headers["Idempotency-Key"]).toBe("omaha-guest-confirmation/1");
    const payload = JSON.parse(options.body);
    expect(payload).toMatchObject({ to: ["request1@example.com"], text: expect.stringContaining("Drop-off and Pickup"),
      html: expect.stringContaining("&lt;A note for Basil&gt;"),
      attachments: [{ filename: "Omaha-Dog-Den-Booking.ics", content_type: "text/calendar", content: expect.any(String) }],
    });
    const url = "https://venmo.com/u/omahadogden?txn=pay&amount=35.19&note=Omaha%20Dog%20Den";
    expectGuestButton(payload, "Drop-off and Pickup", "Add to Calendar", bookingCalendarUrl("1")!, "google-calendar");
    expectGuestButton(payload, "Booking Total · $35.19", "Pay with Venmo", url, "venmo");
    expect(payload.html).toContain("See You Soon, Basil!");
    expect(payload.html).toContain("font-family:Georgia,serif");
    expect(payload.html).toMatch(/<h1[^>]*text-align:left;[^>]*font-size:24px;/);
    expect(payload.html).not.toMatch(/\bconfirmed\b/i);
    expect(payload.html).toMatch(/>Daycare<\/td>\s*<td align="right"[^>]*>[^<]*2026<\/td>/);
    const sizes = Array.from(String(payload.html).matchAll(/font-size:([^;]+)/g), match => match[1]);
    expect(new Set(sizes)).toEqual(new Set(["16px", "24px"]));
    expect(payload.html).not.toMatch(/Arial|Helvetica|sans-serif/);
    expect(payload.html).toMatch(/Drop-off<\/td>[\s\S]*?<strong>1:00 PM<\/strong>\s*<\/td>/);
    expect(payload.html).toMatch(/Pickup<\/td>[\s\S]*?<strong>5:00 PM<\/strong>\s*<\/td>/);
    expect(payload.text).toContain("Drop-off · 1:00 PM\nPickup · 5:00 PM");
    expect(payload.html).toContain("Daycare · Tue, Dec 15, 2026");
    expect(payload.html).toContain('src="https://omahadogden.com/email/milo.png" alt=""');
    expect(payload.html).toContain('src="https://omahadogden.com/email/george-and-milo.jpg"');
    expect(payload.html).toMatch(/Drop-off<\/td>[\s\S]*?<\/tr>\s*<tr>\s*<td[^>]*>Pickup<\/td>/);
    expect(payload.html).toMatch(/Add to Calendar[\s\S]*A Note From Alex and Sarah[\s\S]*Pay with Venmo/);
    expect(payload.text).toMatch(/Dates: .*\n[\s\S]*Add to Calendar[\s\S]*A Note From Alex and Sarah/);
    for (const body of [payload.html, payload.text]) {
      expect(body).not.toMatch(/Omaha time|windows?|12:30|1:30|4:30|5:30/i);
      expect(body).toContain("Booking Total · $35.19");
      expect(body).toContain("@omahadogden");
      expect(body).toContain("Add to Calendar");
      expect(body).not.toContain("payment arrangements");
    }
    const calendar = Buffer.from(payload.attachments[0].content, "base64").toString();
    expect(calendar).not.toContain("Venmo");
    expect(calendar).toContain("DTSTART:20261215T183000Z");
    expect(calendar).toContain("DTEND:20261215T193000Z");
    expect(calendar).toContain("DTSTART:20261215T223000Z");
    expect(calendar).toContain("DTEND:20261215T233000Z");
    expect(fetchMock.mock.calls[1][1].body).toBe(options.body);
  });

  it.each([undefined, true, "exact-times"] as const)("keeps pre-rollout retries on the original layout with photoLayout=%s", async (photoLayout) => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const send = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    const details = { dogName: "Nell", weight: 12, crateTrained: true, dropoff: day + "T13:00", pickup: day + "T17:00" };
    store.value = { requests: [{ ...booking(1), details, status: "approved", confirmationEmail: {
      approvedAt: Date.now() - 300_000, nextAttempt: Date.now(), sendingUntil: Date.now() - 275_000,
      details, branded: true, photoLayout, totalCents: 2000,
    } }] };
    await retryGuestConfirmations();
    const message = JSON.parse(send.mock.calls[0][1].body);
    expect(message.html).not.toContain("/email/milo.png");
    if (photoLayout === "exact-times") {
      expect(message.html).toContain("george-and-milo.jpg");
      expect(message.html).toContain('aria-label="Drop-off and Pickup"');
      expect(message.text).not.toMatch(/window/i);
      return;
    }
    if (photoLayout) {
      expect(message.html).toContain("george-and-milo.jpg");
      expect(message.html).toContain('aria-label="Your Handoff Windows"');
      expect(message.html).toMatch(/1:00 PM<\/strong>\s*<br><span>Window .*12:30.*1:30/);
      expect(message.text).toMatch(/Pickup · 5:00 PM\nPickup window: .*4:30.*5:30/);
      return;
    }
    expect(message.html).not.toContain("george-and-milo.jpg");
    expect(message.html).toContain("Booking Confirmed for Nell");
    expect(message.html).toContain("/email/venmo.png");
  });

  it.each([
    { ongoing: undefined, label: "Add All Visits to Calendar" },
    { ongoing: [2], label: "Add Weekly Schedule to Calendar" },
  ])("keeps one $label button with the handoffs without a payment request", async ({ ongoing, label }) => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const send = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    const visits = weeklyVisitDates(day, advanceBookingDate(day, ongoing ? 55 : 7), [2]);
    await queueRequest({ ...booking(1), visits, ongoing, last: visits.at(-1)!, details: {
      dogName: "Ash", weight: 12, crateTrained: true, dropoff: day + "T13:00", pickup: day + "T17:00",
    } }, day, "source");
    const approval = await claimApproval("1", calendarId);
    if (approval.status !== "claimed") throw new Error("Expected approval claim");
    await finishApproval(approval.attempt, "approved");
    await notifyGuestOfApproval("1");
    expect(send).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(send.mock.calls[0][1].body);
    expectGuestButton(payload, "Drop-off and Pickup", label, bookingCalendarUrl("1")!, "google-calendar");
    expect(payload.html).toContain(ongoing ? "Never Ends" : "Tue, Dec 22, 2026");
    expect(payload.text).toContain("Drop-off each visit · 1:00 PM\nPickup each visit · 5:00 PM");
    for (const body of [payload.html, payload.text]) expect(body).not.toMatch(/windows?|12:30|1:30|4:30|5:30/i);
    expect(payload.html).toContain("We’ll email you about");
    expect(payload.html).not.toMatch(/venmo/i);
    expect(payload.text).not.toMatch(/venmo/i);
  });

  it("keeps the amount when retimed before first send and drops it on cancellation", async () => {
    vi.stubEnv("DOG_DEN_ADMIN_ACCESS_KEY", "fixture");
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const send = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    const details = { dogName: "Basil", weight: 12, crateTrained: true, dropoff: day + "T13:00", pickup: day + "T17:00" };
    await queueRequest({ ...booking(1), details }, day, "source");
    const approval = await claimApproval("1", calendarId, "", 2025);
    if (approval.status !== "claimed") throw new Error("Expected approval claim");
    await finishApproval(approval.attempt, "approved");
    for (const next of [{ ...details, pickup: day + "T18:00" }, null]) {
      const change = await claimBookingChange("1", calendarId, next);
      if (change.status !== "claimed") throw new Error("Expected change claim");
      expect(await finishBookingChange(change.attempt)).toBe(true);
      await notifyGuestOfApproval("1");
    }
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][1].body).toContain("amount=20.25");
    const updated = JSON.parse(send.mock.calls[0][1].body);
    expectGuestButton(updated, "Drop-off and Pickup", "Add to Calendar", bookingCalendarUrl("1")!, "google-calendar");
    expectGuestButton(updated, "Booking Total · $20.25", "Pay with Venmo",
      "https://venmo.com/u/omahadogden?txn=pay&amount=20.25&note=Omaha%20Dog%20Den", "venmo");
    expect(send.mock.calls[1][1].body).toContain("Booking Cancelled");
    expect(send.mock.calls[1][1].body).not.toContain("george-and-milo.jpg");
    expect(send.mock.calls[1][1].body).not.toContain("Venmo");
    expect(send.mock.calls[1][1].body).not.toContain("/email/google-calendar.png");
  });

  it.each([200, 503])("only carries a payment forward when the prior email was unconfirmed (HTTP %i)", async (status) => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "bookings@example.com");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const details = { dogName: "Basil", weight: 12, crateTrained: true, dropoff: day + "T13:00", pickup: day + "T17:00" };
    await queueRequest({ ...booking(1), details }, day, "source");
    const approval = await claimApproval("1", calendarId, "", 2000);
    if (approval.status !== "claimed") throw new Error("Expected approval claim");
    await finishApproval(approval.attempt, "approved");
    await notifyGuestOfApproval("1");
    const revised = { ...details, pickup: day + "T19:00" };
    if (status === 503) expect((await claimBookingChange("1", calendarId, revised)).status).toBe("busy");
    vi.setSystemTime(Date.now() + 26_000);
    const change = await claimBookingChange("1", calendarId, revised);
    if (change.status !== "claimed") throw new Error("Expected change claim");
    expect(await finishBookingChange(change.attempt)).toBe(true);
    await retryGuestConfirmations();
    await retryGuestConfirmations();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const options = fetchMock.mock.calls[1][1];
    expect(options.headers["Idempotency-Key"]).toBe("omaha-guest-confirmation/1/1");
    expect(options.body).toContain("Booking Updated for Basil");
    const updated = JSON.parse(options.body);
    expect(updated.text).toContain("Pickup · 7:00 PM");
    expect(updated.html).toContain("<strong>7:00 PM</strong>");
    expect(fetchMock.mock.calls[0][1].body).toContain("Pay with Venmo");
    if (status === 200) expect(options.body).not.toContain("Venmo");
    else {
      expect(options.body).toContain("amount=20.00");
      expect(options.body).toContain("If you’ve already paid");
    }
    for (const body of [updated.html, updated.text]) expect(body).not.toMatch(/windows?|6:30|7:30/i);
  });

  it("keeps approval and daily quota while rejecting a different request", async () => {
    for (const number of [1, 2, 3, 4, 5]) expect((await queueRequest(booking(number), day, "test-source")).status).toBe("requested");
    const a = await claimApproval("1", calendarId);
    if (a.status !== "claimed") throw new Error("Expected request to be claimed");
    expect(await declineRequest("2")).toBe("declined");
    expect((await queueRequest(booking(6), day, "test-source")).status).toBe("queue-full");
    expect(await claimApproval("3", calendarId)).toEqual({ status: "approving" });
    expect(await finishApproval(a.attempt, "approved")).toBe(true);
    expect(await claimApproval("1", calendarId)).toEqual({ status: "already-approved" });
  });

  it("excludes calendar edits from approvals and recovers an expired attempt only for the original request", async () => {
    await queueRequest(booking(1), day, "source-a");
    await queueRequest(booking(2), day, "source-b");
    const edit = await beginCalendarEdit();
    if (!edit) throw new Error("Expected calendar edit lock");
    expect(await stillCalendarEditing(edit)).toBe(true);
    expect(await claimApproval("1", calendarId)).toEqual({ status: "approving" });
    expect(await finishCalendarEdit(edit)).toBe(true);
    const first = await claimApproval("1", calendarId, "", 4312);
    if (first.status !== "claimed") throw new Error("Expected booking approval lock");
    expect(await beginCalendarEdit()).toBeNull();
    vi.setSystemTime(Date.now() + 61_000);
    expect(await stillApproving(first.attempt)).toBe(false);
    expect(await claimApproval("2", calendarId)).toEqual({ status: "approving" });
    const retry = await claimApproval("1", "different@example.com", "", 9999);
    if (retry.status !== "claimed") throw new Error("Expected recovery");
    expect((await readBookingRequests()).data.approval?.totalCents).toBe(4312);
    expect(retry.calendarId).toBe(calendarId);
    expect(await finishApproval(first.attempt, "approved")).toBe(false);
    expect(await finishApproval(retry.attempt, "approved")).toBe(true);
  });

  it("derives modern request dates, requires the dog details, and matches retries to the stored ID", async () => {
    const form = new FormData();
    const input = {
      service: "boarding", first: "2026-12-21", duration: "2", dogName: "Basil",
      dogWeight: "12.5", crateTrained: "no", dropoffTime: "18:15", pickupTime: "10:45", email: "owner@example.invalid",
    };
    for (const [field, value] of Object.entries(input)) form.set(field, value);
    const first = requestFromForm(form, day);
    expect(first).toMatchObject({ first: "2026-12-21", last: "2026-12-23", dogs: 1, details: {
      dogName: "Basil", weight: 12.5, crateTrained: false, dropoff: "2026-12-21T18:15", pickup: "2026-12-23T10:45",
    } });
    await queueRequest(first!, day, "fixture");
    await markOwnerNotified(first!.id);
    expect(await queueRequest(requestFromForm(form, day)!, day, "fixture")).toMatchObject({
      status: "requested", request: { id: first!.id, ownerNotifiedAt: Date.now() },
    });
    form.set("service", "daycare");
    form.set("duration", "1");
    expect(requestFromForm(form, day)).toBeNull();
    form.set("pickupTime", "19:00");
    expect(requestFromForm(form, day)?.last).toBe(input.first);
    form.set("dropoffTime", "18:10");
    expect(requestFromForm(form, day)).toBeNull();
    form.set("dropoffTime", input.dropoffTime);
    form.set("pickupTime", "19:50");
    expect(requestFromForm(form, day)).toBeNull();
    form.set("pickupTime", "19:00");
    form.delete("crateTrained");
    expect(requestFromForm(form, day)).toBeNull();
  });

  it("reports an accepted request to the owner with a stable provider idempotency key", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "Omaha Dog Den <calendar@example.com>");
    vi.stubEnv("DOG_DEN_BOOKING_TO", "owner@example.com");
    const sent = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "fixture-email" }));
    vi.stubGlobal("fetch", sent);
    const request: BookingRequest = { ...booking(1), first: "2026-12-16", last: "2026-12-16", details: {
      dogName: "Basil", weight: 12, crateTrained: true, dropoff: "2026-12-16T09:00", pickup: "2026-12-16T17:00",
    } };
    await queueRequest(request, day, "fixture");
    await notifyOwnerOfRequest(request);
    const retry = await queueRequest({ ...request, id: "retry" }, day, "fixture");
    if (retry.status !== "requested") throw Error("Expected idempotent private request");
    await notifyOwnerOfRequest(retry.request);
    expect(sent).toHaveBeenCalledTimes(1);
    const [url, init] = sent.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.headers).toMatchObject({ "Idempotency-Key": "omaha-booking-request/1" });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      to: ["owner@example.com"], reply_to: request.email, text: expect.stringContaining("Basil · 12 lb"),
      html: expect.stringContaining("Review Request and Live Availability"),
    });
  });

  it("backs off rejected request emails so later requests still reach the outbox", async () => {
    vi.stubEnv("RESEND_API_KEY", "fixture");
    vi.stubEnv("DOG_DEN_BOOKING_FROM", "owner@example.invalid");
    const send = vi.fn(async () => Response.json({ error: "rejected" }, { status: 400 }));
    vi.stubGlobal("fetch", send);
    for (const number of [1, 2, 3, 4]) {
      await queueRequest({ ...booking(number), details: {
        dogName: "Basil", weight: 12, crateTrained: true, dropoff: "2026-12-15T13:00", pickup: "2026-12-15T18:00",
      } }, day, "fixture");
    }
    await retryPendingRequestEmails();
    expect(send).toHaveBeenCalledTimes(3);
    await retryPendingRequestEmails();
    expect(send).toHaveBeenCalledTimes(4);
  });
});
