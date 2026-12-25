import assert from 'node:assert/strict';
import { Temporal } from '@js-temporal/polyfill';

// Deliberately narrow Calendar double. Generate a year of the fixture's weekly
// series from Google's wire format, independently of the app's visit calculator.
// Advancing a wall-clock week in Omaha preserves the time over DST changes.
function advance(point, weeks) {
  if (point.date) return { ...point, date: Temporal.PlainDate.from(point.date).add({ weeks }).toString() };
  const dateTime = Temporal.Instant.from(point.dateTime).toZonedDateTimeISO(point.timeZone)
    .add({ weeks }).toInstant().toString();
  return { ...point, dateTime };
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
    const data = JSON.parse(body);
    if (method === 'POST' && !id) {
      assert(data.id && !events.has(data.id), 'Duplicate or missing calendar ID');
      const master = { ...data, status: 'confirmed', etag: '"1"' };
      if (data.recurrence) {
        assert.deepEqual(data.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=TU']);
        for (let week = 0; week < 56; week++) {
          const start = advance(data.start, week);
          const instanceId = data.id + '_' + key(start);
          events.set(instanceId, {
            ...master, recurrence: undefined, id: instanceId, recurringEventId: data.id,
            originalStartTime: start, start, end: advance(data.end, week),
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
