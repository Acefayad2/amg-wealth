import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createIntakeHandler, createBookingStatusHandler, createQuoReplyHandler, createReportHandler, FORM_ID, LOCATION_ID, sessionCookie } from '../netlify/functions/_shared/captains-count.mjs';

const now = Date.parse('2026-12-04T15:00:00Z');
const data = new Map();
const store = {
  async setJSON(key, value, options) {
    if (options?.onlyIfNew && data.has(key)) return { modified: false };
    data.set(key, value);
    return { modified: true };
  },
  async get(key) { return data.get(key) ?? null; },
  async getWithMetadata(key) { return { data: structuredClone(data.get(key)), etag: "test-version" }; },
  async list({ prefix }) { return { blobs: [...data.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
};
const getStore = () => store;
const request = (path, body, secretHeader, secret) => new Request(`https://anointedmoneygroup.com${path}`, { method: 'POST', headers: { 'content-type': 'application/json', [secretHeader]: secret }, body: JSON.stringify(body) });
const intake = createIntakeHandler({ webhookSecret: 'form-secret', sessionSecret: 'session-secret', getStore, now: () => now });
const booking = createBookingStatusHandler({ webhookSecret: 'booking-secret', sessionSecret: 'session-secret', getStore, now: () => now });
const reply = createQuoReplyHandler({ webhookKey: `whsec_${Buffer.from('fictional-signing-key').toString('base64')}`, sessionSecret: 'session-secret', getStore, now: () => now });

function quoRequest(text, from, id = 'EV-1', receivedAt = new Date(now + 1000).toISOString()) {
  const body = JSON.stringify({ id, type: 'message.received', data: { resource: { id: 'AC-1', direction: 'incoming', text, createdAt: receivedAt }, context: { senderIdentifier: from, recipientIdentifiers: ['+13017602910'] } } });
  const stamp = String(Math.floor(now / 1000));
  const signature = createHmac('sha256', Buffer.from('fictional-signing-key')).update(`${id}.${stamp}.${body}`).digest('base64');
  return new Request('https://anointedmoneygroup.com/api/captains-quo-reply', { method: 'POST', headers: { 'webhook-id': id, 'webhook-timestamp': stamp, 'webhook-signature': `v1,${signature}` }, body });
}

test('HighLevel booking and signed Quo replies update only the matching private guest', async () => {
  const guest = { form_id: FORM_ID, location_id: LOCATION_ID, id: 'FictionalGuest123', amg_mds: 'AMG', first_name: '<Fictional>', last_name: 'Guest', phone: '202-555-0101' };
  assert.equal((await intake(request('/api/captains-intake', guest, 'x-amg-captains-secret', 'form-secret'))).status, 200);
  assert.deepEqual(await (await reply(quoRequest('1', '+12025550101'))).json(), { status: 'no_booking_match' });
  const bookingEvent = { location_id: LOCATION_ID, contact_id: guest.id, phone: guest.phone, first_name: guest.first_name, date: 'Dec 5, 2026', time: '10:00 AM', quo_message_id: 'AC-outbound-1' };
  assert.equal((await booking(request('/api/captains-booking-status', bookingEvent, 'x-amg-booking-status-secret', 'wrong'))).status, 401);
  assert.deepEqual(await (await booking(request('/api/captains-booking-status', bookingEvent, 'x-amg-booking-status-secret', 'booking-secret'))).json(), { status: 'recorded' });
  assert.equal((await reply(quoRequest('2', '+12025550102'))).status, 200);
  assert.deepEqual(await (await reply(quoRequest('1', '+12025550101'))).json(), { status: 'recorded' });
  const report = createReportHandler({ passcode: 'pass', sessionSecret: 'session-secret', getStore, now: () => now });
  const view = async path => (await report(new Request(`https://anointedmoneygroup.com${path}`, { headers: { cookie: sessionCookie('session-secret', now) } }))).text();
  const dates = await view('/captains');
  assert.match(dates, /Event dates/);
  assert.match(dates, /date=2026-12-05/);
  assert.doesNotMatch(dates, /&lt;Fictional&gt; Guest/);
  const baseshops = await view('/captains?date=2026-12-05');
  assert.match(baseshops, /baseshop=AMG/);
  assert.doesNotMatch(baseshops, /&lt;Fictional&gt; Guest/);
  const confirmed = await view('/captains?date=2026-12-05&baseshop=AMG');
  assert.match(confirmed, /class="reply-confirmed"/);
  assert.match(confirmed, /status-confirmed[^>]*>Confirmed/);
  assert.match(confirmed, /Green: confirmed by text/);
  assert.match(confirmed, /&lt;Fictional&gt; Guest/);
  assert.deepEqual(await (await reply(quoRequest('2', '+12025550101', 'EV-2', new Date(now + 2000).toISOString()))).json(), { status: 'recorded' });
  const rescheduled = await view('/captains?date=2026-12-05&baseshop=AMG');
  assert.match(rescheduled, /class="reply-follow-up"/);
  assert.match(rescheduled, /Needs follow-up · reschedule/);
  assert.deepEqual(await (await reply(quoRequest('2', '+12025550101', 'EV-2', new Date(now + 2000).toISOString()))).json(), { status: 'already_recorded' });
  assert.deepEqual(await (await reply(quoRequest('3', '+12025550101', 'EV-3', new Date(now + 3000).toISOString()))).json(), { status: 'recorded' });
  const html = await view('/captains?date=2026-12-05&baseshop=AMG');
  assert.match(html, /class="reply-declined"/);
  assert.match(html, /status-declined[^>]*>Not attending/);
  assert.match(html, /&lt;Fictional&gt; Guest/);
  assert.doesNotMatch(html, /202-555-0101/);
  assert.doesNotMatch(html, /<Fictional>/);
});

test('event dates and baseshops keep guests separate and show no response in yellow', async () => {
  const second = { form_id: FORM_ID, location_id: LOCATION_ID, id: 'FictionalGuest456', amg_mds: 'CFC', first_name: 'Second', last_name: 'Guest', phone: '202-555-0102', event_date: '2026-12-12' };
  const nextDay = createIntakeHandler({ webhookSecret: 'form-secret', sessionSecret: 'session-secret', getStore, now: () => now + 24 * 60 * 60 * 1000 });
  assert.equal((await nextDay(request('/api/captains-intake', second, 'x-amg-captains-secret', 'form-secret'))).status, 200);
  const report = createReportHandler({ passcode: 'pass', sessionSecret: 'session-secret', getStore, now: () => now });
  const view = async path => (await report(new Request(`https://anointedmoneygroup.com${path}`, { headers: { cookie: sessionCookie('session-secret', now) } }))).text();
  const dates = await view('/captains');
  assert.match(dates, /date=2026-12-12/);
  const baseshops = await view('/captains?date=2026-12-12');
  assert.match(baseshops, /baseshop=CFC/);
  assert.doesNotMatch(baseshops, /baseshop=AMG/);
  const guests = await view('/captains?date=2026-12-12&baseshop=CFC');
  assert.match(guests, /Second Guest/);
  assert.match(guests, /class="reply-follow-up"/);
  assert.match(guests, /Needs follow-up · no reply/);
  assert.doesNotMatch(guests, /&lt;Fictional&gt; Guest/);
  assert.doesNotMatch(guests, /202-555-0101/);
  const moved = { location_id: LOCATION_ID, contact_id: second.id, phone: second.phone, date: 'Dec 19, 2026', time: '10:00 AM', quo_message_id: 'AC-outbound-2' };
  assert.deepEqual(await (await booking(request('/api/captains-booking-status', moved, 'x-amg-booking-status-secret', 'booking-secret'))).json(), { status: 'recorded' });
  assert.match(await view('/captains'), /date=2026-12-19/);
  assert.equal((await report(new Request('https://anointedmoneygroup.com/captains?date=2026-12-12', { headers: { cookie: sessionCookie('session-secret', now) } }))).status, 404);
});

test('rejects forged, stale, and unrelated Quo events', async () => {
  const unsigned = quoRequest('3', '+12025550101');
  unsigned.headers.set('webhook-signature', 'v1,forged');
  assert.equal((await reply(unsigned)).status, 401);
  const old = quoRequest('3', '+12025550101');
  old.headers.set('webhook-timestamp', String(Math.floor(now / 1000) - 301));
  assert.equal((await reply(old)).status, 401);
  assert.deepEqual(await (await reply(quoRequest('Maybe', '+12025550101', 'EV-4'))).json(), { status: 'ignored' });
});


test('signed exact confirm reply is recorded as confirmation',async()=>{
 assert.deepEqual(await (await reply(quoRequest(' Confirm ', '+12025550101', 'EV-confirm', new Date(now+4000).toISOString()))).json(),{status:'recorded'});
 const matched=[...data.values()].find(x=>x.response?.eventId==='EV-confirm');assert.equal(matched.response.choice,'1');
 assert.deepEqual(await (await reply(quoRequest('not confirm', '+12025550101', 'EV-not-confirm', new Date(now+5000).toISOString()))).json(),{status:'ignored'});
});
