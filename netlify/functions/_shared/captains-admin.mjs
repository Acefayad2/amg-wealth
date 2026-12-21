import { eventDay, isExpired, team } from './captains-count.mjs';
import { creditKey, validCredit } from './inviter-credit.mjs';
import { guestExclusionReason, uniqueVisits } from './bom-board.mjs';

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
    const credits = await Promise.all(guests.map((guest, index) => {
      const key = guest && !isExpired(guest, now) ? creditKey(page[index].key, eventDay(guest)) : null;
      return key ? store.get(key, { type: 'json' }) : null;
    }));
    for (let index = 0; index < page.length; index++) {
      const guest = guests[index];
      if (!guest || isExpired(guest, now)) continue;
      const testReason = guestExclusionReason(guest);
      const day = eventDay(guest);
      const inviter = validCredit(credits[index], day);
      items.push({ inviter, id: page[index].key, identity: guest.phoneHash || page[index].key, name: guest.name || 'Guest name pending', team: team(guest.team), day: eventDay(guest), response: guest.response?.choice || null, responseMeaning: guest.response?.meaning || null, responseAt: guest.response?.receivedAt || '', optedOut: guest.smsOptedOut === true, attendance: attendance[index]?.status || 'pending', attendanceAt: attendance[index]?.updatedAt || '', source: guest.source || 'form', isTest: !!testReason, testReason, invitation: guest.booking?.source === 'quo_sync' ? { body: guest.booking.body, venue: guest.booking.venue, time: guest.booking.time, status: guest.booking.status, sentAt: guest.booking.sentAt } : null });
    }
  }
  const present = ({ identity, day, optedOut, inviter, inviterConflict, ...item }) => ({ ...item, inviterName: inviterConflict ? null : inviter?.name ?? null, eventDate: day, smsOptedOut: optedOut });
  const sort = rows => rows.map(present).sort((a,b) => b.eventDate.localeCompare(a.eventDate) || a.name.localeCompare(b.name));
  return { guests: sort(items), canonicalGuests: sort(uniqueVisits(items.filter(item => !item.isTest))), checkedAt: new Date(now).toISOString() };
}

export function createAdminCaptainsHandler({ authenticate, getStore, syncReplies, now = () => Date.now() }) {
  return async req => {
    try {
      const admin = await authenticate(req);
      const store = getStore();
      if (req.method === 'GET') {
        const snapshot = await records(store, now());
        if ((await authenticate(req)).id !== admin.id) return json({ error: 'Admin access changed. Sign in again.' }, 403);
        return json(snapshot);
      }
      if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
      const length = Number(req.headers.get('content-length'));
      if (length > 4096) return json({ error: 'Request too large.' }, 413);
      const input = await req.json();
      if (input?.action === 'sync_replies') {
        if (!syncReplies) return json({ error: 'Reply sync is available on the live AMG portal only.' }, 503);
        try {
          const sync = await syncReplies({ store, eventDate: input.eventDate });
          return json({ sync, ...await records(store, now()) });
        } catch (error) {
          return json({ error: error.message || 'Quo replies could not be verified. Existing replies were kept.' }, error.status === 400 ? 400 : 503);
        }
      }
      if (input?.action === 'set_attendance') {
        if (!GUEST_ID.test(input.id || '') || !['pending', 'attended', 'no_show'].includes(input.status)) return json({ error: 'Invalid attendance update.' }, 400);
        if (typeof input.expectedAttendanceAt !== 'string' || !['pending','attended','no_show'].includes(input.expectedAttendance) || typeof input.expectedEventDate !== 'string') return json({ error: 'Refresh the guest list before saving attendance.' }, 409);
        const guest = await store.get(input.id, { type: 'json' });
        if (!guest || isExpired(guest, now())) return json({ error: 'Guest unavailable.' }, 404);
        if (eventDay(guest) !== input.expectedEventDate) return json({ error: 'This guest’s event changed. Refresh and review the current event.' }, 409);
        const saved = await store.getWithMetadata(attendanceKey(input.id), { type: 'json' });
        if ((saved?.data?.updatedAt || '') !== input.expectedAttendanceAt || (saved?.data?.status || 'pending') !== input.expectedAttendance) return json({ error: 'Attendance changed on another screen. Refresh and review it before saving.' }, 409);
        if ((await authenticate(req)).id !== admin.id) return json({ error: 'Admin access changed. Sign in again.' }, 403);
        const currentGuest = await store.get(input.id, { type: 'json' });
        if (!currentGuest || isExpired(currentGuest, now()) || eventDay(currentGuest) !== input.expectedEventDate) return json({ error: 'The guest or event changed. Refresh before saving attendance.' }, 409);
        const updatedAt = new Date(now()).toISOString();
        const write = await store.setJSON(attendanceKey(input.id), { status: input.status, updatedAt, updatedBy: admin.id }, saved ? { onlyIfMatch: saved.etag } : { onlyIfNew: true });
        if (!write.modified) return json({ error: 'Attendance changed on another screen. Refresh and review it before saving.' }, 409);
        return json({ status: input.status, updatedAt });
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
