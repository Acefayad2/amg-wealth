import { creditKey, validCredit, sameInviter } from './inviter-credit.mjs';
import { eventDay, isExpired, team } from './captains-count.mjs';

export const BOARD_PATH = '/bom-guests';
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
const DAY = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const legacyFixtures = new Set(['Fictional Captains QA Date19B', 'Fictional Captains QA Date15B']);

export function guestExclusionReason(record) {
  if (record.isTest === true) return 'Test record';
  if (legacyFixtures.has(record.name)) return 'Legacy test record';
  if (record.name === 'Jacob Fayad' && record.source === 'manual_form' && record.team === 'ACE' && eventDay(record) === '2026-12-19') return 'Owner acceptance test';
  return null;
}

export async function readBoardGuests(store, now = Date.now()) {
  const { blobs } = await store.list({ prefix: 'guests/' });
  const guests = [];
  for (let start = 0; start < blobs.length; start += 30) {
    await Promise.all(blobs.slice(start, start + 30).map(async ({ key }) => {
      const record = await store.get(key, { type: 'json' });
      if (!record || isExpired(record, now) || guestExclusionReason(record)) return;
      const attendance = await store.get(`attendance/${key.slice(7)}`, { type: 'json' });
      const attributionKey = creditKey(key, eventDay(record));
      const inviter = attributionKey ? validCredit(await store.get(attributionKey, { type: 'json' }), eventDay(record)) : null;
      guests.push({
        // Keys and phone digests are used only for server-side de-duplication.
        identity: record.phoneHash || key,
        inviter,
        name: String(record.name || 'Guest name pending'),
        team: team(record.team), day: eventDay(record),
        response: record.response?.choice || null,
        responseMeaning: record.response?.meaning || null,
        responseAt: record.response?.receivedAt || '',
        optedOut: record.smsOptedOut === true,
        attendance: ['attended', 'no_show'].includes(attendance?.status) ? attendance.status : 'pending',
        attendanceAt: attendance?.updatedAt || '',
      });
    }));
  }
  return guests;
}

export function replyStatus(guest) {
  if (guest.optedOut) return { tone: 'pending', label: 'Texting opted out' };
  if (guest.response === '1') return { tone: 'confirmed', label: 'Confirmed by text' };
  if (guest.response === '3' || guest.responseMeaning === 'declined') return { tone: 'declined', label: 'Not attending' };
  return { tone: 'pending', label: guest.response === '2' ? 'Needs follow-up' : 'No text reply yet' };
}

export function uniqueVisits(guests) {
  const visits = new Map();
  for (const guest of guests) {
    const key = JSON.stringify([guest.day, guest.identity]);
    const prior = visits.get(key);
    if (!prior) { visits.set(key, { ...guest }); continue; }
    const latestReply = guest.responseAt > prior.responseAt ? guest : prior;
    const latestAttendance = guest.attendanceAt > prior.attendanceAt ? guest : prior;
    visits.set(key, { ...prior,
      team: guest.team === prior.team ? prior.team : 'UNASSIGNED',
      inviter: prior.inviterConflict || (prior.inviter && guest.inviter && !sameInviter(prior.inviter, guest.inviter)) ? null : prior.inviter || guest.inviter || null,
      inviterConflict: prior.inviterConflict || Boolean(prior.inviter && guest.inviter && !sameInviter(prior.inviter, guest.inviter)),
      response: latestReply.response, responseMeaning: latestReply.responseMeaning,
      responseAt: latestReply.responseAt, optedOut: latestReply.optedOut,
      attendance: latestAttendance.attendance, attendanceAt: latestAttendance.attendanceAt,
    });
  }
  return [...visits.values()];
}

function totals(guests) {
  return { invited: guests.length,
    attended: guests.filter(g => g.attendance === 'attended').length,
    pendingAttendance: guests.filter(g => g.attendance === 'pending').length,
    confirmed: guests.filter(g => replyStatus(g).tone === 'confirmed').length };
}

