import { creditKey, validCredit, inviterFromSubmission, saveInviterCredit } from './inviter-credit.mjs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const FORM_ID = '9uaKMC8UAtKgK94B0fFk';
export const MANUAL_FORM_ID = 'Dg5V1MfMXLoYHGEvo8WX';
export const LOCATION_ID = 'AtelQSh1fxukFliTx7sh';
export const STORE_NAME = 'amg-captains-count-v1';
export const guestReplyChoice = value => /^confirm$/i.test(String(value ?? '').trim()) ? '1' : String(value ?? '').trim();
const COOKIE_NAME = '__Host-amg_captains';
const SESSION_MS = 12 * 60 * 60 * 1000;
const TEAMS = new Set(['AFG', 'AMG', 'BFR', 'CFC', 'CWG', 'LWW', 'MTS', 'SFG', 'SFS', 'VALOR', 'WBS', 'ACE', 'LP', 'OTHER MDS']);
const HEADERS = {
  'cache-control': 'private, no-store',
  'content-type': 'text/html; charset=utf-8',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};

function equal(a, b) {
  const left = Buffer.from(a || '');
  const right = Buffer.from(b || '');
  return left.length === right.length && timingSafeEqual(left, right);
}

function signature(secret, expires) {
  return createHmac('sha256', secret).update(`captains-report:v1:${expires}`).digest('base64url');
}

export function sessionCookie(secret, now = Date.now()) {
  const expires = now + SESSION_MS;
  return `${COOKIE_NAME}=v1.${expires}.${signature(secret, expires)}; Path=/; Max-Age=${SESSION_MS / 1000}; HttpOnly; Secure; SameSite=Strict`;
}

export function hasSession(req, secret, now = Date.now()) {
  if (!secret) return false;
  const value = req.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  const match = /^v1\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value || '');
  if (!match) return false;
  const expires = Number(match[1]);
  return expires > now && expires <= now + SESSION_MS && equal(match[2], signature(secret, expires));
}

