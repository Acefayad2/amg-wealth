import { guestKey, LOCATION_ID, phone, phoneHash } from './captains-count.mjs';

const EVENT_DATE = '2026-12-19';
const EVENT_LABEL = 'Financial Workshop · December 19, 2026';
const REGISTRATION_CUTOFF = Date.parse('2026-12-19T10:00:00-05:00');
const CWG_SHEET = 'https://script.google.com/macros/s/AKfycbyakNQIhkhszrd3I527Dp-D1mUQJ2rphTseyuJd_WGj2PAVX_O2IxMUXtlLK3DA1ERS/exec';
const SITES = {
  ACE: {
    origins: ['https://www.acefinancial.services', 'https://acefinancial.services', 'https://ace-financials.netlify.app'],
    sheet: 'https://script.google.com/macros/s/AKfycbzU4UQUOFWg_dK-JgtGEcE4m6yEkjlRh3n_-QevuQJuzGXKpzU3MV92oaSA6FmBAFGB/exec',
    codes: new Map(Object.entries({ Jacob: '1349053', Alden: '1423191', Kamala: '1421291', Kaleo: '1421925', Travon: '1427842', Sarah: '1440570', Nile: '1358088' })),
    sheetOnly: new Set(['Flyer / Other']),
  },
  CWG: {
    origins: ['https://cwgfinancial.org', 'https://www.cwgfinancial.org', 'https://cwgfinacial.netlify.app'],
    sheet: CWG_SHEET,
    codes: new Map(Object.entries({ Safinat: '1296768', Ariana: '1358992', David: '1440342', Daniel: '1440341', Daylin: '1436167', Leah: '1438735' })),
    sheetOnly: new Set(['Mariama', 'Candice', 'Naquan', 'Nevaeh', 'Jaleel', 'Tayo', 'Tre', 'Flyer / Other']),
  },
};

const safeSheetText = value => /^[=+@-]/.test(value) ? "'" + value : value;
const sheetPhone = number => number.slice(2, 5) + '-' + number.slice(5, 8) + '-' + number.slice(8);

async function saveToSheet(send, site, team, name, number, inviter) {
  const isAce = team === 'ACE';
  const body = isAce
    ? new URLSearchParams({ guest_name: name, phone: number, invited_by: inviter, event: EVENT_LABEL })
    : JSON.stringify({ agent: 'Workshop RSVPs - Dec 19 2026', name: safeSheetText(name), phone: sheetPhone(number), status: 'Invited by ' + inviter, notes: EVENT_LABEL });
  const res = await send(site.sheet, {
    method: 'POST',
    headers: { 'content-type': isAce ? 'application/x-www-form-urlencoded' : 'text/plain;charset=UTF-8' },
    body,
    signal: AbortSignal.timeout(8500),
  });
  if (!res.ok) throw new Error('Sheet HTTP error');
  const result = await res.json();
  if (isAce ? result.ok !== true : result.result !== 'success') throw new Error('Sheet write rejected');
}

async function saveCwgInviterCredit(send, name, number, inviter) {
  const res = await send(CWG_SHEET, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({
      agent: inviter === 'Flyer / Other' ? 'Safinat' : inviter,
      name: safeSheetText(name), phone: sheetPhone(number), status: "RSVP'd - Dec 19 Workshop",
      notes: EVENT_LABEL + (inviter === 'Flyer / Other' ? ' · guest chose Flyer / Other' : ''),
    }),
    signal: AbortSignal.timeout(3500),
  });
  if (!res.ok || (await res.json()).result !== 'success') throw new Error('Inviter tab write failed');
}

async function upsertHighLevel(send, token, phpFieldId, name, number, team, code) {
  const res = await send('https://services.leadconnectorhq.com/contacts/upsert', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, version: '2021-07-28', 'content-type': 'application/json' },
    body: JSON.stringify({
      locationId: LOCATION_ID, name, phone: number, source: `${team} Financial Workshop RSVP`,
      ...(phpFieldId ? { customFields: [{ id: phpFieldId, fieldValue: code }] } : {}),
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error('HighLevel upsert failed');
  const { contact } = await res.json();
  if (!contact?.id) throw new Error('HighLevel contact ID missing');
  return contact.id;
}

export function createWorkshopRsvpHandler({ getStore, sessionSecret, highLevelToken, phpFieldId, production = true, send = fetch, now = Date.now, log = console.error }) {
  return async (request, team) => {
    const site = SITES[team];
    const origin = request.headers.get('origin');
    if (!site?.origins.includes(origin)) return new Response(null, { status: 403 });
    const headers = { 'access-control-allow-origin': origin, vary: 'Origin', 'cache-control': 'no-store' };
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method !== 'POST') return reply({ ok: false }, 405);
    if (!production || !sessionSecret) return reply({ ok: false }, 503);
    if (now() >= REGISTRATION_CUTOFF) return reply({ ok: false, error: 'Registration has closed.' }, 410);

    let data;
    try {
      const reader = request.body?.getReader();
      const chunks = [];
      let size = 0;
      while (reader) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2048) {
          await reader.cancel();
          return reply({ ok: false }, 413);
        }
        chunks.push(value);
      }
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return reply({ ok: false }, 400);
    }
    if (data?.honeypot) return reply({ ok: true });
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    const number = typeof data?.phone === 'string' ? phone(data.phone) : null;
    const inviter = data?.inviter;
    const code = site.codes.get(inviter);
    if (!name || name.length > 120 || !number || (!code && !site.sheetOnly.has(inviter))) {
      return reply({ ok: false, error: 'Check the guest name, phone, and inviter.' }, 400);
    }

    try {
      await saveToSheet(send, site, team, name, number, inviter);
    } catch {
      log('Workshop RSVP sheet write failed', { team });
      return reply({ ok: false }, 502);
    }
    const credit = team === 'CWG'
      ? saveCwgInviterCredit(send, name, number, inviter).catch(() => log('Workshop RSVP inviter tab write failed', { team }))
      : Promise.resolve();
    if (!code) {
      await credit;
      return reply({ ok: true });
    }

    const hash = phoneHash(sessionSecret, number);
    try {
      const record = {
        name, team, eventDate: EVENT_DATE, addedAt: new Date(now()).toISOString(),
        phoneHash: hash, source: 'workshop_rsvp', inviter, phpCode: code,
      };
      const store = getStore();
      const key = guestKey(`workshop-rsvp:${EVENT_DATE}:${team}:${hash}`);
      await store.setJSON(key, record, { onlyIfNew: true });
      const saved = await store.get(key, { type: 'json' });
      if (highLevelToken && saved && !saved.highLevelContactId) {
        const highLevelContactId = await upsertHighLevel(send, highLevelToken, phpFieldId, name, number, saved.team, saved.phpCode);
        await store.setJSON(key, { ...saved, highLevelContactId });
      }
    } catch {
      log('Workshop RSVP Captains/HighLevel sync failed after Sheets write', { team });
    }
    await credit;
    return reply({ ok: true });
  };
}
