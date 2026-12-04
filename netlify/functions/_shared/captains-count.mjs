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
      const counts = new Map();
      const guests = [];
      for (let start = 0; start < blobs.length; start += 50) {
        const records = await Promise.all(blobs.slice(start, start + 50).map(blob => getStore().get(blob.key, { type: 'json' })));
        for (const record of records) {
          const name = team(record?.team);
          counts.set(name, (counts.get(name) || 0) + 1);
          guests.push({ name: record?.name, team: name, addedAt: record?.addedAt, booking: record?.booking, response: record?.response });
        }
      }
      const groups = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const breakdown = groups.length ? `<h2>By AMG MD</h2><ul class="teams">${groups.map(([name, count]) => `<li><span>${name}</span><strong>${count}</strong></li>`).join('')}</ul>` : '';
      guests.sort((a, b) => String(b.booking?.sentAt || b.addedAt || '').localeCompare(String(a.booking?.sentAt || a.addedAt || '')));
      const rows = guests.length ? guests.map(guest => {
        const label = { '1': 'Confirmed', '2': 'Needs reschedule', '3': 'Not attending' }[guest.response?.choice] || (guest.booking ? 'Awaiting reply' : 'Not booked');
        return `<li><span><strong>${escapeHtml(guest.name || 'Guest name pending')}</strong><br><small>${escapeHtml(guest.team)}${guest.booking ? ` · ${escapeHtml(guest.booking.date)} ${escapeHtml(guest.booking.time)}` : ''}</small></span><strong>${label}</strong></li>`;
      }).join('') : '<li>No guests recorded yet.</li>';
      return response(`<p class="eyebrow">Captains form · private report</p><div class="bar"><h1>Guests added</h1><form method="post" action="/captains"><input type="hidden" name="action" value="signout"><button class="secondary" type="submit">Sign out</button></form></div><div class="number" aria-label="${total} guests">${total}</div><p>Unique guests received by this report since the form connection was activated.</p>${breakdown}<h2>Guest responses</h2><ul class="teams">${rows}</ul><p class="note">Reload this page for the latest status. Replies to the booking text are shown after a confirmed booking is sent.</p>`);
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
    if (!data || typeof data !== 'object' || data.form_id !== FORM_ID || data.location_id !== LOCATION_ID || typeof data.id !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(data.id)) {
      return Response.json({ error: 'Unrecognized form submission' }, { status: 400 });
    }
    const key = guestKey(data.id);
    try {
      const guestName = [data.first_name, data.last_name].filter(part => typeof part === 'string' && part.trim()).join(' ').trim().slice(0, 120);
      const number = phone(data.phone);
      const result = await getStore().setJSON(key, { team: team(data.amg_mds), addedAt: new Date(now()).toISOString(), ...(guestName ? { name: guestName } : {}), ...(number && sessionSecret ? { phoneHash: phoneHash(sessionSecret, number) } : {}) }, { onlyIfNew: true });
      return Response.json({ status: result.modified ? 'added' : 'already_counted' }, { headers: { 'cache-control': 'no-store' } });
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
