import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminCaptainsHandler, createHighLevelContactWriter, purgeExpiredGuests } from '../netlify/functions/_shared/captains-admin.mjs';
import { createReportHandler, guestKey, sessionCookie } from '../netlify/functions/_shared/captains-count.mjs';

const now = Date.parse('2026-12-12T15:00:00Z');
const origin = 'https://anointedmoneygroup.com';
const entries = new Map();
const store = {
  async setJSON(key, value, options) { if (options?.onlyIfNew && entries.has(key)) return { modified: false }; entries.set(key, value); return { modified: true }; },
  async get(key) { return entries.get(key) ?? null; },
  async list({ prefix }) { return { blobs: [...entries.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
  async delete(key) { entries.delete(key); },
};
const admin = createAdminCaptainsHandler({ authenticate: async req => { if (req.headers.get('authorization') !== 'Bearer admin') throw Object.assign(new Error('Sign in required.'), { status: 401 }); return { id: 'admin-1' }; }, getStore: () => store, upsertContact: async () => ({ id: 'HighLevelGuestABC123' }), sessionSecret: 'session-secret', now: () => now });
const request = (body, token = 'admin') => new Request(`${origin}/api/admin/captains`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('admin adds a HighLevel guest once and attendance updates the private tracker', async () => {
  assert.equal((await admin(request({ action: 'add_guest', name: 'Fictional Guest', phone: '202-555-0101', eventDate: '2026-12-19', team: 'CFC' }, 'wrong'))).status, 401);
  assert.equal(entries.size, 0);
  assert.equal((await admin(request({ action: 'add_guest', name: 'Fictional Guest', phone: '202-555-0101', eventDate: '2026-12-19', team: 'CFC' }))).status, 201);
  assert.equal((await admin(request({ action: 'add_guest', name: 'Fictional Guest', phone: '202-555-0101', eventDate: '2026-12-19', team: 'CFC' }))).status, 200);
  const id = guestKey('HighLevelGuestABC123:2026-12-19');
  assert.equal(entries.size, 1);
  assert.equal((await admin(request({ action: 'set_attendance', id, status: 'attended' }))).status, 200);
  const report = createReportHandler({ passcode: 'pass', sessionSecret: 'session-secret', getStore: () => store, now: () => now });
  const html = await (await report(new Request(`${origin}/captains?date=2026-12-19&baseshop=CFC`, { headers: { cookie: sessionCookie('session-secret', now) } }))).text();
  assert.match(html, /Fictional Guest/);
  assert.match(html, /class="reply-follow-up"/);
  assert.match(html, /Attended/);
  assert.equal((await admin(request({ action: 'set_attendance', id, status: 'no_show' }))).status, 200);
  const red = await (await report(new Request(`${origin}/captains?date=2026-12-19&baseshop=CFC`, { headers: { cookie: sessionCookie('session-secret', now) } }))).text();
  assert.match(red, /class="reply-follow-up"/);
  assert.match(red, /Did not attend/);
  assert.equal((await admin(request({ action: 'set_attendance', id: 'guests/fake', status: 'attended' }))).status, 400);
});

test('six-month retention hides and purges only expired guest records', async () => {
  const old = guestKey('old-guest');
  const current = guestKey('current-guest');
  entries.set(old, { name: 'Old Guest', team: 'AMG', eventDate: '2026-06-11', addedAt: '2026-06-01T00:00:00Z' });
  entries.set(`attendance/${old.slice(7)}`, { status: 'attended' });
  entries.set(current, { name: 'Current Guest', team: 'CFC', eventDate: '2026-06-13', addedAt: '2026-06-01T00:00:00Z' });
  const listing = await (await admin(new Request(`${origin}/api/admin/captains`, { headers: { authorization: 'Bearer admin' } }))).json();
  assert(!listing.guests.some(item => item.name === 'Old Guest'));
  assert(listing.guests.some(item => item.name === 'Current Guest'));
  assert.deepEqual(await purgeExpiredGuests({ getStore: () => store, now: () => now }), { deleted: 1 });
  assert.equal(entries.has(old), false);
  assert.equal(entries.has(`attendance/${old.slice(7)}`), false);
  assert.equal(entries.has(current), true);
});

test('HighLevel writer upserts a contact and adds guest tags without sending a text', async () => {
  const calls = [];
  const writer = createHighLevelContactWriter({ token: 'fictional-token', fetcher: async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ contact: { id: 'HighLevelGuestABC123' } }) };
  } });
  assert.deepEqual(await writer({ name: 'Fictional Guest', phone: '+12025550101', eventDate: '2026-12-19', team: 'CFC' }), { id: 'HighLevelGuestABC123' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://services.leadconnectorhq.com/contacts/upsert');
  assert.deepEqual(JSON.parse(calls[1].options.body).tags, ['captains guest', 'captains cfc', 'captains 2026-12-19']);
  assert(!calls.some(call => call.url.includes('/messages')));
});

test('manual guest entry fails closed without HighLevel and reuses a form guest for the same event', async () => {
  const missing = createAdminCaptainsHandler({ authenticate: async () => ({ id: 'admin-1' }), getStore: () => store, upsertContact: null, now: () => now });
  const body = { action: 'add_guest', name: 'Fictional Guest', phone: '202-555-0101', eventDate: '2026-12-19', team: 'AMG' };
  assert.equal((await missing(request(body))).status, 503);
  const formId = guestKey('HighLevelGuestABC123');
  entries.set(formId, { name: body.name, team: body.team, eventDate: body.eventDate, addedAt: new Date(now).toISOString() });
  assert.deepEqual(await (await admin(request(body))).json(), { status: 'already_tracked', id: formId });
});
