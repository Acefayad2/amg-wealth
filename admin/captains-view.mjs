const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const captainsDate = value => value === 'unknown' ? 'Date pending' : new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
export function captainsReply(guest) {
  if (guest.smsOptedOut) return { tone: 'follow-up', label: 'Texting opted out' };
  return guest.response === '1' ? { tone: 'confirmed', label: 'Confirmed by text' }
    : (guest.response === '3' || guest.responseMeaning === 'declined') ? { tone: 'declined', label: 'Not attending' }
      : { tone: 'follow-up', label: guest.response === '2' ? 'Needs follow-up · reschedule' : 'Needs follow-up · no reply' };
}
export function captainsRow(guest, busyId = null) {
  const reply = captainsReply(guest);
  const delivery = { queued: 'Queued in Quo', sent: 'Sent · delivery not confirmed', delivered: 'Delivered', undelivered: 'Undelivered', failed: 'Failed' }[guest.invitation?.status] || 'Receipt pending';
  const recordNotice = guest.isTest ? `<p class="muted">${escape(guest.testReason || "Test record")} · excluded from agent guest totals</p>` : "";
  const invitation = guest.invitation ? `<details class="captains-invitation"><summary>Invitation · ${escape(delivery)}</summary><p class="captains-venue">${escape(guest.invitation.venue)}</p><p class="captains-message">${escape(guest.invitation.body)}</p></details>` : '';
  return `<article class="captains-row" data-reply="${reply.tone}"><div><time>${escape(captainsDate(guest.eventDate))}</time><h2>${escape(guest.name)}</h2><p>${escape(guest.team)} baseshop · ${guest.source === 'manual_form' ? (guest.invitation ? `Added here · Text reply: ${reply.label}` : 'Added here · No text sent by this form') : `Captains form · Text reply: ${reply.label}`}</p><p>Invited by: ${escape(guest.inviterName || "Not recorded")}</p>${recordNotice}${invitation}<button class="secondary captains-guest-info" type="button" data-guest-info="${escape(guest.id)}">Guest info &amp; messages →</button></div><label>Attendance<select data-captains-id="${escape(guest.id)}" ${busyId === guest.id ? 'disabled' : ''}><option value="pending" ${guest.attendance === 'pending' ? 'selected' : ''}>Pending</option><option value="attended" ${guest.attendance === 'attended' ? 'selected' : ''}>Attended</option><option value="no_show" ${guest.attendance === 'no_show' ? 'selected' : ''}>Did not attend</option></select></label></article>`;
}
