import test from 'node:test';
import assert from 'node:assert/strict';
import { licensingDigest, createLicensingDigestJob, easternDay, DIGEST_FROM, DIGEST_TO } from '../integrations/licensing-digest.mjs';
import { licensingSteps } from '../licensing-progress/steps.js';

const winter9 = Date.parse('2026-12-16T14:00:00Z');
const person = (id, extra = {}) => ({ id, name: id, created_at: '2026-12-02T10:00:00Z', tasks: {}, exam_status: 'studying', track: 'both', ...extra });
const completeTasks = Object.fromEntries(licensingSteps.flatMap(step => step.tasks).map(key => [key, { done: true }]));
function fixture({ now = winter9, apiKey = 'fixture-key', production = true, manual = false, people = [person('Aster')], send, getTravelResponses } = {}) {
  const entries = new Map(); let reads = 0; const calls = [];
  const store = { get: async key => entries.get(key), setJSON: async (key, value, options) => { if (options?.onlyIfNew && entries.has(key)) return { modified: false }; entries.set(key, value); return { modified: true }; } };
  const run = createLicensingDigestJob({ getStore: () => store, getPeople: async () => { reads++; return people; }, apiKey, production, manual, getTravelResponses, now: () => now,
    send: async (url, options) => { calls.push({ url, options }); return send ? send(url, options) : Response.json({ id: 'email-fixture' }); } });
  return { run, entries, calls, people, get reads() { return reads; } };
}

test('report includes only this Eastern calendar month and excludes all five-step-complete people', () => {
  const r = licensingDigest([
    person('Current'), person('November', { created_at: '2026-12-01T04:59:59Z' }),
    person('Complete', { tasks: completeTasks }), person('Future', { created_at: '2027-01-01T00:00:00Z' }),
    person('Boundary', { created_at: '2026-12-01T05:00:00Z' }),
  ], winter9);
  assert.equal(r.count, 2); assert.match(r.text, /Current/); assert.match(r.text, /Boundary/);
  assert.doesNotMatch(r.text, /November\n|Complete\n|Future\n/);
  assert.match(r.subject, /December 2026/);
});

test('monthly rollover starts a new cohort without changing people or completion tasks', () => {
  const rows = [person('December'), person('January', { created_at: '2027-01-01T05:00:00Z' })];
  const before = JSON.stringify(rows);
  const report = licensingDigest(rows, Date.parse('2027-01-01T14:00:00Z'));
  assert.equal(report.count, 1); assert.match(report.text, /January\n/); assert.doesNotMatch(report.text, /December\n/);
  assert.equal(JSON.stringify(rows), before);
});

test('progress matches the real licensing steps and does not treat appointment alone as fully complete', () => {
  const r = licensingDigest([person('Booked', { tasks: { exam_booked: { done: true } }, exam_status: 'scheduled' }), person('Appointed', { tasks: { appointed: { done: true } } })], winter9);
  assert.equal(r.count, 2); assert.match(r.text, /Step 2 of 5 · Pass exam · 20% complete/);
  assert.match(r.text, /Exam marked booked; date not recorded/);
});

test('email escapes untrusted names and notes and contains no raw phone or address-book fields', () => {
  const r = licensingDigest([person('one', { name: '<script>bad</script>', blocker: '<img src=x onerror=bad>', phone: '+12025550101', email: 'private@example.com' })], winter9);
  assert.match(r.html, /&lt;script&gt;bad&lt;\/script&gt;/); assert.doesNotMatch(r.html, /<script>|onerror=bad>/);
  assert.doesNotMatch(r.text + r.html, /12025550101|private@example.com/);
});

test('zero incomplete people still produces a clear current-month empty report', () => {
  const r = licensingDigest([person('Done', { tasks: completeTasks })], winter9);
  assert.equal(r.count, 0); assert.match(r.text, /No incomplete licensing records added this month/);
});

test('9 AM stays 9 AM through both Eastern daylight and standard time', async () => {
  assert.equal(easternDay(winter9).hour, 9);
  assert.equal(easternDay(Date.parse('2026-07-16T13:00:00Z')).hour, 9);
  const wrong = fixture({ now: Date.parse('2026-12-16T13:00:00Z') });
  assert.equal((await wrong.run()).status, 'not_due'); assert.equal(wrong.reads, 0); assert.equal(wrong.calls.length, 0);
});

test('previews and missing keys never send or read licensing people', async () => {
  const preview = fixture({ production: false }); assert.equal((await preview.run()).status, 'preview_disabled');
  const missing = fixture({ apiKey: '' }); assert.equal((await missing.run()).status, 'not_configured');
  assert.equal(preview.reads + missing.reads, 0); assert.equal(preview.calls.length + missing.calls.length, 0);
});

test('fixed AMG sender and Simi recipient send once and keep only a minimal receipt after acceptance', async () => {
  const f = fixture(); assert.equal((await f.run()).status, 'sent');
  const payload = JSON.parse(f.calls[0].options.body);
  assert.equal(payload.from, DIGEST_FROM); assert.deepEqual(payload.to, [DIGEST_TO]);
  assert.equal(f.calls[0].options.headers['idempotency-key'], 'amg-simi-licensing/2026-12-16');
  assert.equal((await f.run()).status, 'already_sent'); assert.equal(f.calls.length, 1);
  assert.equal(f.entries.get('daily/2026-12-16').report, undefined);
});