function ranking(guests, metric) {
  const groups = new Map();
  for (const guest of guests) {
    if (guest.team === 'UNASSIGNED') continue;
    const group = groups.get(guest.team) || [];
    group.push(guest); groups.set(guest.team, group);
  }
  const rows = [...groups].map(([name, group]) => ({ name, ...totals(group) }))
    .sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name));
  let last = -1, rank = 0;
  return rows.map((row, index) => {
    if (row[metric] !== last) { rank = index + 1; last = row[metric]; }
    return { ...row, rank, leader: row[metric] > 0 && (index === 0 || row[metric] === rows[0]?.[metric]) };
  });
}


function individualRanking(guests) {
  const credited = guests.filter(g => g.inviter && !g.inviterConflict);
  const parent = credited.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  // Same recorded code plus an exact name or phone match joins spelling/phone
  // variants. A shared code alone never merges two people.
  for (let i = 0; i < credited.length; i++) for (let j = 0; j < i; j++) {
    if (sameInviter(credited[i].inviter, credited[j].inviter)) parent[find(i)] = find(j);
  }
  const groups = new Map();
  credited.forEach((guest, i) => {
    const root = find(i), row = groups.get(root) || { name: guest.inviter.name, invited: 0, attended: 0 };
    if (guest.inviter.name.length > row.name.length) row.name = guest.inviter.name;
    row.invited++;
    if (guest.attendance === 'attended') row.attended++;
    groups.set(root, row);
  });
  const rows = [...groups.values()].sort((a, b) => b.invited - a.invited || a.name.localeCompare(b.name));
  let rank = 0, previous = -1;
  return rows.map((row, index) => {
    if (row.invited !== previous) { rank = index + 1; previous = row.invited; }
    return { ...row, rank, captain: rank === 1 };
  }).slice(0, 5);
}

function individualSummary(guests) {
  return { rows: individualRanking(guests), credited: guests.filter(g => g.inviter && !g.inviterConflict).length, total: guests.length };
}

export function boardModel(guests, params = new URLSearchParams(), now = Date.now()) {
  const visits = uniqueVisits(guests.filter(g => DAY.test(g.day)));
  const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).format(new Date(now));
  const months = [...new Set(visits.map(g => g.day.slice(0, 7)))].sort().reverse();
  if (!months.includes(currentMonth)) months.push(currentMonth);
  months.sort().reverse();
  const requestedMonth = params.get('month');
  const month = MONTH.test(requestedMonth || '') ? requestedMonth : currentMonth;
  if (!months.includes(month)) months.push(month);
  const monthly = visits.filter(g => g.day.startsWith(`${month}-`));
  const metric = params.get('rank') === 'attended' ? 'attended' : 'invited';
  const dates = [...new Set(monthly.map(g => g.day))].sort();
  const requestedDay = params.get('bom');
  const day = requestedDay && dates.includes(requestedDay) ? requestedDay : null;
  const selected = day ? monthly.filter(g => g.day === day) : [];
  const teams = [...new Set(selected.map(g => g.team))].sort();
  const baseshop = teams.includes(params.get('team')) ? params.get('team') : '';
  const visible = selected.filter(g => !baseshop || g.team === baseshop);
  const monthlyInviters = ranking(monthly, 'invited');
  const monthlyAttendance = ranking(monthly, 'attended');
  return { month, months, day, metric, baseshop,
    individualInviters: individualSummary(monthly),
    eventIndividualInviters: individualSummary(selected),
    monthTotals: totals(monthly), monthRanking: ranking(monthly, metric),
    monthHighlights: {
      inviters: monthlyInviters.filter(row => row.invited > 0 && row.rank <= 3),
      attendanceLeaders: monthlyAttendance.filter(row => row.leader),
    },
    events: dates.map(date => {
      const group = monthly.filter(g => g.day === date);
      const leaders = ranking(group, 'invited').filter(row => row.leader);
      const topInviters = individualRanking(group).filter(row => row.captain).map(({name, invited}) => ({name, invited}));
      return { date, ...totals(group), leaders: leaders.map(row => row.name), topInviters };
    }),
    eventTotals: totals(selected), eventRanking: ranking(selected, metric),
    teams,
    guests: visible.sort((a, b) => a.name.localeCompare(b.name)).map(g => ({
      name: g.name, team: g.team, inviterName: g.inviterConflict ? null : g.inviter?.name ?? null, attendance: g.attendance, reply: replyStatus(g),
    })),
    undated: guests.filter(g => g.day === 'unknown').length,
  };
}
