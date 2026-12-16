import { createHmac } from 'node:crypto';
import { phone } from './captains-count.mjs';

export const creditKey = (guestKey, day) => /^guests\/[a-f0-9]{64}$/.test(guestKey) && /^20\d{2}-\d{2}-\d{2}$/.test(day) ? `inviter-credit/${guestKey.slice(7)}/${day}` : null;
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
export function inviterFromSubmission(data, secret) {
  const fields = data.customData || {};
  const first = clean(fields.amg_captains_agent_first ?? data.amg_captains_agent_first);
  const last = clean(fields.amg_captains_agent_last ?? data.amg_captains_agent_last);
  const number = phone(fields.amg_captains_agent_phone ?? data.amg_captains_agent_phone);
  const code = clean(fields.amg_captains_agent_code ?? data.amg_captains_agent_code);
  if (!first || !last || !secret || !/^[a-z0-9-]{4,20}$/i.test(code) || /\{\{|\}\}/.test(first + last)) return null;
  const name = `${first} ${last}`;
  return { id: createHmac('sha256', secret).update(`captains-inviter:v1:${code.toUpperCase()}:${name.toLowerCase()}`).digest('hex'), phoneId: number ? createHmac('sha256', secret).update(`captains-inviter-phone:v1:${number}`).digest('hex') : null, code: code.toUpperCase(), name, source: 'signed_captains_submission' };
}
export function sameInviter(a, b) {
  return a.id === b.id || Boolean(a.code && a.code === b.code && a.phoneId && a.phoneId === b.phoneId);
}
export function validCredit(value, day) {
  if (value?.eventDate !== day || !Array.isArray(value.candidates) || !value.candidates.length) return null;
  const candidates = value.candidates;
  if (candidates.some(c => !/^[a-f0-9]{64}$/.test(c?.id || '') || (c?.phoneId != null && !/^[a-f0-9]{64}$/.test(c.phoneId)) || !/^[a-z0-9-]{4,20}$/i.test(c?.code || '') || !clean(c?.name) || !['signed_captains_submission', 'highlevel_original_submission'].includes(c.source))) return null;
  if (candidates.some(c => !sameInviter(candidates[0], c))) return null;
  return { ...candidates[0], name: clean(candidates[0].name) };
}
// An explicit second inviter makes credit ambiguous; never overwrite a winner.
// Only the sidecar is written. Original guests, replies and bookings are untouched.
export async function saveInviterCredit(store, guestKey, day, candidate) {
  const key = creditKey(guestKey, day);
  if (!key || !candidate) return;
  const initial = { eventDate: day, candidates: [candidate] };
  if ((await store.setJSON(key, initial, { onlyIfNew: true })).modified) return;
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await store.getWithMetadata(key, { type: 'json' });
    if (!snapshot?.data || !snapshot.etag) throw Error('Inviter credit unavailable');
    const existing = snapshot.data;
    if (existing.eventDate !== day || !Array.isArray(existing.candidates)) throw Error('Invalid inviter credit');
    if (existing.candidates.some(c => c.id === candidate.id)) return;
    const candidates = [...existing.candidates, candidate].slice(0, 10);
    if ((await store.setJSON(key, { ...existing, candidates }, { onlyIfMatch: snapshot.etag })).modified) return;
  }
  throw Error('Inviter credit changed concurrently');
}
