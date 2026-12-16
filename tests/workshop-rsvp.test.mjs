import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkshopRsvpHandler } from '../netlify/functions/_shared/workshop-rsvp.mjs';

function fixture({ rejectSheet = false } = {}) {
  const writes = [];
  const calls = [];
  const handler = createWorkshopRsvpHandler({
    sessionSecret: 'test-session', highLevelToken: 'test-token', phpFieldId: 'php-field',
    now: () => Date.parse('2026-12-16T15:00:00Z'), log() {},
    getStore: () => ({
      setJSON: async (_key, record) => writes.push(record),
      get: async () => writes.at(-1),
    }),
    send: async (url, options) => {
      calls.push({ url, body: options.body });
      if (url.includes('leadconnector')) return Response.json({ contact: { id: 'test-id' } });
      return Response.json({ ok: !rejectSheet, result: rejectSheet ? 'error' : 'success' });
    },
  });
  const submit = (team, inviter, origin = team === 'ACE' ? 'https://www.acefinancial.services' : 'https://cwgfinacial.netlify.app') =>
    handler(new Request('https://anointedmoneygroup.com/api/workshop-rsvp/' + team, {
      method: 'POST', headers: { origin },
      body: JSON.stringify({ name: 'Sample Guest', phone: '301-555-0123', inviter }),
    }), team);
  return { calls, writes, submit };
}

test('ACE saves to Sheets before sending the corrected Sarah code to Captains and HighLevel', async () => {
  const { calls, writes, submit } = fixture();
  assert.equal((await submit('ACE', 'Sarah')).status, 200);
  assert.equal(calls[0].body.get('invited_by'), 'Sarah');
  assert.equal(writes[0].phpCode, '1440570');
  assert.equal(writes[0].eventDate, '2026-12-19');
  assert.equal(writes[0].phone, undefined);
  assert.equal(JSON.parse(calls[1].body).customFields[0].fieldValue, '1440570');
});

test('CWG still logs an unmapped inviter in the event sheet and inviter tab', async () => {
  const { calls, writes, submit } = fixture();
  assert.equal((await submit('CWG', 'Tre')).status, 200);
  assert.equal(calls.length, 2);
  assert.equal(JSON.parse(calls[0].body).status, 'Invited by Tre');
  assert.equal(JSON.parse(calls[1].body).agent, 'Tre');
  assert.equal(writes.length, 0);
});

test('failed Sheet writes and disallowed origins create no Captains or HighLevel entries', async () => {
  const { calls, writes, submit } = fixture({ rejectSheet: true });
  assert.equal((await submit('ACE', 'Sarah', 'https://example.com')).status, 403);
  assert.equal((await submit('CWG', 'Daniel')).status, 502);
  assert.equal(calls.length, 1);
  assert.equal(writes.length, 0);
});
