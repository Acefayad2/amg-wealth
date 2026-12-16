import assert from 'node:assert/strict';
import test from 'node:test';
import { appointmentConversion, phoneZoneScore, rankPhoneZone } from '../src/phone-zone-ranking.mjs';

const agent = (name, values) => ({
  name, calls: 0, appointments: 0, guests: 0, field_training: 0,
  office_invites: 0, recruiting_interviews: 0, ...values,
});

test('board ranks bookings above unanswered call volume and can sort by guest count', () => {
  const calls = agent('Calls', { calls: 25 });
  const outcomes = agent('Outcomes', { calls: 10, appointments: 2, guests: 1, office_invites: 2 });
  assert.ok(phoneZoneScore(outcomes) > phoneZoneScore(calls));
  assert.deepEqual(rankPhoneZone([calls, outcomes], 'score').map(row => row.name), ['Outcomes', 'Calls']);
  assert.deepEqual(rankPhoneZone([calls, outcomes], 'guests').map(row => row.name), ['Outcomes', 'Calls']);
  assert.equal(appointmentConversion(calls), 0);
});
