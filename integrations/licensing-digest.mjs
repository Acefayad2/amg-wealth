import { licensingProgress, licensingSteps, stepDone } from '../licensing-progress/steps.js';

export const DIGEST_FROM = 'Anointed Money Group <no-reply@auth.anointedmoneygroup.com>';
export const DIGEST_TO = 'simiaji@amgfinancialagency.com';
export const DIGEST_STORE = 'amg-licensing-digest-v1';
const BIG_EVENT_END = Date.parse('2027-01-18T08:00:00Z');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function easternDay(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, month: `${parts.year}-${parts.month}`, hour: Number(parts.hour) };
}

function bigEventTravelSection(responses) {
  if (responses === undefined) return { text: '', html: '' };
  const heading = 'Big Event travel check-ins';
  const adminUrl = 'https://amg-app.netlify.app/admin';
  const ready = value => value === true ? 'Yes' : 'Not yet';
  const summary = responses === null ? 'Travel check-ins couldn’t be loaded for this report.' :
    responses.length === 0 ? 'No check-ins submitted yet.' :
      `${responses.length} check-ins · Flight: ${responses.filter(row => row.flight_booked).length} booked · Ticket: ${responses.filter(row => row.ticket_purchased).length} purchased · Room: ${responses.filter(row => row.room_booked).length} booked.`;
  const lines = (responses ?? []).map(row => {
    const name = row.full_name || 'AMG member';
    return `${name}${row.team_name ? ` (${row.team_name})` : ''} · Flight: ${ready(row.flight_booked)} · Ticket: ${ready(row.ticket_purchased)} · Room: ${ready(row.room_booked)}`;
  });
  return {
    text: ['\n', heading, 'January 14–17, 2027 · San Diego, CA', summary, ...lines, `View check-ins in AMG Admin: ${adminUrl}`, ''].join('\n'),
    html: `<section style="padding:24px;margin:16px 0;border-radius:18px;background:#fff"><h2 style="font-size:20px;margin:0 0 12px">${heading}</h2><p>January 14–17, 2027 · San Diego, CA</p><p>${escape(summary)}</p>${lines.length ? `<ul style="padding-left:20px">${lines.map(line => `<li style="margin:6px 0">${escape(line)}</li>`).join('')}</ul>` : ''}<p><a href="${adminUrl}" style="color:#17492e;font-weight:bold">Open AMG Admin</a></p></section>`,
  };
}

