// Old shared links keep their event/team context and use the one live board.
export function canonicalCaptainsRedirect(req) {
  const input = new URL(req.url).searchParams;
  const query = new URLSearchParams();
  const day = input.get('date') || input.get('bom');
  const month = input.get('month');
  if (/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day || '')) {
    query.set('month', day.slice(0, 7)); query.set('bom', day);
  } else if (/^20\d\d-(0[1-9]|1[0-2])$/.test(month || '')) query.set('month', month);
  const team = input.get('baseshop') || input.get('team');
  if (/^[A-Z0-9_-]{2,20}$/.test(team || '')) query.set('team', team);
  if (input.get('rank') === 'attended') query.set('rank', 'attended');
  return new Response(null, { status: 302, headers: { location: `/bom-guests${query.size ? `?${query}` : ''}${query.has('bom') ? '#event-guests' : ''}`, 'cache-control': 'private, no-store' } });
}
