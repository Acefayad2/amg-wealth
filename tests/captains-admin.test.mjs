import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminCaptainsHandler, purgeExpiredGuests } from '../netlify/functions/_shared/captains-admin.mjs';
import { createIntakeHandler, createReportHandler, FORM_ID, MANUAL_FORM_ID, LOCATION_ID, guestKey, phoneHash, sessionCookie } from '../netlify/functions/_shared/captains-count.mjs';

const now = Date.parse('2026-12-12T15:00:00Z');
const origin = 'https://anointedmoneygroup.com';
const entries = new Map();
const store = {
  async setJSON(key, value, options) { if (options?.onlyIfNew && entries.has(key) || options?.onlyIfMatch && options.onlyIfMatch !== JSON.stringify(entries.get(key))) return { modified: false }; entries.set(key, value); return { modified: true }; },
  async getWithMetadata(key) { return entries.has(key) ? {data:structuredClone(entries.get(key)),etag:JSON.stringify(entries.get(key))} : null; },
  async get(key) { return entries.get(key) ?? null; },
  async list({ prefix }) { return { blobs: [...entries.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
  async delete(key) { entries.delete(key); },
};
const admin = createAdminCaptainsHandler({ authenticate: async req => { if (req.headers.get('authorization') !== 'Bearer admin') throw Object.assign(new Error('Sign in required.'), { status: 401 }); return { id: 'admin-1' }; }, getStore: () => store, now: () => now });
const intake = createIntakeHandler({ webhookSecret: 'form-secret', sessionSecret: 'session-secret', getStore: () => store, now: () => now });
const request = (body, token = 'admin') => new Request(`${origin}/api/admin/captains`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body.action === 'set_attendance' ? { expectedAttendance: entries.get(`attendance/${body.id?.slice(7)}`)?.status || 'pending', expectedAttendanceAt: entries.get(`attendance/${body.id?.slice(7)}`)?.updatedAt || '', expectedEventDate: entries.get(body.id)?.eventDate || 'unknown', ...body } : body) });
const submission = (id = 'HighLevelGuestABC123', date = '2026-12-19', overrides = {}) => new Request(`${origin}/api/captains-intake`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amg-captains-secret': 'form-secret' }, body: JSON.stringify({ customData: { amg_captains_form_id: MANUAL_FORM_ID, amg_captains_location_id: LOCATION_ID, amg_captains_contact_id: id, amg_captains_baseshop: 'CFC', amg_captains_event_date: date }, first_name: 'Fictional', last_name: 'Guest', phone: '+12025550101', ...overrides }) });

test('a separate HighLevel form adds a dated guest without SMS and the admin records attendance', async () => {
  assert.equal((await admin(request({ action: 'set_attendance', id: guestKey('x'), status: 'attended' }, 'wrong'))).status, 401);
  assert.equal((await intake(submission())).status, 200);
  assert.deepEqual(await (await intake(submission())).json(), { status: 'already_counted' });
  const id = guestKey('HighLevelGuestABC123:2026-12-19');
  assert.equal(entries.get(id).source, 'manual_form');
  assert.equal(entries.get(id).phoneHash, phoneHash('session-secret', '+12025550101'));
  assert.equal(JSON.stringify(entries.get(id)).includes('+12025550101'), false);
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

test('manual form requires a valid date and baseshop and can count a later event for the same contact', async () => {
  assert.equal((await intake(submission('DifferentGuestABC', ''))).status, 400);
  assert.equal((await intake(submission('DifferentGuestABC', '2026-12-19', { customData: { amg_captains_form_id: MANUAL_FORM_ID, amg_captains_location_id: LOCATION_ID, amg_captains_contact_id: 'DifferentGuestABC', amg_captains_baseshop: 'unknown', amg_captains_event_date: '2026-12-19' } }))).status, 400);
  assert.equal((await intake(submission('DifferentGuestABC', '2026-12-19'))).status, 200);
  assert.equal((await intake(submission('DifferentGuestABC', '2026-12-20'))).status, 200);
  assert(entries.has(guestKey('DifferentGuestABC:2026-12-19')));
  assert(entries.has(guestKey('DifferentGuestABC:2026-12-20')));
  assert.equal((await admin(request({ action: 'add_guest' }))).status, 400);
});

test('manual form does not duplicate an existing Captains form guest for the same event', async () => {
  const original = { customData: { amg_captains_form_id: FORM_ID, amg_captains_location_id: LOCATION_ID, amg_captains_contact_id: 'ExistingGuestABC', amg_captains_baseshop: 'CFC', amg_captains_event_date: '2026-12-19' }, first_name: 'Fictional', last_name: 'Guest', phone: '+12025550101' };
  const requestOriginal = new Request(`${origin}/api/captains-intake`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-amg-captains-secret': 'form-secret' }, body: JSON.stringify(original) });
  assert.equal((await intake(requestOriginal)).status, 200);
  assert.deepEqual(await (await intake(submission('ExistingGuestABC'))).json(), { status: 'already_counted' });
  assert(!entries.has(guestKey('ExistingGuestABC:2026-12-19')));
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

test('stale attendance and changed event snapshots cannot overwrite a teammate update',async()=>{
  const id=guestKey('stale-fixture');entries.set(id,{name:'Fictional attendance',team:'AMG',eventDate:'2026-12-19',addedAt:new Date(now).toISOString()});
  const original={action:'set_attendance',id,status:'attended',expectedAttendance:'pending',expectedAttendanceAt:'',expectedEventDate:'2026-12-19'};
  assert.equal((await admin(request(original))).status,200);
  assert.equal((await admin(request({...original,status:'no_show'}))).status,409);
  assert.equal(entries.get(`attendance/${id.slice(7)}`).status,'attended');
  assert.equal((await admin(request({...original,expectedEventDate:'2026-12-20'}))).status,409);
});
test('concurrent attendance writes sharing one revision allow only one conditional write',async()=>{
  const id=guestKey('concurrent-fixture');entries.set(id,{name:'Fictional concurrency',team:'AMG',eventDate:'2026-12-19',addedAt:new Date(now).toISOString()});
  const base={action:'set_attendance',id,expectedAttendance:'pending',expectedAttendanceAt:'',expectedEventDate:'2026-12-19'};
  const responses=await Promise.all(['attended','no_show'].map(status=>admin(request({...base,status}))));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
});
test('revoked admin cannot write attendance and a captured older UI must refresh',async()=>{
  const id=guestKey('revoked-fixture');entries.set(id,{name:'Fictional revocation',team:'AMG',eventDate:'2026-12-19',addedAt:new Date(now).toISOString()});let checks=0;
  const handler=createAdminCaptainsHandler({authenticate:async()=>{if(++checks>1)throw Object.assign(Error('Admin access required'),{status:403});return{id:'admin-1'}},getStore:()=>store,now:()=>now});
  assert.equal((await handler(request({action:'set_attendance',id,status:'attended'}))).status,403);
  assert(!entries.has(`attendance/${id.slice(7)}`));
  const legacy=new Request(`${origin}/api/admin/captains`,{method:'POST',headers:{authorization:'Bearer admin'},body:JSON.stringify({action:'set_attendance',id,status:'attended'})});
  assert.equal((await admin(legacy)).status,409);
});

test('guest list and passcode view show saved inviter without exposing guest contact data', async () => {
  const id = guestKey('GuestCardFixture:2026-12-19');
  const original = submission('GuestCardFixture', '2026-12-19', {
    customData: { amg_captains_form_id: MANUAL_FORM_ID, amg_captains_location_id: LOCATION_ID, amg_captains_contact_id: 'GuestCardFixture', amg_captains_baseshop: 'CFC', amg_captains_event_date: '2026-12-19', amg_captains_agent_first: 'Fixture', amg_captains_agent_last: 'Inviter', amg_captains_agent_code: 'ABCD' },
    first_name: 'Card', last_name: 'Fixture', email: 'guest@example.invalid', phone: '+12025550109',
  });
  assert.equal((await intake(original)).status, 200);
  assert.equal(entries.get(id).guestEmail, 'guest@example.invalid');
  assert(!JSON.stringify(entries.get(id)).includes('+12025550109'));
  const snapshot = await (await admin(new Request(origin + '/api/admin/captains', { headers:{authorization:'Bearer admin'} }))).json();
  assert.equal(snapshot.guests.find(g => g.id === id).inviterName, 'Fixture Inviter');
  assert(!JSON.stringify(snapshot).includes('guest@example.invalid'));
  assert(!JSON.stringify(snapshot).includes('ABCD'));
  const report = createReportHandler({ passcode:'pass', sessionSecret:'session-secret', getStore:()=>store, now:()=>now });
  const html = await (await report(new Request(origin + '/captains?date=2026-12-19&baseshop=CFC', {headers:{cookie:sessionCookie('session-secret', now)}}))).text();
  assert.match(html, /Invited by: Fixture Inviter/);
  assert.doesNotMatch(html, /guest@example\.invalid|12025550109/);
});
