import test from 'node:test';
import assert from 'node:assert/strict';
import { boardModel, readBoardGuests } from '../netlify/functions/_shared/bom-board.mjs';
import { createBoardHandler, renderBoard } from '../netlify/functions/_shared/bom-board-page.mjs';
import { sessionCookie } from '../netlify/functions/_shared/captains-count.mjs';

const now = Date.parse('2026-12-16T06:00:00Z');
const base = 'https://anointedmoneygroup.com/bom-guests';
const secret = 'fixture-session-secret';
const visit = (identity, team, day, extra = {}) => ({ identity, name: identity, team, day, response: null, responseAt: '', attendance: 'pending', attendanceAt: '', ...extra });
const guests = [
  visit('Aster', 'ACE', '2026-12-17', { attendance: 'attended' }),
  visit('Bianca', 'AMG', '2026-12-17', { response: '1' }),
  visit('Cameron', 'AMG', '2026-12-19', { response: '2', responseMeaning: 'declined' }),
  visit('Dahlia', 'ACE', '2026-12-19', { attendance: 'attended' }),
  visit('Eden', 'CWG', '2026-11-19', { attendance: 'attended' }),
  visit('Finley', 'UNASSIGNED', '2026-12-19'),
  visit('Grey', 'AMG', 'unknown'),
];
const authorized = (query = '') => new Request(`${base}${query}`, { headers: { cookie: sessionCookie(secret, now) } });

test('month and exact BOM selection keep unrelated events out and share tied baseshop ranks', () => {
  const m = boardModel(guests, new URLSearchParams('month=2026-12&bom=2026-12-19'), now);
  assert.equal(m.monthTotals.invited, 5);
  assert.equal(m.monthTotals.attended, 2);
  assert.equal(m.monthTotals.confirmed, 1);
  assert.equal(m.eventTotals.invited, 3);
  assert.deepEqual(m.guests.map(g => g.name), ['Cameron', 'Dahlia', 'Finley']);
  assert.deepEqual(m.monthRanking.map(r => [r.name, r.rank, r.invited, r.leader]), [['ACE', 1, 2, true], ['AMG', 1, 2, true]]);
  assert.equal(m.undated, 1);
});

test('text confirmation never counts as attendance and attendance rank uses recorded attendance', () => {
  const m = boardModel(guests, new URLSearchParams('month=2026-12&rank=attended&bom=2026-12-17'), now);
  assert.equal(m.monthRanking[0].name, 'ACE');
  assert.equal(m.monthRanking[0].attended, 2);
  assert.equal(m.monthRanking[1].attended, 0);
  assert.equal(m.guests.find(g => g.name === 'Bianca').attendance, 'pending');
  assert.equal(m.guests.find(g => g.name === 'Bianca').reply.tone, 'confirmed');
  const empty = boardModel(guests, new URLSearchParams('month=2026-11&bom=2026-11-19&rank=invited'), now);
  assert.equal(empty.eventTotals.invited, 1);
});

test('private exact identity deduplicates repeat submissions within one event, not across events', () => {
  const m = boardModel([
    visit('private-hash', 'AMG', '2026-12-17'),
    visit('private-hash', 'AMG', '2026-12-17', { response: '2', responseMeaning: 'declined', responseAt: '2026-12-16T10:00:00Z' }),
    visit('private-hash', 'AMG', '2026-12-17', { response: '1', responseAt: '2026-12-16T11:00:00Z', attendance: 'attended', attendanceAt: '2026-12-17T15:00:00Z' }),
    visit('private-hash', 'AMG', '2026-12-19'),
  ], new URLSearchParams('month=2026-12&bom=2026-12-17'), now);
  assert.equal(m.monthTotals.invited, 2);
  assert.equal(m.eventTotals.invited, 1);
  assert.equal(m.eventTotals.attended, 1);
  assert.equal(m.guests[0].reply.tone, 'confirmed');
});

test('ambiguous baseshop credit is withheld instead of assigning the guest to two leaders', () => {
  const m = boardModel([visit('same', 'AMG', '2026-12-19'), visit('same', 'ACE', '2026-12-19')], new URLSearchParams('bom=2026-12-19'), now);
  assert.equal(m.monthTotals.invited, 1);
  assert.equal(m.monthRanking.length, 0);
  assert.equal(m.guests[0].team, 'UNASSIGNED');
});

