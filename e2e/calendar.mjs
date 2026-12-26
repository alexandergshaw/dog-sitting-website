import assert from 'node:assert/strict';
import { Temporal } from '@js-temporal/polyfill';

// Expand the supported weekly rule or explicit visit dates independently
// of the app's visit calculator. Keep Omaha wall-clock times through DST.
function advance(point, days) {
  if (point.date) return { ...point, date: Temporal.PlainDate.from(point.date).add({ days }).toString() };
  const dateTime = Temporal.Instant.from(point.dateTime).toZonedDateTimeISO(point.timeZone)
    .add({ days }).toInstant().toString();
  return { ...point, dateTime };
}

function offsets({ recurrence, start }) {
  assert.equal(recurrence.length, 1);
  const [rule] = recurrence;
  if (rule === 'RRULE:FREQ=WEEKLY;BYDAY=TU') return Array.from({ length: 56 }, (_, i) => i * 7);
  const prefix = start.date ? 'RDATE;VALUE=DATE:' : 'RDATE:';
  assert(rule.startsWith(prefix));
  const first = Temporal.PlainDate.from(key(start));
  const dates = rule.slice(prefix.length).split(',').map(value => {
    const date = start.date ? Temporal.PlainDate.from(value) :
      Temporal.Instant.from(value).toZonedDateTimeISO(start.timeZone).toPlainDate();
    const days = first.until(date).days;
    assert(days > 0);
    if (!start.date) assert(Temporal.Instant.from(value).equals(advance(start, days).dateTime));
    return days;
  });
  return [0, ...dates];
}

const key = point => point.date ?? point.dateTime.slice(0, 10);

export function calendarFixture() {
  const events = new Map();
  const writes = [];
  let rejectPickup = false;
  function handle(url, options) {
    const { method, body, headers } = options;
    const [, calendar, id, instances] = decodeURIComponent(url.pathname)
      .match(/^\/calendar\/v3\/calendars\/(care|rover)@example\.invalid\/events(?:\/([\w-]+)(\/instances)?)?$/) ?? [];
    assert(calendar, 'Only the synthetic calendars are allowed');
    if (calendar === 'rover') {
      assert.equal(method, 'GET');
      return Response.json({ accessRole: 'reader', items: [] });
    }
    const event = events.get(id);
    const params = url.searchParams;
    if (method === 'GET') {
      if (id && !instances) return event ? Response.json(event) : new Response(null, { status: 404 });
      const min = params.get('timeMin')?.slice(0, 10);
      const max = params.get('timeMax')?.slice(0, 10);
      const items = [...events.values()].filter(item => {
        if (item.recurrence || (instances && item.recurringEventId !== id)) return false;
        if (item.status === 'cancelled' && params.get('showDeleted') !== 'true') return false;
        return (!min || key(item.end) >= min) && (!max || key(item.start) <= max);
      });
      return Response.json({ accessRole: 'writer', items });
    }
    assert.equal(params.get('sendUpdates'), 'none');
    // Only individual, non-recurring bookings can be changed as a whole here.
    // Keep the series master protected by the instance-only checks below.
    if (event && !instances && !event.recurrence && !event.recurringEventId) {
      assert.equal(new Headers(headers).get('If-Match'), event.etag);
      assert(event.extendedProperties.private.dogDenBooking);
      if (method === 'DELETE') {
        events.delete(id);
        writes.push({ method, id });
        return new Response(null, { status: 204 });
      }
      assert.equal(method, 'PATCH');
      const data = JSON.parse(body);
      assert.deepEqual(Object.keys(data).sort(), ['end', 'start']);
      const saved = { ...event, ...data, etag: '"' + (writes.length + 1) + '"' };
      events.set(id, saved);
      writes.push({ method, id, data });
      return Response.json(saved);
    }
    const data = JSON.parse(body);
    if (method === 'POST' && !id) {
      assert(data.id && !events.has(data.id), 'Duplicate or missing calendar ID');
      const master = { ...data, status: 'confirmed', etag: '"1"' };
      if (data.recurrence) {
        for (const days of offsets(data)) {
          const start = advance(data.start, days);
          const instanceId = data.id + '_' + key(start);
          events.set(instanceId, {
            ...master, recurrence: undefined, id: instanceId, recurringEventId: data.id,
            originalStartTime: start, start, end: advance(data.end, days),
          });
        }
      }
      events.set(master.id, master);
      writes.push({ method, id: master.id, data });
      return Response.json(master);
    }
    assert(method === 'PATCH' && event?.recurringEventId && !instances, 'Expected a single instance patch');
    assert.equal(new Headers(headers).get('If-Match'), event.etag);
    const part = event.extendedProperties.private.dogDenHandoff ?? 'stay';
    if (part === 'pickup' && rejectPickup) {
      rejectPickup = false;
      return new Response(null, { status: 503 });
    }
    const saved = { ...event, ...data, etag: '"' + (writes.length + 1) + '"' };
    events.set(id, saved);
    writes.push({ method, id, part, original: key(event.originalStartTime), data });
    return Response.json(saved);
  }
  return {
    handle, writes,
    interruptPickup() { rejectPickup = true; },
    reset(initial = []) {
      events.clear();
      for (const event of initial) events.set(event.id, event);
      writes.length = 0;
      rejectPickup = false;
    },
  };
}
