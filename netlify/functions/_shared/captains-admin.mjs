import { eventDate, eventDay, guestKey, isExpired, LOCATION_ID, phone, phoneHash, team } from './captains-count.mjs';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'private, no-store' } });
const GUEST_ID = /^guests\/[a-f0-9]{64}$/;
const attendanceKey = key => `attendance/${key.slice(7)}`;

async function records(store, now) {
  const { blobs } = await store.list({ prefix: 'guests/' });
  const items = [];
  for (let start = 0; start < blobs.length; start += 50) {
    const page = blobs.slice(start, start + 50);
    const guests = await Promise.all(page.map(blob => store.get(blob.key, { type: 'json' })));
    const attendance = await Promise.all(page.map(blob => store.get(attendanceKey(blob.key), { type: 'json' })));
    for (let index = 0; index < page.length; index++) {
      const guest = guests[index];
      if (!guest || isExpired(guest, now)) continue;
      items.push({ id: page[index].key, name: guest.name || 'Guest name pending', team: team(guest.team), eventDate: eventDay(guest), response: guest.response?.choice || null, attendance: attendance[index]?.status || 'pending', source: guest.source || 'form' });
    }
  }
  items.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.name.localeCompare(b.name));
  return items;
}

export function createAdminCaptainsHandler({ authenticate, getStore, upsertContact, sessionSecret, now = () => Date.now() }) {
  return async req => {
    try {
      const admin = await authenticate(req);
      const store = getStore();
      if (req.method === 'GET') return json({ guests: await records(store, now()) });
      if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      const length = Number(req.headers.get('content-length'));
      if (length > 4096) return json({ error: 'Request too large.' }, 413);
      const input = await req.json();
      if (input?.action === 'set_attendance') {
        if (!GUEST_ID.test(input.id || '') || !['pending', 'attended', 'no_show'].includes(input.status)) return json({ error: 'Invalid attendance update.' }, 400);
        const guest = await store.get(input.id, { type: 'json' });
        if (!guest || isExpired(guest, now())) return json({ error: 'Guest unavailable.' }, 404);
        await store.setJSON(attendanceKey(input.id), { status: input.status, updatedAt: new Date(now()).toISOString(), updatedBy: admin.id });
        return json({ status: input.status });
      }
      if (input?.action === 'add_guest') {
        const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
        const number = phone(input.phone);
        const date = eventDate(input.eventDate);
        const baseshop = team(input.team);
        if (!name || name.length > 120 || !number || !date || date !== input.eventDate || baseshop === 'UNASSIGNED') return json({ error: 'Enter a name, US phone, event date, and baseshop.' }, 400);
        if (isExpired({ eventDate: date }, now())) return json({ error: 'The event date is outside the six-month tracker window.' }, 400);
        if (!upsertContact) return json({ error: 'HighLevel contact connection is unavailable.' }, 503);
        const contact = await upsertContact({ name, phone: number, eventDate: date, team: baseshop });
        if (!contact?.id || !/^[A-Za-z0-9_-]{8,100}$/.test(contact.id)) return json({ error: 'HighLevel did not confirm the guest.' }, 502);
        const formRecord = await store.get(guestKey(contact.id), { type: 'json' });
        if (formRecord && eventDay(formRecord) === date && !isExpired(formRecord, now())) return json({ status: 'already_tracked', id: guestKey(contact.id) });
        const key = guestKey(`${contact.id}:${date}`);
        const created = await store.setJSON(key, { name, team: baseshop, eventDate: date, addedAt: new Date(now()).toISOString(), source: 'communications', ...(sessionSecret ? { phoneHash: phoneHash(sessionSecret, number) } : {}) }, { onlyIfNew: true });
        return json({ status: created.modified ? 'added' : 'already_tracked', id: key }, created.modified ? 201 : 200);
      }
      return json({ error: 'Unknown action.' }, 400);
    } catch (error) {
      if (error instanceof SyntaxError) return json({ error: 'Invalid request.' }, 400);
      const status = Number.isInteger(error?.status) ? error.status : 503;
      return json({ error: status === 503 ? 'Captains connection is temporarily unavailable.' : error.message || 'Captains request failed.' }, status);
    }
  };
}

export async function purgeExpiredGuests({ getStore, now = () => Date.now() }) {
  const store = getStore();
  const { blobs } = await store.list({ prefix: 'guests/' });
  let deleted = 0;
  for (const blob of blobs) {
    const guest = await store.get(blob.key, { type: 'json' });
    if (!guest || !isExpired(guest, now())) continue;
    await store.delete(blob.key);
    await store.delete(attendanceKey(blob.key));
    deleted += 1;
  }
  return { deleted };
}

export function createHighLevelContactWriter({ token, fetcher = fetch }) {
  if (!token) return null;
  return async ({ name, phone: number, eventDate: date, team: baseshop }) => {
    const [firstName, ...last] = name.split(' ');
    const headers = { authorization: `Bearer ${token}`, version: 'v3', 'content-type': 'application/json', accept: 'application/json' };
    const result = await fetcher('https://services.leadconnectorhq.com/contacts/upsert', {
      method: 'POST', headers, body: JSON.stringify({ locationId: LOCATION_ID, firstName, lastName: last.join(' '), phone: number }),
    });
    if (!result.ok) throw Object.assign(new Error('HighLevel could not save the contact.'), { status: 502 });
    const contact = (await result.json()).contact;
    if (!contact?.id) throw Object.assign(new Error('HighLevel did not return a contact ID.'), { status: 502 });
    const tagged = await fetcher(`https://services.leadconnectorhq.com/contacts/${encodeURIComponent(contact.id)}/tags`, {
      method: 'POST', headers, body: JSON.stringify({ tags: ['captains guest', `captains ${baseshop.toLowerCase()}`, `captains ${date}`] }),
    });
    if (!tagged.ok) throw Object.assign(new Error('HighLevel contact was saved, but its guest tag was not confirmed. Retry safely.'), { status: 502 });
    return contact;
  };
}