test('a BOM from another month and an injected month cannot expose cross-month guest lists', () => {
  const m = boardModel(guests, new URLSearchParams('month=2026-12&bom=2026-11-19'), now);
  assert.equal(m.day, null); assert.equal(m.guests.length, 0);
  const malformed = boardModel(guests, new URLSearchParams('month=%22%3E%3Cscript%3E'), now);
  assert.equal(malformed.month, '2026-12');
  const filtered = boardModel(guests, new URLSearchParams('month=2026-12&bom=2026-12-19&team=ACE'), now);
  assert.deepEqual(filtered.guests.map(g => g.name), ['Dahlia']);
});

test('unmarked attendance produces no fictitious attendance leader', () => {
  const m = boardModel([visit('one', 'ACE', '2026-12-19')], new URLSearchParams('rank=attended'), now);
  assert.equal(m.monthRanking[0].leader, false);
});

test('store reads exclude expired and explicit fixture guests and never write records', async () => {
  const entries = new Map([
    ['guests/active', { name: 'Active person', phoneHash: 'private-digest', team: 'ACE', eventDate: '2026-12-19' }],
    ['attendance/active', { status: 'attended', updatedAt: '2026-12-19T15:00:00Z' }],
    ['guests/old', { name: 'Expired', team: 'AMG', eventDate: '2026-01-01' }],
    ['guests/test', { name: 'QA', team: 'AMG', eventDate: '2026-12-19', isTest: true }],
    ['guests/legacy', { name: 'Fictional Captains QA Date19B', team: 'CFC', eventDate: '2026-12-19' }],
    ['guests/owner-acceptance', { name: 'Jacob Fayad', source: 'manual_form', team: 'ACE', eventDate: '2026-12-19' }],
  ]);
  const loaded = await readBoardGuests({ list: async () => ({ blobs: [...entries.keys()].filter(k => k.startsWith('guests/')).map(key => ({ key })) }), get: async key => entries.get(key) }, now);
  assert.equal(loaded.length, 1); assert.equal(loaded[0].attendance, 'attended');
  const m = boardModel(loaded, new URLSearchParams('bom=2026-12-19'), now);
  assert.equal(JSON.stringify(m).includes('private-digest'), false);
});

test('guest names are escaped and private references, phone numbers and edit controls are not rendered', async () => {
  const response = renderBoard([visit('private-digest', 'ACE', '2026-12-19', { name: '<script>alert(1)</script>', phone: '+12025550101' })], new URLSearchParams('bom=2026-12-19'), now);
  const html = await response.text();
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /private-digest|12025550101|set_attendance|data-captains-id|api\/admin/);
  assert.match(response.headers.get('cache-control'), /private, no-store/);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
});

test('unauthenticated and expired sessions reveal no guest data and do not read the store', async () => {
  let accessed = false;
  const handler = createBoardHandler({ passcode: 'fixture-passcode', sessionSecret: secret, getStore: () => { accessed = true; throw Error('Must not read'); }, now: () => now });
  const result = await handler(new Request(base));
  assert.equal(result.status, 200); assert.match(await result.text(), /Captains team passcode/); assert.equal(accessed, false);
  const expired = await handler(new Request(base, { headers: { cookie: sessionCookie(secret, now - 13 * 3600000) } }));
  assert.match(await expired.text(), /Captains team passcode/); assert.equal(accessed, false);
});

test('existing team passcode issues the existing signed private cookie, rejects wrong codes and forged origins', async () => {
  const handler = createBoardHandler({ passcode: 'fixture-passcode', sessionSecret: secret, getStore: () => null, now: () => now });
  const login = await handler(new Request(base));
  assert.equal(login.headers.get('referrer-policy'), 'same-origin', 'browser form posts retain their same-origin identity without leaking referrers to other sites');
  const request = (body, origin = 'https://anointedmoneygroup.com') => new Request(base, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin }, body });
  assert.equal((await handler(request('passcode=wrong'))).status, 401);
  const result = await handler(request('passcode=fixture-passcode'));
  assert.equal(result.status, 303); assert.equal(result.headers.get('location'), '/bom-guests');
  assert.match(result.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await handler(request('passcode=fixture-passcode', 'https://other.example'))).status, 403);
  assert.equal((await handler(request('passcode=fixture-passcode', 'null'))).status, 403);
  assert.equal((await handler(request('passcode=' + 'a'.repeat(2050)))).status, 413);
});

