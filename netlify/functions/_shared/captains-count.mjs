import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const FORM_ID = '9uaKMC8UAtKgK94B0fFk';
export const LOCATION_ID = 'AtelQSh1fxukFliTx7sh';
export const STORE_NAME = 'amg-captains-count-v1';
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

function page(content, title = 'Captains guests') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>${title} · AMG</title><style>
  :root{color-scheme:light;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f5f0;color:#182821}*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:24px;background:radial-gradient(circle at 75% 0%,#e6f0e8,transparent 35%),#f5f5f0}.shell{max-width:720px;margin:clamp(36px,10vh,100px) auto}.brand{display:flex;align-items:center;gap:12px;margin-bottom:40px;font-size:12px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#96722d}.mark{display:grid;place-items:center;width:44px;height:44px;border:2px solid #c5a450;border-radius:50%;background:#122b20;color:#e9cf80;font-size:18px;letter-spacing:0}.card{padding:clamp(24px,6vw,56px);border:1px solid #d9e1d7;border-radius:28px;background:#fff;box-shadow:0 20px 56px #18352913}h1{margin:0 0 12px;font-family:Georgia,serif;font-size:clamp(34px,7vw,54px);line-height:1.1;letter-spacing:-.04em}h2{margin:40px 0 12px;font-size:14px;text-transform:uppercase;letter-spacing:.15em;color:#53665b}p{line-height:1.6;color:#607067}.eyebrow{margin:0 0 16px;font-size:12px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:#93752f}.field{display:grid;gap:9px;margin:28px 0 18px;font-size:14px;font-weight:700}input{width:100%;padding:16px;border:1px solid #bfcfc4;border-radius:14px;font:inherit;font-size:17px}input:focus{outline:3px solid #d7ba69;outline-offset:2px}button{padding:15px 24px;border:0;border-radius:14px;background:#163a2b;color:#fff;font:inherit;font-weight:700;cursor:pointer}button:hover{background:#24583f}.error{color:#a12635}.number{margin:24px 0 4px;font-size:clamp(72px,18vw,148px);line-height:1;font-weight:800;letter-spacing:-.09em;color:#173a2b}.bar{display:flex;justify-content:space-between;align-items:center;gap:20px}.secondary{padding:0;background:none;color:#52675b;text-decoration:underline;text-underline-offset:4px}.secondary:hover{background:none;color:#173a2b}.note{font-size:13px}.teams{list-style:none;padding:0;margin:0}.teams li{display:flex;justify-content:space-between;padding:14px 0;border-top:1px solid #e5ebe5}.teams strong{color:#173a2b}@media(max-width:520px){body{padding:16px}.brand{margin-bottom:24px}.card{border-radius:22px}.bar{align-items:flex-start}}
  .crumb{display:inline-block;margin:10px 0 20px;color:#24583f;font-weight:700;text-underline-offset:3px}.tiles{display:grid;gap:10px;margin:24px 0;list-style:none;padding:0}.tiles a{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 20px;border:1px solid #d9e1d7;border-radius:16px;color:#173a2b;text-decoration:none;background:#f9fbf9;font-weight:750}.tiles a:hover,.tiles a:focus-visible{border-color:#7b9e88;background:#eff6f0}.tiles small{color:#607067;font-weight:600}.guest-list{list-style:none;padding:0;margin:24px 0}.guest-list li{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:16px 0;border-top:1px solid #e5ebe5}.guest-list small{display:block;margin-top:4px;color:#607067}.status{display:inline-block;padding:7px 10px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap}.status-confirmed{background:#d9f3e2;color:#155632}.status-pending{background:#fff0bd;color:#765000}.status-reschedule{background:#fce0df;color:#9b2525}.status-declined{background:#e9e9e9;color:#4b4b4b}@media(max-width:520px){.guest-list li{align-items:flex-start;flex-direction:column}.tiles a{padding:16px}}
  </style></head><body><main class="shell"><div class="brand"><span class="mark">AM</span><span>Anointed Money Group</span></div><section class="card">${content}</section></main></body></html>`;
}

const response = (html, status = 200, extra = {}) => new Response(page(html), { status, headers: { ...HEADERS, ...extra } });
const login = (error = '') => response(`<p class="eyebrow">Private report</p><h1>Captains guests</h1><p>Enter the team passcode to see the number of guests added through the Captains form.</p>${error ? `<p class="error" role="alert">${error}</p>` : ''}<form method="post" action="/captains"><label class="field">Passcode<input type="password" name="passcode" autocomplete="current-password" required autofocus></label><button type="submit">View guest count</button></form>`, error ? 401 : 200);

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

function team(value) {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return TEAMS.has(normalized) ? normalized : 'UNASSIGNED';
}

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const phone = value => {
  const digits = String(value ?? '').replace(/\D/g, '');
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(national) ? `+1${national}` : null;
};
const phoneHash = (secret, value) => createHmac('sha256', secret).update(`captains-phone:v1:${value}`).digest('hex');
const guestKey = id => `guests/${createHash('sha256').update(id).digest('hex')}`;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const CURRENT_FORM_EVENT_DATE = '2026-12-05';
const registrationDay = value => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'unknown';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const eventDate = value => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value.trim());
  if (!Number.isFinite(date.getTime())) return null;
  const day = date.toISOString().slice(0, 10);
  return /^20\d\d-\d\d-\d\d$/.test(day) ? day : null;
};
const eventDay = record => eventDate(record?.booking?.date) || eventDate(record?.eventDate)
  || (registrationDay(record?.addedAt) <= CURRENT_FORM_EVENT_DATE ? CURRENT_FORM_EVENT_DATE : 'unknown');
const dayLabel = value => value === 'unknown' ? 'Event date pending' : new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'full' }).format(new Date(`${value}T12:00:00Z`));
const captainsLink = (date, baseshop) => `/captains?${new URLSearchParams({ date, ...(baseshop ? { baseshop } : {}) })}`;
const responseStatus = guest => {
  if (guest.response?.choice === '1') return { label: 'Confirmed', className: 'confirmed' };
  if (guest.response?.choice === '2') return { label: 'Rescheduled', className: 'reschedule' };
  if (guest.response?.choice === '3') return { label: 'Not attending', className: 'declined' };
  return { label: 'No response', className: 'pending' };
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
      const { blobs } = await getStore().list({ prefix: 'guests/' });
      const total = blobs.length;
      const guests = [];
      for (let start = 0; start < blobs.length; start += 50) {
        const records = await Promise.all(blobs.slice(start, start + 50).map(blob => getStore().get(blob.key, { type: 'json' })));
        for (const record of records) {
          guests.push({ name: record?.name, team: team(record?.team), day: eventDay(record), booking: record?.booking, response: record?.response });
        }
      }
      const selectedDay = new URL(req.url).searchParams.get('date');
      const selectedTeam = new URL(req.url).searchParams.get('baseshop');
      const header = `<div class="bar"><h1>Captains guests</h1><form method="post" action="/captains"><input type="hidden" name="action" value="signout"><button class="secondary" type="submit">Sign out</button></form></div>`;
      if (!selectedDay) {
        const counts = new Map();
        for (const guest of guests) counts.set(guest.day, (counts.get(guest.day) || 0) + 1);
        const dates = [...counts].sort((a, b) => a[0] === 'unknown' ? 1 : b[0] === 'unknown' ? -1 : b[0].localeCompare(a[0]));
        const tiles = dates.length ? dates.map(([day, count]) => `<li><a href="${captainsLink(day)}"><span>${escapeHtml(dayLabel(day))}</span><small>${count} ${count === 1 ? 'guest' : 'guests'} →</small></a></li>`).join('') : '<li>No guests recorded yet.</li>';
        return response(`${header}<div class="number" aria-label="${total} ${total === 1 ? 'guest' : 'guests'}">${total}</div><p>Guests registered through the Captains form. Select a workshop or appointment date to see its baseshops.</p><h2>Event dates</h2><ul class="tiles">${tiles}</ul>`);
      }
      const datedGuests = guests.filter(guest => guest.day === selectedDay);
      if (!datedGuests.length) return response(`${header}<a class="crumb" href="/captains">← All dates</a><p>No guests are assigned to this event date.</p>`, 404);
      const dateHeading = escapeHtml(dayLabel(selectedDay));
      if (!selectedTeam) {
        const counts = new Map();
        for (const guest of datedGuests) counts.set(guest.team, (counts.get(guest.team) || 0) + 1);
        const teams = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        const tiles = teams.map(([name, count]) => `<li><a href="${captainsLink(selectedDay, name)}"><span>${escapeHtml(name)}</span><small>${count} ${count === 1 ? 'guest' : 'guests'} →</small></a></li>`).join('');
        return response(`${header}<a class="crumb" href="/captains">← All dates</a><h2>${dateHeading}</h2><p>${datedGuests.length} ${datedGuests.length === 1 ? 'guest' : 'guests'} assigned to this date. Select a baseshop to see their responses.</p><ul class="tiles">${tiles}</ul>`);
      }
      const teamGuests = datedGuests.filter(guest => guest.team === selectedTeam);
      if (!teamGuests.length) return response(`${header}<a class="crumb" href="${captainsLink(selectedDay)}">← ${dateHeading}</a><p>No guests were registered for this baseshop.</p>`, 404);
      teamGuests.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      const rows = teamGuests.map(guest => {
        const status = responseStatus(guest);
        const booking = guest.booking ? `${escapeHtml(guest.booking.date)} ${escapeHtml(guest.booking.time)}` : 'Booking details pending';
        return `<li><span><strong>${escapeHtml(guest.name || 'Guest name pending')}</strong><small>${booking}</small></span><span class="status status-${status.className}">${status.label}</span></li>`;
      }).join('');
      return response(`${header}<a class="crumb" href="${captainsLink(selectedDay)}">← ${dateHeading}</a><h2>${escapeHtml(selectedTeam)} · ${teamGuests.length} ${teamGuests.length === 1 ? 'guest' : 'guests'}</h2><ul class="guest-list">${rows}</ul><p class="note">Green: confirmed · Yellow: no response · Red: rescheduled. Refresh for the latest reply.</p>`);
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
    if (!data || typeof data !== 'object' || formId !== FORM_ID) return json({ error: 'Unrecognized form submission', field: 'form_id' }, 400);
    if (locationId !== LOCATION_ID) return json({ error: 'Unrecognized form submission', field: 'location_id' }, 400);
    if (typeof contactId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(contactId)) return json({ error: 'Unrecognized form submission', field: 'id' }, 400);
    const key = guestKey(contactId);
    try {
      const guestName = [data.first_name, data.last_name].filter(part => typeof part === 'string' && part.trim()).join(' ').trim().slice(0, 120);
      const number = phone(data.phone);
      const suppliedEventDate = customData.amg_captains_event_date || data.amg_captains_event_date || data.event_date || data.calendar?.startTime;
      const selectedEventDate = eventDate(suppliedEventDate);
      if (suppliedEventDate && !selectedEventDate) return json({ error: 'Invalid event date' }, 400);
      const store = getStore();
      const result = await store.setJSON(key, { team: team(customData.amg_captains_baseshop ?? data.amg_captains_baseshop ?? data.amg_mds), addedAt: new Date(now()).toISOString(), ...(selectedEventDate ? { eventDate: selectedEventDate } : {}), ...(guestName ? { name: guestName } : {}), ...(number && sessionSecret ? { phoneHash: phoneHash(sessionSecret, number) } : {}) }, { onlyIfNew: true });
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

export function createQuoReplyHandler({ webhookKey, sessionSecret, getStore, production = true, now = () => Date.now() }) {
  return async req => {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (!production || !webhookKey || !sessionSecret) return json({ error: 'Unavailable' }, 503);
    const body = await readLimited(req, 32768);
    if (body === null) return json({ error: 'Payload too large' }, 413);
    const id = req.headers.get('webhook-id');
    const stamp = req.headers.get('webhook-timestamp');
    const signatures = req.headers.get('webhook-signature') || '';
    const timestamp = Number(stamp);
    if (!id || !stamp || !Number.isFinite(timestamp) || Math.abs(Math.floor(now() / 1000) - timestamp) > 300 || !/^whsec_[A-Za-z0-9+/=_-]+$/.test(webhookKey)) return json({ error: 'Invalid signature' }, 401);
    const secret = Buffer.from(webhookKey.slice(6), 'base64');
    const expected = createHmac('sha256', secret).update(`${id}.${stamp}.${body}`).digest('base64');
    if (!signatures.split(' ').some(part => part.startsWith('v1,') && equal(part.slice(3), expected))) return json({ error: 'Invalid signature' }, 401);
    let event;
    try { event = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
    if (event?.type !== 'message.received' || typeof event.id !== 'string' || event?.data?.resource?.direction !== 'incoming') return json({ status: 'ignored' });
    const choice = String(event.data.resource.text || '').trim();
    const sender = phone(event.data.context?.senderIdentifier);
    const recipients = event.data.context?.recipientIdentifiers;
    const receivedAt = Date.parse(event.data.resource.createdAt);
    if (!['1', '2', '3'].includes(choice) || !sender || !Array.isArray(recipients) || !recipients.includes('+13017602910') || !Number.isFinite(receivedAt)) return json({ status: 'ignored' });
    try {
      const store = getStore();
      const { blobs } = await store.list({ prefix: 'guests/' });
      const targetHash = phoneHash(sessionSecret, sender);
      let match;
      for (const blob of blobs) {
        const record = await store.get(blob.key, { type: 'json' });
        const sentAt = Date.parse(record?.booking?.sentAt);
        if (record?.phoneHash === targetHash && Number.isFinite(sentAt) && receivedAt >= sentAt && receivedAt <= sentAt + 30 * 86400000 && (!match || sentAt > match.sentAt)) match = { key: blob.key, record, sentAt };
      }
      if (!match) return json({ status: 'no_booking_match' });
      if (match.record.response?.eventId === event.id) return json({ status: 'already_recorded' });
      if (match.record.response && Date.parse(match.record.response.receivedAt) > receivedAt) return json({ status: 'older_reply' });
      await store.setJSON(match.key, { ...match.record, response: { choice, receivedAt: new Date(receivedAt).toISOString(), eventId: event.id } });
      return json({ status: 'recorded' });
    } catch { return json({ error: 'Reply status unavailable' }, 503); }
  };
}
