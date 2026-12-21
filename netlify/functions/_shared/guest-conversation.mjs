import { captainsGuestEmail, eventDay, isExpired, phone, phoneHash } from './captains-count.mjs';
import { AMG_NUMBER } from './captains-sync.mjs';
import { isOptOutKeyword } from '../../../integrations/message-content.mjs';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
const fail = (message, status = 503) => Object.assign(new Error(message), { status });
export function createGuestConversationHandler({ authenticate, getStore, findContact, findPhone, sendStatus, apiKey, phoneNumberId, sessionSecret, request = fetch, production = true, now = Date.now }) {
  return async req => {
    try {
      const actor = await authenticate(req);
      if (req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      if (!production || !apiKey || !sessionSecret || !/^PN[\w-]+$/.test(phoneNumberId || '')) throw fail('Guest conversations are available on the live AMG dashboard only.');
      const params = new URL(req.url).searchParams, id = params.get('guest');
      if (!/^guests\/[a-f0-9]{64}$/.test(id || '')) throw fail('Choose a tracked guest.', 400);
      const store = getStore(), guest = await store.get(id, { type: 'json' });
      if (!guest || isExpired(guest, now())) throw fail('This guest is no longer available.', 404);
      if (!/^[a-f0-9]{64}$/.test(guest.phoneHash || '')) throw fail('This registration has no verified guest phone link. Update the guest registration first.', 409);
      const deadline = now() + 16000;
      const read = async path => {
        const remaining = deadline - now(); if (remaining <= 0) throw fail('The conversation check timed out. Try again.');
        const response = await request(new URL(path, 'https://api.quo.com'), { headers: { authorization: apiKey, 'Quo-Api-Version': '2026-03-30', accept: 'application/json' }, signal: AbortSignal.timeout(remaining) });
        if (!response.ok) throw fail('Quo could not load this conversation. Saved messages are unchanged.');
        return response.json();
      };
      const matches = number => number && number !== AMG_NUMBER && phoneHash(sessionSecret, number) === guest.phoneHash;
      let participant = null, conversationId = null;
      const anchorId = guest.booking?.quoMessageId;
      if (/^AC[\w-]+$/.test(anchorId || '')) {
        const { data: anchor } = await read(`/messages/${encodeURIComponent(anchorId)}`);
        if (anchor?.id === anchorId && anchor.phoneNumberId === phoneNumberId && anchor.direction === 'outgoing' && phone(anchor.from) === AMG_NUMBER && Array.isArray(anchor.to) && anchor.to.length === 1 && matches(phone(anchor.to[0]))) {
          participant = phone(anchor.to[0]); conversationId = anchor.conversationId;
        } else throw fail('The saved invitation does not match this guest. No conversation was opened.', 409);
      } else {
        const candidate = await findPhone(guest.phoneHash);
        if (matches(phone(candidate))) participant = phone(candidate);
        if (!participant) {
          let cursor = ''; const seen = new Set();
          for (let page = 0; page < 10 && !participant; page++) {
            const url = new URL('/conversations', 'https://api.quo.com');
            url.search = new URLSearchParams({ phoneNumberId, limit: '50', sort: 'updatedAt:desc', ...(cursor ? { after: cursor } : {}) });
            const result = await read(url.href);
            if (!Array.isArray(result.data) || !Object.hasOwn(result, 'nextCursor')) throw fail('The guest phone link could not be verified.');
            const match = result.data.find(c => c.phoneNumberId === phoneNumberId && !c.deletedAt && c.participants?.length === 1 && matches(phone(c.participants[0])));
            if (match) { participant = phone(match.participants[0]); conversationId = match.id; break; }
            if (result.nextCursor === null) break;
            if (typeof result.nextCursor !== 'string' || seen.has(result.nextCursor)) throw fail('Conversation lookup was incomplete.');
            cursor = result.nextCursor; seen.add(cursor);
          }
        }
      }
      if (!participant) throw fail('No exact guest phone match was found. Names are never used to guess a conversation.', 409);
      const messages = [];
      const cursors = {};
      for (const direction of ['incoming', 'outgoing']) {
        const cursor = params.get(direction) || '';
        if (cursor.length > 2048) throw fail('Invalid conversation page.', 400);
        if (cursor === 'done') { cursors[direction] = 'done'; continue; }
        const url = new URL('/messages', 'https://api.quo.com');
        url.search = new URLSearchParams({ phoneNumberId, direction, from: direction === 'incoming' ? participant : AMG_NUMBER, to: direction === 'incoming' ? AMG_NUMBER : participant, limit: '50', ...(cursor ? { after: cursor } : {}) });
        const payload = await read(url.href);
        if (!Array.isArray(payload.data) || !Object.hasOwn(payload, 'nextCursor') || (payload.nextCursor !== null && (typeof payload.nextCursor !== 'string' || payload.nextCursor === cursor))) throw fail('Quo returned an incomplete conversation page.');
        cursors[direction] = payload.nextCursor ?? 'done';
        for (const m of payload.data) {
          if (m?.phoneNumberId !== phoneNumberId || m.direction !== direction || !/^AC[\w-]+$/.test(m.id || '') || !Number.isFinite(Date.parse(m.createdAt)) || !Array.isArray(m.to) || m.to.length !== 1) continue;
          if (phone(m.from) !== (direction === 'incoming' ? participant : AMG_NUMBER) || phone(m.to[0]) !== (direction === 'incoming' ? AMG_NUMBER : participant)) continue;
          if (/^CN[\w-]+$/.test(m.conversationId || '')) conversationId = m.conversationId;
          messages.push({ id: m.id, direction, text: String(m.text || ''), createdAt: m.createdAt, status: m.status, attachments: Array.isArray(m.media) ? m.media.length : 0 });
        }
      }
      messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      const contact = await findContact(participant);
      let stopped = guest.smsOptedOut === true || messages.some(m => m.direction === 'incoming' && isOptOutKeyword(m.text));
      const requestKey = params.get('requestKey');
      if (requestKey && !/^[a-f0-9-]{36}$/i.test(requestKey)) throw fail('Invalid send reference.', 400);
      const pendingSend = requestKey && contact ? await sendStatus(requestKey, actor.id, contact.id, participant) : null;
      const current = await store.get(id, { type: 'json' });
      if (!current || current.phoneHash !== guest.phoneHash || isExpired(current, now())) throw fail('Guest details changed. Reopen the guest.', 409);
      stopped ||= current.smsOptedOut === true;
      await authenticate(req);
      return json({ guest: { id, name: current.name || 'Guest name pending', team: current.team, eventDate: eventDay(current), phone: participant, email: current.guestEmailPhoneHash === current.phoneHash ? captainsGuestEmail(current.guestEmail) : null }, sender: AMG_NUMBER,
        messages, cursors, hasMore: Object.values(cursors).some(c => c !== 'done'),
        contact: contact ? { id: contact.id, consent: contact.consent_status } : null,
        canSend: !stopped && contact?.consent_status === 'opted_in', stopped,
        pendingSend, checkedAt: new Date(now()).toISOString(),
        quoUrl: /^CN[\w-]+$/.test(conversationId || '') ? `https://my.quo.com/inbox/${phoneNumberId}/c/${conversationId}` : null });
    } catch (error) { return json({ error: Number.isInteger(error.status) ? error.message : 'The guest conversation could not be verified. Try again.' }, error.status || 503); }
  };
}