function page(content, title = 'Captains Tracker') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${title} · AMG</title><style>
  :root{color-scheme:light;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f5f0;color:#182821}*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:24px;background:#f5f5f0}.shell{max-width:760px;margin:32px auto}.brand{display:flex;align-items:center;gap:12px;margin-bottom:24px;font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#836224}.mark{display:grid;place-items:center;width:44px;height:44px;border:2px solid #c5a450;border-radius:50%;background:#122b20;color:#e9cf80;font-size:18px;letter-spacing:0}.card{padding:clamp(24px,4vw,40px);border:1px solid #d9e1d7;border-radius:16px;background:#fff}h1{margin:0;font-family:Georgia,serif;font-size:clamp(32px,5vw,44px);line-height:1.12;letter-spacing:-.03em}h2{margin:28px 0 12px;font-size:18px;line-height:1.3;color:#182821}p{margin:12px 0;line-height:1.55;color:#52645a}.field{display:grid;gap:9px;margin:28px 0 18px;font-size:14px;font-weight:700}input{width:100%;padding:16px;border:1px solid #bfcfc4;border-radius:12px;font:inherit;font-size:17px}button{min-height:44px;padding:11px 20px;border:0;border-radius:12px;background:#163a2b;color:#fff;font:inherit;font-weight:700;cursor:pointer}button:hover{background:#24583f}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #b38a31;outline-offset:3px}::selection{background:#e9cf80;color:#122b20}.error{color:#a12635}.bar{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}.bar h1{min-width:0}.bar form{flex:none}.secondary{flex:none;padding:0;background:none;color:#52675b;text-decoration:underline;text-underline-offset:4px;white-space:nowrap}.secondary:hover{background:none;color:#173a2b}.summary{display:flex;align-items:baseline;gap:8px;margin:20px 0 0;padding:0 0 14px;border-bottom:1px solid #d9e1d7;color:#173a2b}.summary strong{font-size:28px;line-height:1;font-variant-numeric:tabular-nums}.summary span{font-weight:700}.helper{margin:14px 0 0}.crumb{display:inline-flex;align-items:center;min-height:44px;margin:8px 0 12px;color:#24583f;font-weight:700;text-underline-offset:3px}.tiles{list-style:none;padding:0;margin:8px 0 0;border-top:1px solid #e5ebe5}.tiles li{border-bottom:1px solid #e5ebe5}.tiles a{display:grid;grid-template-columns:minmax(0,1fr) max-content;align-items:center;gap:12px;min-height:58px;padding:12px 2px;color:#173a2b;text-decoration:none;font-weight:700}.tiles a:hover{color:#24583f;text-decoration:underline;text-underline-offset:3px}.tiles small{color:#52645a;font-size:13px;font-weight:600;white-space:nowrap}.tiles .empty{padding:18px 2px;color:#52645a}.response-key{display:flex;flex-wrap:wrap;gap:8px 16px;margin:16px 0;font-size:13px;font-weight:700}.response-key span{display:inline-flex;align-items:center;gap:7px}.response-key i{width:13px;height:13px;border-radius:4px;border:1px solid currentColor}.key-confirmed{color:#155632}.key-declined{color:#9b2525}.key-follow-up{color:#765000}.key-confirmed i{background:#d9f3e2}.key-declined i{background:#fce0df}.key-follow-up i{background:#fff0bd}.guest-list{list-style:none;padding:0;margin:16px 0}.guest-list li{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-top:6px;padding:14px;border-radius:12px}.guest-list li.reply-confirmed{background:#e9f8ee}.guest-list li.reply-declined{background:#fdf0ef}.guest-list li.reply-follow-up{background:#fff8df}.guest-list small{display:block;margin-top:4px;color:#52645a}.status{display:inline-block;padding:7px 10px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap}.status-confirmed{background:#d9f3e2;color:#155632}.status-follow-up{background:#fff0bd;color:#765000}.status-declined{background:#fce0df;color:#9b2525}.note{font-size:13px}@media(max-width:520px){body{padding:16px}.shell{margin:16px auto}.brand{margin-bottom:20px}.card{padding:22px}.bar{gap:12px}.secondary{font-size:14px}.guest-list li{align-items:flex-start;flex-direction:column}}
  </style></head><body><main class="shell"><div class="brand"><span class="mark">AM</span><span>Anointed Money Group</span></div><section class="card">${content}</section></main></body></html>`;
}

const response = (html, status = 200, extra = {}) => new Response(page(html), { status, headers: { ...HEADERS, ...extra } });
const login = (error = '') => response(`<h1>Captains Tracker</h1><p>Enter the team passcode to view guest registrations by event date and baseshop.</p>${error ? `<p class="error" role="alert">${error}</p>` : ''}<form method="post" action="/captains"><label class="field">Passcode<input type="password" name="passcode" autocomplete="current-password" required autofocus></label><button type="submit">Open tracker</button></form>`, error ? 401 : 200);

async function readLimited(req, limit) {
  const reader = req.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function team(value) {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return TEAMS.has(normalized) ? normalized : 'UNASSIGNED';
}

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const phone = value => {
  const digits = String(value ?? '').replace(/\D/g, '');
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(national) ? `+1${national}` : null;
};
export const captainsGuestEmail = value => typeof value === 'string' && value.trim().length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value.trim()) ? value.trim() : null;
export const phoneHash = (secret, value) => createHmac('sha256', secret).update(`captains-phone:v1:${value}`).digest('hex');
export const guestKey = id => `guests/${createHash('sha256').update(id).digest('hex')}`;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const CURRENT_FORM_EVENT_DATE = '2026-12-05';
const registrationDay = value => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'unknown';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export const eventDate = value => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value.trim());
  if (!Number.isFinite(date.getTime())) return null;
  const day = date.toISOString().slice(0, 10);
  return /^20\d\d-\d\d-\d\d$/.test(day) ? day : null;
};
export const eventDay = record => eventDate(record?.booking?.date) || eventDate(record?.eventDate)
  || (registrationDay(record?.addedAt) <= CURRENT_FORM_EVENT_DATE ? CURRENT_FORM_EVENT_DATE : 'unknown');
export const retentionUntil = record => {
  const day = eventDay(record) === 'unknown' ? registrationDay(record?.addedAt) : eventDay(record);
  if (day === 'unknown') return null;
  const [year, month, date] = day.split('-').map(Number);
  const firstOfTarget = new Date(Date.UTC(year, month - 1 + 6, 1));
  const lastDate = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
  return Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), Math.min(date, lastDate));
};
export const isExpired = (record, now = Date.now()) => {
  const until = retentionUntil(record);
  return until !== null && now >= until;
};
const dayLabel = value => value === 'unknown' ? 'Event date pending' : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'full' }).format(new Date(`${value}T12:00:00Z`));
const captainsLink = (date, baseshop) => `/captains?${new URLSearchParams({ date, ...(baseshop ? { baseshop } : {}) })}`;
const responseStatus = guest => {
  if (guest.smsOptedOut) return { label: 'Texting opted out', className: 'follow-up' };
  if (guest.response?.choice === '1') return { label: 'Confirmed', className: 'confirmed' };
  if (guest.response?.meaning === 'declined') return { label: 'Not attending', className: 'declined' };
  if (guest.response?.choice === '2') return { label: 'Needs follow-up · reschedule', className: 'follow-up' };
  if (guest.response?.choice === '3') return { label: 'Not attending', className: 'declined' };
  return { label: 'Needs follow-up · no reply', className: 'follow-up' };
};

export function createReportHandler({ passcode, sessionSecret, getStore, now = () => Date.now() }) {
  return async req => {
    if (!passcode || !sessionSecret) return response('<h1>Report unavailable</h1><p>Please try again later.</p>', 503);
    if (req.method === 'POST') {
      if (!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return response('<h1>Unsupported form</h1>', 415);
      const body = await readLimited(req, 2048);
      if (body === null) return response('<h1>Request too large</h1>', 413);
      const data = new URLSearchParams(body);
      if (data.get('action') === 'signout') return new Response(null, { status: 303, headers: { location: '/captains', 'set-cookie': `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`, 'cache-control': 'private, no-store' } });
      if (!equal(String(data.get('passcode') || ''), passcode)) return login('That passcode did not match. Try again.');
      return new Response(null, { status: 303, headers: { location: '/captains', 'set-cookie': sessionCookie(sessionSecret, now()), 'cache-control': 'private, no-store' } });
    }
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
    if (!hasSession(req, sessionSecret, now())) return login();
    try {
      const store = getStore();
      const { blobs } = await store.list({ prefix: 'guests/' });
      const total = blobs.length;
      const guests = [];
      for (let start = 0; start < blobs.length; start += 50) {
        const page = blobs.slice(start, start + 50);
        const records = await Promise.all(page.map(blob => store.get(blob.key, { type: 'json' })));
        const attendance = await Promise.all(page.map(blob => store.get(`attendance/${blob.key.slice(7)}`, { type: 'json' })));
        const credits = await Promise.all(records.map((record, index) => {
          const key = record && !isExpired(record, now()) ? creditKey(page[index].key, eventDay(record)) : null;
          return key ? store.get(key, { type: 'json' }) : null;
        }));
        for (let index = 0; index < records.length; index++) {
          const record = records[index];
          if (!record || isExpired(record, now())) continue;
          const inviter = validCredit(credits[index], eventDay(record));
          guests.push({ inviterName: inviter?.name ?? null, name: record.name, team: team(record.team), day: eventDay(record), booking: record.booking, response: record.response, smsOptedOut: record.smsOptedOut, attendance: attendance[index]?.status });
        }
      }
      const selectedDay = new URL(req.url).searchParams.get('date');
      const selectedTeam = new URL(req.url).searchParams.get('baseshop');
      const header = `<div class="bar"><h1>Captains Tracker</h1><form method="post" action="/captains"><input type="hidden" name="action" value="signout"><button class="secondary" type="submit">Sign out</button></form></div>`;
      if (!selectedDay) {
        const counts = new Map();
        for (const guest of guests) counts.set(guest.day, (counts.get(guest.day) || 0) + 1);
        const dates = [...counts].sort((a, b) => a[0] === 'unknown' ? 1 : b[0] === 'unknown' ? -1 : b[0].localeCompare(a[0]));
        const tiles = dates.length ? dates.map(([day, count]) => `<li><a href="${captainsLink(day)}"><span>${escapeHtml(dayLabel(day))}</span><small>${count} ${count === 1 ? 'guest' : 'guests'}</small></a></li>`).join('') : '<li class="empty">No guests recorded yet.</li>';
        return response(`${header}<p class="summary"><strong>${total}</strong><span>${total === 1 ? 'guest' : 'guests'} tracked</span></p><p class="helper">Select a workshop or appointment date to view baseshops and guests.</p><h2>Event dates</h2><ul class="tiles">${tiles}</ul>`);
      }
      const datedGuests = guests.filter(guest => guest.day === selectedDay);
      if (!datedGuests.length) return response(`${header}<a class="crumb" href="/captains">← All dates</a><p>No guests are assigned to this event date.</p>`, 404);
      const dateHeading = escapeHtml(dayLabel(selectedDay));
      if (!selectedTeam) {
        const counts = new Map();
        for (const guest of datedGuests) counts.set(guest.team, (counts.get(guest.team) || 0) + 1);
        const teams = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        const tiles = teams.map(([name, count]) => `<li><a href="${captainsLink(selectedDay, name)}"><span>${escapeHtml(name)}</span><small>${count} ${count === 1 ? 'guest' : 'guests'}</small></a></li>`).join('');
        return response(`${header}<a class="crumb" href="/captains">← All dates</a><h2>${dateHeading}</h2><p>${datedGuests.length} ${datedGuests.length === 1 ? 'guest' : 'guests'} assigned to this date. Select a baseshop to see their responses.</p><ul class="tiles">${tiles}</ul>`);
      }
      const teamGuests = datedGuests.filter(guest => guest.team === selectedTeam);
      if (!teamGuests.length) return response(`${header}<a class="crumb" href="${captainsLink(selectedDay)}">← ${dateHeading}</a><p>No guests were registered for this baseshop.</p>`, 404);
      teamGuests.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      const rows = teamGuests.map(guest => {
        const status = responseStatus(guest);
        const attendance = guest.attendance === 'attended' ? 'Attended' : guest.attendance === 'no_show' ? 'Did not attend' : 'Attendance pending';
        const booking = guest.booking ? `${escapeHtml(guest.booking.date)} ${escapeHtml(guest.booking.time)} · ` : '';
        const venue = guest.booking?.source === 'quo_sync' && guest.booking?.venue ? `<small>${escapeHtml(guest.booking.venue)}</small>` : '';
        return `<li class="reply-${status.className}"><span><strong>${escapeHtml(guest.name || 'Guest name pending')}</strong><small>Invited by: ${escapeHtml(guest.inviterName || 'Not recorded')}</small><small>${booking}${attendance}</small>${venue}</span><span class="status status-${status.className}">${status.label}</span></li>`;
      }).join('');
      return response(`${header}<a class="crumb" href="${captainsLink(selectedDay)}">← ${dateHeading}</a><h2>${escapeHtml(selectedTeam)} · ${teamGuests.length} ${teamGuests.length === 1 ? 'guest' : 'guests'}</h2><div class="response-key" aria-label="Text reply color key"><span class="key-confirmed"><i aria-hidden="true"></i>Green: confirmed by text</span><span class="key-follow-up"><i aria-hidden="true"></i>Yellow: needs follow-up</span><span class="key-declined"><i aria-hidden="true"></i>Red: not attending</span></div><ul class="guest-list">${rows}</ul><p class="note">Colors show text replies. Attendance is recorded separately in AMG Communications.</p>`);
    } catch {
      return response('<h1>Count unavailable</h1><p>Please try again shortly.</p>', 503);
    }
  };
}

export function createIntakeHandler({ webhookSecret, sessionSecret, getStore, production = true, now = () => Date.now() }) {
  return async req => {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    if (!production || !webhookSecret) return Response.json({ error: 'Unavailable' }, { status: 503 });
    if (!equal(req.headers.get('x-amg-captains-secret'), webhookSecret)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await readLimited(req, 8192);
    if (body === null) return Response.json({ error: 'Payload too large' }, { status: 413 });
    let data;
    try { data = JSON.parse(body); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }); }
    const customData = data?.customData && typeof data.customData === 'object' && !Array.isArray(data.customData) ? data.customData : {};
    const formId = customData.amg_captains_form_id ?? data?.amg_captains_form_id ?? data?.form_id;
    const locationId = customData.amg_captains_location_id ?? data?.amg_captains_location_id ?? data?.location_id ?? data?.location?.id;
    const contactId = customData.amg_captains_contact_id ?? data?.amg_captains_contact_id ?? data?.id;
    const manual = formId === MANUAL_FORM_ID;
    if (!data || typeof data !== 'object' || (formId !== FORM_ID && !manual)) return json({ error: 'Unrecognized form submission', field: 'form_id' }, 400);
    if (locationId !== LOCATION_ID) return json({ error: 'Unrecognized form submission', field: 'location_id' }, 400);
    if (typeof contactId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(contactId)) return json({ error: 'Unrecognized form submission', field: 'id' }, 400);
    try {
      const guestName = [data.first_name, data.last_name].filter(part => typeof part === 'string' && part.trim()).join(' ').trim().slice(0, 120);
      const number = phone(data.phone);
      const guestEmail = number && sessionSecret ? captainsGuestEmail(data.email) : null;
      const suppliedEventDate = customData.amg_captains_event_date || data.amg_captains_event_date || data.event_date || data.calendar?.startTime;
      const selectedEventDate = eventDate(suppliedEventDate);
      if (suppliedEventDate && !selectedEventDate) return json({ error: 'Invalid event date' }, 400);
      const baseshop = team(customData.amg_captains_baseshop ?? data.amg_captains_baseshop ?? data.amg_mds);
      if (manual && (!guestName || !number || !selectedEventDate || baseshop === 'UNASSIGNED')) return json({ error: 'Manual guest needs name, phone, workshop date, and baseshop' }, 400);
      if (manual && isExpired({ eventDate: selectedEventDate }, now())) return json({ error: 'Event date is outside the tracker window' }, 400);
      const inviter = inviterFromSubmission(data, sessionSecret);
      const key = guestKey(manual ? `${contactId}:${selectedEventDate}` : contactId);
      const store = getStore();
      if (manual) {
        const existing = await store.get(guestKey(contactId), { type: 'json' });
        if (existing && eventDay(existing) === selectedEventDate && !isExpired(existing, now())) {
          await saveInviterCredit(store, guestKey(contactId), selectedEventDate, inviter);
          return json({ status: 'already_counted' });
        }
      }
      const result = await store.setJSON(key, { team: baseshop, addedAt: new Date(now()).toISOString(), ...(manual ? { source: 'manual_form' } : {}), ...(selectedEventDate ? { eventDate: selectedEventDate } : {}), ...(guestName ? { name: guestName } : {}), ...(guestEmail ? { guestEmail, guestEmailPhoneHash: phoneHash(sessionSecret, number) } : {}), ...(number && sessionSecret ? { phoneHash: phoneHash(sessionSecret, number) } : {}) }, { onlyIfNew: true });
      if (selectedEventDate) await saveInviterCredit(store, key, selectedEventDate, inviter);
      if (!result.modified && selectedEventDate) {
        const current = await store.get(key, { type: 'json' });
        if (current && current.eventDate !== selectedEventDate) {
          await store.setJSON(key, { ...current, eventDate: selectedEventDate });
          return json({ status: 'date_updated' });
        }
      }
      return json({ status: result.modified ? 'added' : 'already_counted' });
    } catch {
      return Response.json({ error: 'Guest could not be counted' }, { status: 503 });
    }
  };
}

export function createBookingStatusHandler({ webhookSecret, sessionSecret, getStore, production = true, now = () => Date.now() }) {
  return async req => {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!production || !webhookSecret || !sessionSecret) return json({ error: 'Unavailable' }, 503);
    if (!equal(req.headers.get('x-amg-booking-status-secret'), webhookSecret)) return json({ error: 'Unauthorized' }, 401);
    const body = await readLimited(req, 4096);
    if (body === null) return json({ error: 'Payload too large' }, 413);
    let data;
    try { data = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
    if (data?.location_id !== LOCATION_ID || typeof data.contact_id !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(data.contact_id) || !phone(data.phone) || !['date', 'time', 'quo_message_id'].every(key => typeof data[key] === 'string' && data[key].length > 0 && data[key].length < 250)) return json({ error: 'Invalid booking' }, 400);
    const key = guestKey(data.contact_id);
    try {
      const store = getStore();
      const current = await store.get(key, { type: 'json' });
      if (!current) return json({ status: 'guest_not_counted' });
      if (current.booking?.quoMessageId === data.quo_message_id) return json({ status: 'already_recorded' });
      const name = [data.first_name, data.last_name].filter(part => typeof part === 'string' && part.trim()).join(' ').trim().slice(0, 120);
      await store.setJSON(key, { ...current, ...(!current.name && name ? { name } : {}), phoneHash: phoneHash(sessionSecret, phone(data.phone)), booking: { date: data.date, time: data.time, quoMessageId: data.quo_message_id, sentAt: new Date(now()).toISOString() }, response: null });
      return json({ status: 'recorded' });
    } catch { return json({ error: 'Booking status unavailable' }, 503); }
  };
}

export function createQuoReplyHandler({ webhookKey, sessionSecret, phoneNumberId, onVerifiedMessage, getStore, production = true, now = () => Date.now() }) {
  return async req => {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!production || !webhookKey || !sessionSecret) return json({ error: 'Unavailable' }, 503);
    const body = await readLimited(req, 32768);
    if (body === null) return json({ error: 'Payload too large' }, 413);
    const modern = webhookKey.startsWith('whsec_');
    if (modern) {
      const id = req.headers.get('webhook-id'), stamp = req.headers.get('webhook-timestamp');
      if (!id || !stamp || !Number.isFinite(Number(stamp)) || Math.abs(Math.floor(now() / 1000) - Number(stamp)) > 300 || !/^whsec_[A-Za-z0-9+/=_-]+$/.test(webhookKey)) return json({ error: 'Invalid signature' }, 401);
      const expected = createHmac('sha256', Buffer.from(webhookKey.slice(6), 'base64')).update(`${id}.${stamp}.${body}`).digest('base64');
      if (!(req.headers.get('webhook-signature') || '').split(' ').some(part => part.startsWith('v1,') && equal(part.slice(3), expected))) return json({ error: 'Invalid signature' }, 401);
    } else {
      const parts = (req.headers.get('openphone-signature') || '').split(';');
      const [scheme, version, stamp, digest] = parts;
      if (parts.length !== 4 || scheme !== 'hmac' || version !== '1' || !stamp || !Number.isFinite(Number(stamp)) || Math.abs(now() - Number(stamp)) > 300000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(webhookKey)) return json({ error: 'Invalid signature' }, 401);
      const expected = createHmac('sha256', Buffer.from(webhookKey, 'base64')).update(`${stamp}.${body}`).digest('base64');
      if (!equal(digest, expected)) return json({ error: 'Invalid signature' }, 401);
    }
    let event;
    try { event = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
    const resource = modern ? event?.data?.resource : event?.data?.object;
    const context = modern ? event?.data?.context : { senderIdentifier: resource?.from, recipientIdentifiers: resource?.to, phoneNumberId: resource?.phoneNumberId };
    if (event?.type !== 'message.received' || typeof event.id !== 'string' || resource?.direction !== 'incoming') return json({ status: 'ignored' });
    const raw = String(resource.text ?? resource.body ?? '').trim();
    const choice = guestReplyChoice(raw), sender = phone(context?.senderIdentifier), recipients = context?.recipientIdentifiers;
    const receivedAt = Date.parse(resource.createdAt);
    const optedOut = /^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT|REVOKE|OPTOUT)$/i.test(raw), optedIn = /^START$/i.test(raw);
    if ((!['1', '2', '3'].includes(choice) && !optedOut && !optedIn) || !sender || !Array.isArray(recipients) || recipients.length !== 1 || phone(recipients[0]) !== '+13017602910' || (phoneNumberId && context?.phoneNumberId !== phoneNumberId) || !Number.isFinite(receivedAt) || receivedAt > now() + 300000) return json({ status: 'ignored' });
    try {
      if (onVerifiedMessage) return json(await onVerifiedMessage({store: getStore(), sender, resource, eventId: event.id}));
      const store = getStore(), { blobs } = await store.list({ prefix: 'guests/' }), targetHash = phoneHash(sessionSecret, sender);
      let match;
      for (let start = 0; start < blobs.length; start += 50) {
        const batch = blobs.slice(start, start + 50), records = await Promise.all(batch.map(blob => store.get(blob.key, { type: 'json' })));
        for (let i = 0; i < batch.length; i++) {
          const record = records[i], sentAt = Date.parse(record?.booking?.sentAt);
          if (record?.phoneHash === targetHash && !isExpired(record, now()) && Number.isFinite(sentAt) && receivedAt >= sentAt && receivedAt <= sentAt + 30 * 86400000 && (!match || sentAt > match.sentAt)) match = { key: batch[i].key, sentAt };
        }
      }
      if (!match) return json({ status: 'no_booking_match' });
      const snapshot = await store.getWithMetadata(match.key, { type: 'json' }), current = snapshot?.data;
      if (!current || !snapshot.etag || current.phoneHash !== targetHash || Date.parse(current.booking?.sentAt) !== match.sentAt) return json({ error: 'Guest changed; retry delivery' }, 503);
      const previous = optedOut || optedIn ? current.smsConsent : current.response;
      if (previous?.eventId === event.id) return json({ status: 'already_recorded' });
      if (previous && Date.parse(previous.receivedAt) >= receivedAt) return json({ status: 'older_reply' });
      const stamp = { receivedAt: new Date(receivedAt).toISOString(), eventId: event.id };
      const next = optedOut || optedIn ? { ...current, smsOptedOut: optedOut, smsConsent: stamp }
        : { ...current, response: { choice, ...stamp, ...(choice === '2' && /no longer can attend,?\s*please respond [“"']?2/i.test(current.booking?.body || '') ? { meaning: 'declined' } : {}) } };
      const result = await store.setJSON(match.key, next, { onlyIfMatch: snapshot.etag });
      if (!result.modified) return json({ error: 'Guest changed; retry delivery' }, 503);
      return json({ status: 'recorded' });
    } catch { return json({ error: 'Reply status unavailable' }, 503); }
  };
}