export function licensingDigest(people, now = Date.now(), travelResponses) {
  const local = easternDay(now);
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' }).format(new Date(now));
  const unique = new Map();
  for (const person of people) {
    const created = new Date(person.created_at).getTime();
    if (!Number.isFinite(created) || created > now || easternDay(created).month !== local.month) continue;
    if (licensingProgress(person).current < 0 || !person.id) continue;
    unique.set(person.id, person);
  }
  const rows = [...unique.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const intro = `${rows.length} ${rows.length === 1 ? 'person' : 'people'} added in ${monthLabel} still in progress. Fully completed people and earlier months are excluded.`;
  const sections = rows.map(person => {
    const progress = licensingProgress(person);
    const completed = licensingSteps.filter(step => stepDone(person, step)).map(step => step.label);
    const track = { life: 'Life', health: 'Health', both: 'Life + Health' }[person.track] || 'Licensing';
    const notes = [
      `${track} · ${progress.label} · ${progress.percent}% complete`,
      `Completed: ${completed.join(', ') || 'No steps marked complete yet'}`,
      person.exam_date ? `Exam: ${person.exam_date}${person.exam_time ? ` at ${person.exam_time} Eastern` : ' (time not recorded)'}` : person.exam_status === 'scheduled' || person.exam_status === 'rescheduled' ? 'Exam marked booked; date not recorded.' : 'Exam date not recorded.',
      person.next_action ? `Next action: ${person.next_action}` : `Next action: ${licensingSteps[progress.current].help}`,
      person.blocker ? `Blocker: ${person.blocker}` : '',
      person.follow_up_date ? `Follow up: ${person.follow_up_date}` : '',
    ].filter(Boolean);
    return { name: String(person.name || 'Name pending'), notes };
  });
  const travel = bigEventTravelSection(travelResponses);
  return { day: local.day, month: local.month, count: rows.length,
    subject: `AMG licensing update · ${local.day} · ${monthLabel}`,
    text: `Hi Simi,\n\n${intro}\n\n${sections.length ? sections.map(row => `${row.name}\n${row.notes.join('\n')}`).join('\n\n') : 'No incomplete licensing records added this month.'}${travel.text}\n\nView and update the licensing pipeline: https://anointedmoneygroup.com/admin/\n\nThe report starts a fresh monthly cohort on the 1st. Historical records are preserved.\nAMG`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f2f5ef;color:#173b2b;font-family:Arial,sans-serif"><main style="max-width:650px;margin:0 auto;padding:28px"><div style="padding:28px;background:#153d2d;color:#fff;border-radius:20px"><p style="margin:0 0 10px;font-size:12px;letter-spacing:1px">ANOINTED MONEY GROUP</p><h1 style="margin:0;font-size:27px">${escape(monthLabel)} licensing update</h1><p style="margin:12px 0 0;color:#dbe8d7">${escape(local.day)} · Prepared for Simi</p></div><p style="line-height:1.6;margin:24px 0">${escape(intro)}</p>${sections.length ? sections.map(row => `<section style="padding:24px;margin:0 0 16px;border-radius:18px;background:#fff"><h2 style="font-size:20px;margin:0 0 12px">${escape(row.name)}</h2>${row.notes.map(note => `<p style="font-size:14px;line-height:1.6;margin:8px 0">${escape(note)}</p>`).join('')}</section>`).join('') : '<p>No incomplete licensing records added this month.</p>'}${travel.html}<p><a href="https://anointedmoneygroup.com/admin/" style="color:#17492e;font-weight:bold">Open licensing pipeline</a></p><p style="font-size:12px;line-height:1.6;color:#5b6d5e">The report starts a fresh monthly cohort on the 1st. Historical records are preserved. This email contains no guest contact lists or phone numbers.</p></main></body></html>`,
  };
}

export function createLicensingDigestJob({ getPeople, getTravelResponses, getStore, apiKey, production = true, manual = false, send = fetch, now = () => Date.now() }) {
  return async () => {
    const local = easternDay(now());
    if (!production) return { status: 'preview_disabled' };
    if (!manual && local.hour !== 9) return { status: 'not_due' };
    if (!apiKey) return { status: 'not_configured' };
    const store = getStore(), key = `${manual ? 'manual' : 'daily'}/${local.day}`;
    let record = await store.get(key, { type: 'json' });
    if (record?.status === 'sent') return { status: 'already_sent', day: local.day, emailId: record.emailId };
    if (record?.status === 'rejected') return { status: 'needs_review', day: local.day };
    if (!record) {
      let report;
      try {
        const timestamp = now();
        const [people, travel] = await Promise.all([
          getPeople(new Date(timestamp).toISOString()),
          !manual && getTravelResponses && timestamp < BIG_EVENT_END
            ? Promise.resolve().then(getTravelResponses).catch(() => null)
            : undefined,
        ]);
        report = licensingDigest(people, timestamp, travel);
      }
      catch { return { status: 'read_failed', day: local.day }; }
      const reservation = await store.setJSON(key, { status: 'pending', report }, { onlyIfNew: true });
      if (!reservation.modified) { record = await store.get(key, { type: 'json' }); }
      else record = { status: 'pending', report };
    }
    if (record?.status === 'sent') return { status: 'already_sent', day: local.day, emailId: record.emailId };
    if (record?.status !== 'pending' || record.report?.day !== local.day) return { status: 'needs_review', day: local.day };
    // Freeze the first payload so a timed-out request can retry the same provider key safely.
    const report = record.report;
    try {
      const response = await send('https://api.resend.com/emails', {
        method: 'POST', headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': `amg-simi-licensing/${manual ? 'manual/' : ''}${local.day}` },
        body: JSON.stringify({ from: DIGEST_FROM, to: [DIGEST_TO], subject: report.subject, text: report.text, html: report.html }),
        signal: AbortSignal.timeout(15000),
      });
      const receipt = await response.json().catch(() => ({}));
      if (!response.ok || typeof receipt.id !== 'string' || !receipt.id.trim()) {
        if (response.status >= 400 && response.status < 500 && ![409, 429].includes(response.status)) {
          await store.setJSON(key, { status: 'rejected', day: local.day, providerStatus: response.status });
          return { status: 'needs_review', day: local.day, providerStatus: response.status };
        }
        return { status: 'retry_pending', day: local.day };
      }
      await store.setJSON(key, { status: 'sent', day: local.day, count: report.count, emailId: receipt.id, acceptedAt: new Date(now()).toISOString() });
      return { status: 'sent', day: local.day, count: report.count, emailId: receipt.id };
    } catch { return { status: 'retry_pending', day: local.day }; }
  };
}
