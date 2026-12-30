// Test-only Next server. Bind to loopback and never use a deployed data store.
import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import assert from 'node:assert/strict';
import next from 'next';
import { privateBlobFixture } from './storage.mjs';
import * as scene from './admin-scene.mjs';
import { calendarFixture } from './calendar.mjs';

const hostname = '127.0.0.1';
const port = 3487;
const origin = 'http://' + hostname + ':' + port;
const tls = process.argv.includes('--tls');
if (process.env.VERCEL || process.env.VERCEL_ENV) throw Error('Use a local test runner');
for (const key of Object.keys(process.env)) {
  if (/^(DOG_DEN_|BLOB_|RESEND_|SMTP_|GOOGLE_|VERCEL_)/.test(key)) delete process.env[key];
}
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  DOG_DEN_ADMIN_ACCESS_KEY: process.env.E2E_SESSION_KEY ?? randomBytes(32).toString('base64url'),
  DOG_DEN_BOOKING_FROM: 'sender@example.invalid',
  DOG_DEN_BOOKING_TO: 'owner@example.invalid',
  RESEND_API_KEY: 'test-only',
  DOG_DEN_GOOGLE_SERVICE_ACCOUNT: JSON.stringify({
    type: 'service_account', client_email: 'testing@fixture.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  }),
});
const blob = await privateBlobFixture();
function seed(path, data, area = 'calendar') {
  const body = Buffer.from(JSON.stringify(data));
  blob.records.set(area + '/' + path + '-v1.json', {
    body, type: 'application/json', etag: '"' + createHash('sha256').update(body).digest('hex') + '"',
  });
}
const plans = {};
const capacity = (daycare, boarding) => ({
  mode: 'separate', daycare: { capacity: daycare, booked: 0 }, boarding: { capacity: boarding, booked: 0 },
});
seed('default-capacity', capacity(3, 2));
seed('google-settings', { bookingCalendarId: 'care@example.invalid', roverCalendarId: 'rover@example.invalid',
  boardingText: 'boarding', daycareText: 'daycare', confirmedText: '', oneDogPerBooking: false });
const mail = [];
const calendar = calendarFixture();
const defaults = new Map(blob.records);
const queuePath = 'calendar/booking-requests-v1.json';
const fetchBlob = globalThis.fetch;
const unexpected = [];
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === 'https://api.resend.com' && url.pathname === '/emails') {
    const { to, subject, text, html, reply_to, attachments } = JSON.parse(options.body);
    if (to.length !== 1 || !['owner@example.invalid', 'guest@example.invalid'].includes(to[0])) {
      unexpected.push('Unexpected email recipient');
      assert.fail('Unexpected email recipient');
    }
    mail.push({ to: to[0], subject, text, html, replyTo: reply_to, calendar: Boolean(attachments?.length) });
    return Response.json({ id: randomUUID() });
  }
  if (url.origin === 'https://www.googleapis.com') {
    try { return calendar.handle(url, options); }
    catch (error) {
      unexpected.push(String(error));
      throw error;
    }
  }
  // Next renders action redirects by fetching its own admin page. It can
  // combine the browser's HTTPS scheme with the internal HTTP server port.
  if (tls && (url.origin === 'https://127.0.0.1:3487' || url.origin === 'https://127.0.0.1:3488') &&
      url.pathname === '/admin' && (options?.method ?? 'GET') === 'GET') {
    return fetchBlob(origin + url.pathname + url.search, options);
  }
  if ([origin, blob.origin, 'https://dogdenqatest.private.blob.vercel-storage.com'].includes(url.origin)) {
    return fetchBlob(input, options);
  }
  unexpected.push(url.hostname);
  throw Error('Unexpected provider request: ' + url.hostname);
};
// Google Auth uses node:https for the service account token exchange.
const token = http.createServer((_req, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ access_token: 'fixture', expires_in: 3600, token_type: 'Bearer' }));
});
await new Promise(resolve => token.listen(0, hostname, resolve));
https.request = (input, ...args) => {
  const url = new URL(input);
  if (url.origin !== 'https://oauth2.googleapis.com') {
    unexpected.push(url.hostname);
    throw Error('Unexpected HTTPS request: ' + url.hostname);
  }
  const { method, headers, signal } = typeof args[0] === 'object' ? args.shift() : {};
  return http.request('http://' + hostname + ':' + token.address().port, { method, headers, signal }, ...args);
};
syncBuiltinESMExports();

const app = next({ dev: false, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
function serve(req, res) {
  const url = new URL(req.url, origin);
  if (url.pathname !== '/_fixture') return handle(req, res);
  if (req.method === 'POST' && req.headers['x-dog-den-test'] === 'local') {
    const day = url.searchParams.get('day');
    if (url.searchParams.has('interruptPickup')) {
      calendar.interruptPickup();
    } else if (url.searchParams.has('expireLease')) {
      // Advance only the pending write lease, without sleeping or modifying any visit.
      const saved = JSON.parse(blob.records.get(queuePath).body);
      if (!saved.change?.visit?.prepared) return res.writeHead(409).end();
      saved.change.expires = Date.now() - 1;
      seed('booking-requests', saved);
    } else if (url.searchParams.get('rates') === 'custom') {
      seed('rates', { daycare: 2250, boarding: 3500 }, 'site');
    } else if (url.searchParams.has('offline')) {
      seed('google-settings', {});
    } else if (day) plans[day] = capacity(Number(url.searchParams.get('places')), Number(url.searchParams.get('boarding') ?? 1));
    else {
      for (const key of Object.keys(plans)) delete plans[key];
      blob.records.clear();
      for (const [path, record] of defaults) blob.records.set(path, record);
      const visual = url.searchParams.get('scene') === 'admin';
      seed('booking-requests', { requests: visual ? scene.requests : [] });
      if (visual) seed('schedule-obligations', [scene.drive]);
      calendar.reset(visual ? scene.events : []);
      unexpected.length = 0;
      mail.length = 0;
    }
    seed('plans', plans);
  }
  const queue = blob.records.get(queuePath);
  res.setHeader('Content-Type', 'application/json');
  const state = queue ? JSON.parse(queue.body) : { requests: [] };
  res.end(JSON.stringify({ queue: state.requests, change: state.change, approval: state.approval,
    notices: mail.length, mail, writes: calendar.writes, unexpected }));
}

// WebKit requires an HTTPS connection to send the production Secure cookie.
// Generate an ephemeral loopback certificate in memory. No trust store changes.
if (tls) {
  const pem = execFileSync('openssl', ['req', '-newkey', 'rsa:2048', '-nodes', '-x509', '-keyout', '-', '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise(resolve => https.createServer({ key: pem, cert: pem }, serve).listen(3488, hostname, resolve));
}
http.createServer(serve).listen(port, hostname);
