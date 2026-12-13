import test from 'node:test';
import assert from 'node:assert/strict';
import { createIntakeHandler, createReportHandler, FORM_ID, LOCATION_ID, sessionCookie } from '../netlify/functions/_shared/captains-count.mjs';

const origin = 'https://anointedmoneygroup.com';
const now = Date.parse('2026-12-04T15:00:00Z');
const data = new Map();
const store = {
  async setJSON(key, value, options) {
    if (options?.onlyIfNew && data.has(key)) return { modified: false };
    data.set(key, value);
    return { modified: true };
  },
  async get(key) { return data.get(key) || null; },
  async list() { return { blobs: [...data.keys()].map(key => ({ key })) }; },
};
const getStore = () => store;
const report = createReportHandler({ passcode: 'test-passcode', sessionSecret: 'server-session-secret', getStore, now: () => now });
const intake = createIntakeHandler({ webhookSecret: 'test-webhook-secret', getStore, now: () => now });
const guest = id => ({ form_id: FORM_ID, location_id: LOCATION_ID, id });
const submit = (body, secret = 'test-webhook-secret') => intake(new Request(`${origin}/api/captains-intake`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amg-captains-secret': secret }, body: JSON.stringify(body) }));

test('private report hides the count until a valid passcode creates a signed session', async () => {
  const anonymous = await report(new Request(`${origin}/captains`));
  assert.equal(anonymous.status, 200);
  assert.match(await anonymous.text(), /Enter the team passcode/);
  assert.equal(anonymous.headers.get('cache-control'), 'private, no-store');
  assert.equal(anonymous.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

  const bad = await report(new Request(`${origin}/captains`, { method: 'POST', body: new URLSearchParams({ passcode: 'wrong' }) }));
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get('set-cookie'), null);

  const good = await report(new Request(`${origin}/captains`, { method: 'POST', body: new URLSearchParams({ passcode: 'test-passcode' }) }));
  assert.equal(good.status, 303);
  const cookie = good.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  const authorized = await report(new Request(`${origin}/captains`, { headers: { cookie } }));
  assert.match(await authorized.text(), /Event dates/);
  const tampered = cookie.replace(/v1\.\d+\./, 'v1.9999999999999.');
  assert.match(await (await report(new Request(`${origin}/captains`, { headers: { cookie: tampered } }))).text(), /Enter the team passcode/);
  assert.match(await (await report(new Request(`${origin}/captains`, { headers: { cookie: sessionCookie('server-session-secret', now - 13 * 60 * 60 * 1000) } }))).text(), /Enter the team passcode/);
});

test('authenticated HighLevel form submissions count unique guests only', async () => {
  assert.equal((await submit(guest('GuestABC123'), 'wrong')).status, 401);
  assert.equal(data.size, 0);
  assert.deepEqual(await (await submit({ ...guest('GuestABC123'), form_id: 'other-form' })).json(), { error: 'Unrecognized form submission', field: 'form_id' });
  assert.deepEqual(await (await submit({ ...guest('GuestABC123'), location_id: 'other-location' })).json(), { error: 'Unrecognized form submission', field: 'location_id' });
  assert.equal((await submit({ form_id: FORM_ID, location: { id: 'other-location' }, id: 'GuestABC123' })).status, 400);
  assert.deepEqual(await (await submit({ ...guest('GuestABC123'), id: '../../guest' })).json(), { error: 'Unrecognized form submission', field: 'id' });
  assert.equal(data.size, 0);

  assert.deepEqual(await (await submit({ ...guest('GuestABC123'), amg_mds: 'AMG' })).json(), { status: 'added' });
  assert.deepEqual(await (await submit(guest('GuestABC123'))).json(), { status: 'already_counted' });
  assert.deepEqual(await (await submit({ ...guest('GuestDEF456'), amg_mds: 'CFC' })).json(), { status: 'added' });
  assert.deepEqual(await (await submit({ form_id: FORM_ID, location: { id: LOCATION_ID }, id: 'GuestGHI789', first_name: 'Fictional', last_name: 'Guest', amg_mds: 'AMG' })).json(), { status: 'added' });
  assert.deepEqual(await (await submit({
    form_id: 'HighLevel standard field', id: 'DifferentStandardId', location: { id: LOCATION_ID },
    amg_captains_form_id: FORM_ID, amg_captains_location_id: LOCATION_ID,
    amg_captains_contact_id: 'FictionalDec19', amg_captains_baseshop: 'AMG',
    amg_captains_event_date: 'Saturday, December 19, 2026', first_name: 'Fictional', last_name: 'Dec19',
  })).json(), { status: 'added' });
  assert.deepEqual(await (await submit({
    form_id: 'HighLevel standard field', id: 'DifferentStandardId', location: { id: LOCATION_ID },
    customData: { amg_captains_form_id: FORM_ID, amg_captains_location_id: LOCATION_ID,
      amg_captains_contact_id: 'FictionalDec20', amg_captains_baseshop: 'CFC',
      amg_captains_event_date: 'December 20, 2026' },
    first_name: 'Fictional', last_name: 'Dec20',
  })).json(), { status: 'added' });
  assert.equal(data.size, 5);
  assert([...data.keys()].every(key => /^guests\/[a-f0-9]{64}$/.test(key)));

  const cookie = sessionCookie('server-session-secret', now);
  const page = await report(new Request(`${origin}/captains`, { headers: { cookie } }));
  const html = await page.text();
  assert.match(html, /<title>Captains Tracker · AMG<\/title>/);
  assert.match(html, /<strong>5<\/strong><span>guests tracked<\/span>/);
  assert.match(html, /date=2026-12-05/);
  assert.match(html, /date=2026-12-19/);
  assert.match(html, /date=2026-12-20/);
  const dated = await report(new Request(`${origin}/captains?date=2026-12-05`, { headers: { cookie } }));
  const baseshops = await dated.text();
  assert.match(baseshops, /baseshop=AMG/);
  assert.match(baseshops, /baseshop=CFC/);
  const december19 = await report(new Request(`${origin}/captains?date=2026-12-19`, { headers: { cookie } }));
  assert.match(await december19.text(), /baseshop=AMG/);
  const guestList = await report(new Request(`${origin}/captains?date=2026-12-19&baseshop=AMG`, { headers: { cookie } }));
  assert.match(await guestList.text(), /Fictional Dec19/);
});

test('intake stays closed outside production and fails closed when storage is unavailable', async () => {
  const preview = createIntakeHandler({ webhookSecret: 'test-webhook-secret', getStore, production: false });
  assert.equal((await preview(new Request(`${origin}/api/captains-intake`, { method: 'POST' }))).status, 503);
  const broken = createIntakeHandler({ webhookSecret: 'test-webhook-secret', getStore: () => ({ setJSON: async () => { throw Error('storage down'); } }) });
  assert.equal((await broken(new Request(`${origin}/api/captains-intake`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amg-captains-secret': 'test-webhook-secret' }, body: JSON.stringify(guest('GuestGHI789')) }))).status, 503);
});

test('a later Captains booking fills the date without counting the guest twice', async () => {
  const id = 'FictionalLaterDate';
  const payload = { customData: { amg_captains_form_id: FORM_ID, amg_captains_location_id: LOCATION_ID, amg_captains_contact_id: id, amg_captains_baseshop: 'CFC' }, first_name: 'Fictional', last_name: 'Later' };
  assert.deepEqual(await (await submit(payload)).json(), { status: 'added' });
  assert.deepEqual(await (await submit({ ...payload, customData: { ...payload.customData, amg_captains_event_date: '2026-12-15' } })).json(), { status: 'date_updated' });
  assert.deepEqual(await (await submit({ ...payload, customData: { ...payload.customData, amg_captains_event_date: '2026-12-15' } })).json(), { status: 'already_counted' });
  assert.equal(data.size, 6);
  const cookie = sessionCookie('server-session-secret', now);
  const page = await report(new Request(`${origin}/captains?date=2026-12-15&baseshop=CFC`, { headers: { cookie } }));
  assert.match(await page.text(), /Fictional Later/);
});