test('authorized board uses current attendance, has no write action and fails closed on store errors', async () => {
  const data = { name: 'Current guest', team: 'ACE', eventDate: '2026-12-19' };
  let attendance = { status: 'pending' };
  const store = { list: async () => ({ blobs: [{ key: 'guests/abc' }] }), get: async key => key.startsWith('guests/') ? data : attendance };
  const handler = createBoardHandler({ passcode: 'fixture-passcode', sessionSecret: secret, getStore: () => store, now: () => now });
  assert.match(await (await handler(authorized('?bom=2026-12-19'))).text(), /Not marked yet/);
  attendance = { status: 'attended', updatedAt: new Date(now).toISOString() };
  assert.match(await (await handler(authorized('?bom=2026-12-19'))).text(), /attendance-attended/);
  const patch = new Request(base, { method: 'PATCH', headers: { cookie: sessionCookie(secret, now) }, body: '{}' });
  assert.equal((await handler(patch)).status, 405);
  const broken = createBoardHandler({ passcode: 'fixture-passcode', sessionSecret: secret, getStore: () => { throw Error('Private DB string'); }, now: () => now });
  const response = await broken(authorized()); assert.equal(response.status, 503); assert.doesNotMatch(await response.text(), /Private DB string/);
});


test('per-BOM ranking links preserve the chosen baseshop guest filter', async () => {
  const html = await renderBoard(guests, new URLSearchParams('month=2026-12&bom=2026-12-19&team=ACE'), now).text();
  assert.match(html, /rank=attended&amp;team=ACE#event-guests/);
});

test('monthly top inviters and actual attendance leaders stay independent of event, filter and selected ranking', () => {
  const rows=[];
  for(const [shop,count,attended] of [['AMG',5,1],['ACE',4,3],['CWG',3,3],['LWW',3,0],['SFG',1,0]])
    for(let i=0;i<count;i++)rows.push(visit(`${shop}-${i}`,shop,i%2?'2026-12-17':'2026-12-19',{attendance:i<attended?'attended':'pending',response:'1'}));
  rows.push(visit('same-event-duplicate','SFG','2026-11-19',{attendance:'attended'}));
  const params=new URLSearchParams('month=2026-12&bom=2026-12-19&team=SFG&rank=attended');
  const m=boardModel(rows,params,now);
  assert.deepEqual(m.monthHighlights.inviters.map(r=>[r.name,r.invited,r.rank]),[['AMG',5,1],['ACE',4,2],['CWG',3,3],['LWW',3,3]]);
  assert.deepEqual(m.monthHighlights.attendanceLeaders.map(r=>[r.name,r.attended]),[['ACE',3],['CWG',3]]);
  assert.equal(m.monthTotals.confirmed,16);assert.equal(m.monthTotals.attended,7);
  assert.deepEqual(m.monthHighlights,boardModel(rows,new URLSearchParams('month=2026-12'),now).monthHighlights);
});

test('monthly highlights handle empty months and never award attendance for confirmations or unassigned credit', async () => {
  const onlyConfirmed=[visit('one','AMG','2026-12-19',{response:'1'}),visit('two','UNASSIGNED','2026-12-19',{attendance:'attended'})];
  assert.deepEqual(boardModel(onlyConfirmed,new URLSearchParams(),now).monthHighlights.attendanceLeaders,[]);
  const empty=boardModel(onlyConfirmed,new URLSearchParams('month=2026-11'),now);
  assert.deepEqual(empty.monthHighlights,{inviters:[],attendanceLeaders:[]});
  const html=await renderBoard(onlyConfirmed,new URLSearchParams(),now).text();
  assert.match(html,/Top 3 baseshops/);assert.match(html,/No attended guests credited to a baseshop yet/);
  assert.match(html,/Only guests marked Attended count/);assert.doesNotMatch(html,/Leading this month/);
});

test('new attendance reads change the monthly spotlight without changing invitations', async () => {
  const record={name:'Guest',team:'AMG',eventDate:'2026-12-19',response:{choice:'1'}};let attended=false;
  const store={list:async()=>({blobs:[{key:'guests/one'}]}),get:async key=>key.startsWith('guests/')?record:{status:attended?'attended':'pending'}};
  const before=await readBoardGuests(store,now);
  assert.equal(boardModel(before,new URLSearchParams(),now).monthHighlights.attendanceLeaders.length,0);
  attended=true;
  const after=boardModel(await readBoardGuests(store,now),new URLSearchParams(),now);
  assert.equal(after.monthHighlights.inviters[0].invited,1);assert.equal(after.monthHighlights.attendanceLeaders[0].attended,1);
  const html=await renderBoard(await readBoardGuests(store,now),new URLSearchParams(),now).text();
  assert.match(html,/Leading this month/);assert.match(html,/<b>1<\/b> guest attended/);
});
