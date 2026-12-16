import { eventDate as savedEventDate, eventDay, guestReplyChoice, isExpired, phone, phoneHash } from './captains-count.mjs';
import { isOptOutKeyword } from '../../../integrations/message-content.mjs';

export const AMG_NUMBER = '+13017602910';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = 86400000;
const MESSAGE_ID = /^AC[A-Za-z0-9_-]{5,100}$/;
export const validDay = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

// Only the known booking invitation is an event anchor. Never infer an event
// from submission time, a phone contact, a generic text, or an old yearless SMS.
export function invitationDetails(text) {
  if (typeof text !== 'string' || text.length > 2000) return null;
  const normalized = text.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  const match = /^Hello! You[’']ve been invited to the Integrity Office for an In-Person meeting and Financial Workshop\. (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\w+) (\d{1,2}), (20\d{2}) at (\d{1,2}:\d{2} (?:AM|PM)) (EST|EDT)\. The event is at (.+?)\. If you are able to join us,/u.exec(normalized);
  if (!match) return null;
  const month = MONTHS.indexOf(match[1]);
  const date = `${match[3]}-${String(month + 1).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
  if (month < 0 || !validDay(date) || match[6].length > 300) return null;
  return { date, time: `${match[4]} ${match[5]}`, venue: match[6], body: text };
}

export async function readAMGHistory({ apiKey, phoneNumberId, fromNumber, eventDate, eligibleHashes, sessionSecret, participant: exactParticipant, budgetMs = 18000, request = fetch, now = Date.now }) {
  if (!apiKey || !/^PN[A-Za-z0-9_-]+$/.test(phoneNumberId || '') || fromNumber !== AMG_NUMBER || !sessionSecret || !(eligibleHashes instanceof Set)) {
    throw new Error('The AMG Quo connection is not configured. No tracker records were changed.');
  }
  const end = now(), start = Date.parse(`${eventDate}T00:00:00Z`) - 30 * DAY_MS, deadline = end + Math.min(budgetMs, 18000);
  async function pages(path, filters) {
    let cursor = '';
    const cursors = new Set(), items = [];
    for (let page = 0; page < 20; page++) {
      const remaining = deadline - now();
      if (remaining <= 0) throw new Error('Quo reply verification timed out. Refresh to try again; no texts were sent.');
      const url = new URL(path, 'https://api.quo.com');
      for (const [key, value] of Object.entries({ phoneNumberId, limit: '50', ...filters })) url.searchParams.set(key, value);
      if (cursor) url.searchParams.set('after', cursor);
      const response = await request(url, { method: 'GET', headers: { authorization: apiKey, 'Quo-Api-Version': '2026-03-30', accept: 'application/json' }, signal: AbortSignal.timeout(remaining) });
      if (!response.ok) throw new Error(`Quo reply verification failed (${response.status}). Existing replies were kept.`);
      const payload = await response.json();
      if (!Array.isArray(payload?.data) || !Object.hasOwn(payload, 'nextCursor')) throw new Error('Quo returned an incomplete reply history. Existing replies were kept.');
      items.push(...payload.data);
      if (payload.nextCursor === null) return items;
      if (typeof payload.nextCursor !== 'string' || !payload.nextCursor || cursors.has(payload.nextCursor)) throw new Error('Quo history pagination could not be verified. Existing replies were kept.');
      cursor = payload.nextCursor;
      cursors.add(cursor);
    }
    throw new Error('Quo history exceeded the verification limit. Existing replies were kept.');
  }
  // Discover only the AMG inbox, then fetch messages only for already-tracked
  // guest phone digests. Shared baseshop broadcasts cannot fill the guest scan.
  const conversations = exactParticipant ? [] : await pages('/conversations', { 'updatedAt[gte]': new Date(start).toISOString(), 'updatedAt[lte]': new Date(end).toISOString(), sort: 'updatedAt:desc' });
  const participants = exactParticipant && phone(exactParticipant) && eligibleHashes.has(phoneHash(sessionSecret, phone(exactParticipant))) ? [phone(exactParticipant)] : [...new Set(conversations.filter(c => c.phoneNumberId === phoneNumberId && !c.deletedAt && Array.isArray(c.participants) && c.participants.length === 1)
    .map(c => phone(c.participants[0])).filter(p => p && p !== AMG_NUMBER && eligibleHashes.has(phoneHash(sessionSecret, p))))];
  const messages = new Map();
  let next = 0;
  async function worker() {
    while (next < participants.length) {
      const participant = participants[next++];
      const range = { 'createdAt[gte]': new Date(start).toISOString(), 'createdAt[lte]': new Date(end).toISOString() };
      const streams = await Promise.all([
        pages('/messages', { ...range, from: AMG_NUMBER, to: participant, direction: 'outgoing' }),
        pages('/messages', { ...range, from: participant, to: AMG_NUMBER, direction: 'incoming' }),
      ]);
      for (const message of streams.flat()) {
        const created = Date.parse(message?.createdAt);
        if (message?.phoneNumberId !== phoneNumberId || !MESSAGE_ID.test(message.id || '') || !Number.isFinite(created) || created < start || created > end) continue;
        const recipients = Array.isArray(message.to) ? message.to.map(phone) : [];
        if (recipients.length !== 1 || !recipients[0]) continue;
        const outgoing = message.direction === 'outgoing' && phone(message.from) === AMG_NUMBER && recipients[0] === participant;
        const incoming = message.direction === 'incoming' && recipients[0] === AMG_NUMBER && phone(message.from) === participant;
        if (outgoing || incoming) messages.set(message.id, { ...message, participant, instant: created });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, participants.length) }, () => worker()));
  return [...messages.values()].sort((a, b) => a.instant - b.instant || a.id.localeCompare(b.id));
}
const hasExplicitDate = record => Boolean(savedEventDate(record?.booking?.date) || savedEventDate(record?.eventDate));
const eligibleForDate = (record, date) => eventDay(record) === date || !hasExplicitDate(record);

export function verifiedGuestUpdate(current, messages, selectedDate) {
  const invitations = messages.filter(m => m.direction === 'outgoing')
    .map(m => ({ ...m, details: invitationDetails(m.text) })).filter(m => m.details);
  const selected = invitations.filter(m => m.details.date === selectedDate);
  const latest = selected.at(-1);
  if (!latest || (!hasExplicitDate(current) && invitations.at(-1)?.details.date !== selectedDate)) return null;
  const accepted = invitations.filter(m => ['sent', 'delivered'].includes(m.status));
  let response = current.response || null;
  for (const message of messages) {
    if (message.direction !== 'incoming' || message.status !== 'received' || !['1', '2', '3'].includes(guestReplyChoice(message.text))) continue;
    const anchor = accepted.filter(m => m.instant <= message.instant).at(-1);
    if (!anchor || anchor.details.date !== selectedDate || message.instant - anchor.instant > 30 * DAY_MS) continue;
    if (response && Date.parse(response.receivedAt) >= message.instant) continue;
    response = { choice: guestReplyChoice(message.text), ...(guestReplyChoice(message.text) === '2' && /no longer can attend,?\s*please respond [“\"']?2/i.test(anchor.details.body) ? { meaning: 'declined' } : {}), receivedAt: message.createdAt, eventId: message.id, source: 'quo_sync' };
  }
  const consentEvent = messages.filter(m => m.direction === 'incoming' && m.status === 'received'
    && (isOptOutKeyword(m.text) || /^START$/i.test(String(m.text).trim()))).at(-1);
  const next = { ...current, booking: {
    ...current.booking, date: selectedDate, time: latest.details.time, venue: latest.details.venue,
    body: latest.details.body, quoMessageId: latest.id, sentAt: latest.createdAt,
    status: latest.status, source: 'quo_sync',
  }, response };
  if (consentEvent) next.smsOptedOut = isOptOutKeyword(consentEvent.text);
  return JSON.stringify(next) === JSON.stringify(current) ? null : next;
}

export function createCaptainsSync({ apiKey, phoneNumberId, fromNumber, sessionSecret, request = fetch, now = Date.now }) {
  return async ({ store, eventDate }) => {
    if (!validDay(eventDate)) throw Object.assign(new Error('Choose a valid event date before syncing replies.'), { status: 400 });
    if (!sessionSecret) throw new Error('The private tracker connection is not configured.');
    const { blobs } = await store.list({ prefix: 'guests/' });
    const eligible = [];
    for (let start = 0; start < blobs.length; start += 50) {
      const batch = blobs.slice(start, start + 50);
      const records = await Promise.all(batch.map(blob => store.get(blob.key, { type: 'json' })));
      for (let index = 0; index < batch.length; index++) {
        const record = records[index], blob = batch[index];
        if (/^guests\/[a-f0-9]{64}$/.test(blob.key) && /^[a-f0-9]{64}$/.test(record?.phoneHash || '')
          && eligibleForDate(record, eventDate) && !isExpired(record, now())) eligible.push({ key: blob.key, hash: record.phoneHash });
      }
    }
    if (!eligible.length) return { eventDate, matched: 0, updated: 0, conflicts: 0, checkedAt: new Date(now()).toISOString() };
    const eligibleHashes = new Set(eligible.map(item => item.hash));
    const history = await readAMGHistory({ apiKey, phoneNumberId, fromNumber, eventDate, eligibleHashes, sessionSecret, request, now });
    const groups = new Map();
    for (const message of history) {
      const hash = phoneHash(sessionSecret, message.participant);
      if (!eligibleHashes.has(hash)) continue;
      if (!groups.has(hash)) groups.set(hash, []);
      groups.get(hash).push(message);
    }
    let updated = 0, matched = 0, conflicts = 0;
    for (const item of eligible) {
      if (!groups.has(item.hash)) continue;
      const snapshot = await store.getWithMetadata(item.key, { type: 'json' });
      const current = snapshot?.data;
      if (!current || !snapshot.etag || current.phoneHash !== item.hash || !eligibleForDate(current, eventDate) || isExpired(current, now())) { conflicts++; continue; }
      const next = verifiedGuestUpdate(current, groups.get(item.hash), eventDate);
      if (!groups.get(item.hash).some(m => invitationDetails(m.text)?.date === eventDate && m.direction === 'outgoing') || (!hasExplicitDate(current) && !next)) continue;
      matched++;
      if (!next) continue;
      const result = await store.setJSON(item.key, next, { onlyIfMatch: snapshot.etag });
      if (result.modified) updated++; else conflicts++;
    }
    return { eventDate, matched, updated, conflicts, checkedAt: new Date(now()).toISOString() };
  };
}


// Called only after the receiver verifies Quo's signature and exact AMG inbox.
// A first reply can hydrate an existing registration's receipt; no prior browser
// visit or cached booking callback is required. No contacts or texts are created.
export function createIncomingReplySync({apiKey, phoneNumberId, fromNumber, sessionSecret, request = fetch, now = Date.now}) {
 return async ({store, sender, resource, eventId}) => {
  const participant=phone(sender);
  if (!participant || !sessionSecret) throw new Error('Invalid incoming guest');
  const hash=phoneHash(sessionSecret,participant), {blobs}=await store.list({prefix:'guests/'}), candidates=[];
  for(let start=0;start<blobs.length;start+=50){
   const batch=blobs.slice(start,start+50), records=await Promise.all(batch.map(b=>store.get(b.key,{type:'json'})));
   for(let i=0;i<batch.length;i++)if(/^guests\/[a-f0-9]{64}$/.test(batch[i].key) && records[i]?.phoneHash===hash && !isExpired(records[i],now()))candidates.push(batch[i].key);
  }
  if(!candidates.length)return{status:'no_booking_match'};
  // The current date is only a history-window bound, never an event-date guess.
  const history=await readAMGHistory({apiKey,phoneNumberId,fromNumber,sessionSecret,eligibleHashes:new Set([hash]),participant,budgetMs:6500,eventDate:new Date(now()).toISOString().slice(0,10),request,now});
  const instant=Date.parse(resource.createdAt);
  const anchor=history.filter(m=>m.direction==='outgoing' && ['sent','delivered'].includes(m.status) && m.instant<=instant && invitationDetails(m.text)).at(-1);
  if(!anchor || instant-anchor.instant>30*DAY_MS)return{status:'no_booking_match'};
  const date=invitationDetails(anchor.text).date;
  const incoming={id:resource.id || eventId,text:resource.text ?? resource.body,status:'received',createdAt:resource.createdAt,direction:'incoming',participant,instant};
  if(!history.some(m=>m.id===incoming.id))history.push(incoming);
  history.sort((a,b)=>a.instant-b.instant || a.id.localeCompare(b.id));
  let matched=0;
  for(const key of candidates){
   const snapshot=await store.getWithMetadata(key,{type:'json'}), current=snapshot?.data;
   if(!current || !snapshot.etag || current.phoneHash!==hash || isExpired(current,now()) || !eligibleForDate(current,date))continue;
   matched++;
   const next=verifiedGuestUpdate(current,history,date);
   if(!next)continue;
   const result=await store.setJSON(key,next,{onlyIfMatch:snapshot.etag});
   if(!result.modified)throw new Error('Guest changed; retry delivery');
  }
  return{status:matched?'recorded':'no_booking_match'};
 };
}