test('uncertain delivery retries the original frozen payload even after the source changes', async () => {
  let attempts = 0;
  const f = fixture({ send: async () => { if (++attempts === 1) throw Error('timeout'); return Response.json({ id: 'accepted-before-timeout' }); } });
  assert.equal((await f.run()).status, 'retry_pending');
  f.people[0].name = 'Changed after first attempt';
  assert.equal((await f.run()).status, 'sent');
  assert.equal(f.reads, 1); assert.equal(f.calls[0].options.body, f.calls[1].options.body);
});

test('permanent provider rejection is not blindly resent', async () => {
  const f = fixture({ send: async () => Response.json({ message: 'invalid sender' }, { status: 422 }) });
  assert.equal((await f.run()).status, 'needs_review'); assert.equal((await f.run()).status, 'needs_review');
  assert.equal(f.calls.length, 1); assert.equal(f.entries.get('daily/2026-12-16').report, undefined);
});

test('overlapping workers use one reserved payload and the same provider deduplication key', async () => {
  const f = fixture(); const result = await Promise.all([f.run(), f.run()]);
  assert(result.every(row => ['sent', 'already_sent'].includes(row.status)));
  assert.equal(new Set(f.calls.map(call => call.options.headers['idempotency-key'])).size, 1);
  assert.equal(new Set(f.calls.map(call => call.options.body)).size, 1);
});

test('database failure cannot send a misleading empty report', async () => {
  let sent = false;
  const run = createLicensingDigestJob({ apiKey: 'fixture-key', now: () => winter9, getStore: () => ({ get: async () => null }), getPeople: async () => { throw Error('unavailable'); }, send: async () => { sent = true; return Response.json({ id: 'unexpected' }); } });
  assert.equal((await run()).status, 'read_failed'); assert.equal(sent, false);
});

test('explicit manual report uses actual current time outside the daily window and deduplicates separately', async () => {
  const now=Date.parse('2026-12-17T22:00:00Z');
  const f=fixture({now,manual:true,people:[person('Added this afternoon',{created_at:'2026-12-17T20:00:00Z'})]});
  assert.equal((await f.run()).status,'sent');
  assert.equal((await f.run()).status,'already_sent');
  assert.equal(f.calls.length,1);
  assert.match(f.calls[0].options.body,/Added this afternoon/);
  assert.equal(f.calls[0].options.headers['idempotency-key'],'amg-simi-licensing/manual/2026-12-17');
  assert(f.entries.has('manual/2026-12-17'));assert(!f.entries.has('daily/2026-12-17'));
  assert.equal((await fixture({now}).run()).status,'not_due');
});
test('manual retries after an uncertain provider reply retain the original exact report and key',async()=>{
  let attempts=0;
  const f=fixture({manual:true,send:async()=>{if(!attempts++)throw Error('reply lost');return Response.json({id:'manual-receipt'});}});
  assert.equal((await f.run()).status,'retry_pending');
  f.people.push(person('Later entry'));
  assert.equal((await f.run()).status,'sent');
  assert.equal(f.calls[0].options.body,f.calls[1].options.body);
  assert.equal(f.calls[0].options.headers['idempotency-key'],f.calls[1].options.headers['idempotency-key']);
  assert.equal((await f.run()).status,'already_sent');
});

test('the daily email reports travel beside licensing and freezes both for a retry', async () => {
  let calls = 0, reads = 0;
  const travel = [{ full_name: 'Fictional <Agent>', team_name: 'AMG', flight_booked: true, ticket_purchased: false, room_booked: true, email: 'omit@example.com' }];
  const f = fixture({
    getTravelResponses: async () => { reads++; return travel; },
    send: async () => { if (++calls === 1) throw Error('timeout'); return Response.json({ id: 'check-in-fixture' }); },
  });
  assert.equal((await f.run()).status, 'retry_pending');
  travel[0].ticket_purchased = true;
  assert.equal((await f.run()).status, 'sent');
  assert.equal(reads, 1);
  assert.equal(f.calls[0].options.body, f.calls[1].options.body);
  const report = JSON.parse(f.calls[0].options.body);
  assert.match(report.text, /Fictional <Agent> \(AMG\) · Flight: Yes · Ticket: Not yet · Room: Yes/);
  assert.match(report.text, /Aster/);
  assert.match(report.html, /Fictional &lt;Agent&gt;/);
  assert.doesNotMatch(report.text + report.html, /omit@example\.com/);
});

test('previews, manual sends, off-hour jobs and days after the event skip travel reads', async () => {
  let reads = 0;
  const getTravelResponses = async () => { reads++; return []; };
  const preview = fixture({ production: false, getTravelResponses });
  assert.equal((await preview.run()).status, 'preview_disabled');
  assert.equal((await fixture({ now: winter9 - 3600000, getTravelResponses }).run()).status, 'not_due');
  for (const options of [{ manual: true }, { now: Date.parse('2027-01-18T14:00:00Z') }]) {
    const f = fixture({ ...options, getTravelResponses });
    assert.equal((await f.run()).status, 'sent');
    assert.doesNotMatch(f.calls[0].options.body, /Big Event travel check-ins/);
  }
  assert.equal(reads, 0);
});

test('the existing licensing update survives an unavailable travel section', async () => {
  const f = fixture({ getTravelResponses: async () => { throw Error('unavailable'); } });
  assert.equal((await f.run()).status, 'sent');
  const report = JSON.parse(f.calls[0].options.body);
  assert.match(report.text, /Travel check-ins couldn’t be loaded/);
  assert.match(report.text, /Aster/);
  assert.doesNotMatch(report.text, /No check-ins submitted yet/);
});
