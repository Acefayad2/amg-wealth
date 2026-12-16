import { createClient } from '@supabase/supabase-js';
import { appointmentConversion, phoneZoneScore, rankPhoneZone } from './phone-zone-ranking.mjs';

const byId = (id) => document.getElementById(id);
const status = byId('status');
const board = byId('board');
const login = byId('login');
const signOut = byId('sign-out');
const fullscreen = byId('fullscreen');
const sessionId = new URLSearchParams(location.search).get('session');
let client;
let loading = false;
let currentBoard;

function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = String(value);
  if (className) node.className = className;
  return node;
}

function showLogin(message = '') {
  login.hidden = false;
  board.hidden = true;
  signOut.hidden = true;
  fullscreen.hidden = true;
  status.textContent = message;
}

function showBoard(data) {
  currentBoard = data;
  login.hidden = true;
  board.hidden = false;
  signOut.hidden = false;
  fullscreen.hidden = !document.fullscreenEnabled;
  status.textContent = '';

  byId('board-title').textContent = sessionId ? `${data.name || 'Team'} Phone Zone` : 'AMG Phone Zone';
  const date = new Date(`${data.zone_date}T12:00:00Z`);
  byId('session-date').textContent = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
  byId('session-state').textContent = data.active ? 'Live' : 'Session ended';
  byId('updated').textContent = `Updated ${new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(new Date())}`;

  const goals = byId('goals');
  goals.replaceChildren();
  for (const [key, label] of [['calls', 'Calls'], ['appointments', 'Appointments'], ['guests', 'Office guests']]) {
    const tile = text('div', '', 'goal');
    tile.append(text('span', label));
    const total = text('strong', data.totals[key]);
    total.append(text('small', ` / ${data.goals[key]}`));
    tile.append(total);
    const bar = document.createElement('progress');
    bar.className = 'bar';
    bar.max = data.goals[key];
    bar.value = Math.min(data.goals[key], data.totals[key]);
    tile.append(bar);
    goals.append(tile);
  }

  renderRanking(data.leaderboard);
}

function renderRanking(entries) {
  const ranking = byId('ranking-rows');
  ranking.replaceChildren();
  if (!entries.length) {
    ranking.append(text('p', 'No calls counted yet.', 'empty'));
    return;
  }
  for (const [index, entry] of rankPhoneZone(entries, byId('rank-by').value).entries()) {
    const row = text('div', '', 'ranking-row');
    row.append(text('span', index + 1));
    const identity = text('span', entry.name, 'agent');
    identity.append(text('small', `${phoneZoneScore(entry)} points`));
    identity.append(text('small', `FT ${entry.field_training} · Office ${entry.office_invites} · RI ${entry.recruiting_interviews}`));
    identity.append(text('small', `No answer ${entry.not_answered} · Follow up ${entry.follow_ups}`));
    row.append(identity);
    for (const value of [entry.calls, entry.appointments, `${Math.round(appointmentConversion(entry) * 100)}%`, entry.guests])
      row.append(text('span', value));
    ranking.append(row);
  }
}

async function refresh() {
  if (!client || loading || login.hidden === false) return;
  loading = true;
  try {
    const response = sessionId
      ? await client.rpc('amg_app_phone_zone_team_status', { p_session_id: sessionId })
      : await client.rpc('amg_app_phone_zone_status', { p_zone_date: null });
    if (response.error) {
      if (response.error.code === 'PGRST301' || response.error.message.includes('Sign in')) showLogin('Your session expired. Sign in again.');
      else status.textContent = 'The leaderboard could not load. Please refresh this page.';
    } else showBoard(response.data);
  } catch {
    status.textContent = 'The leaderboard could not load. Check your connection and retry.';
  } finally { loading = false; }
}

async function start() {
  try {
    const response = await fetch('/api/admin/config', { headers: { accept: 'application/json' } });
    const config = await response.json();
    if (!response.ok || !config.url || !config.key) throw new Error('AMG sign-in is unavailable right now.');
    client = createClient(config.url, config.key, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user || !user.email_confirmed_at) showLogin();
    else { login.hidden = true; await refresh(); }
  } catch { showLogin('AMG sign-in is unavailable. Please try again later.'); }
}

byId('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!client) return;
  const button = byId('login-button');
  button.disabled = true;
  status.textContent = 'Signing in…';
  const { error } = await client.auth.signInWithPassword({
    email: byId('email').value.trim(), password: byId('password').value,
  });
  byId('password').value = '';
  button.disabled = false;
  if (error) { status.textContent = 'Sign-in failed. Check your AMG email and password.'; return; }
  login.hidden = true;
  await refresh();
});

signOut.addEventListener('click', async () => {
  if (client) await client.auth.signOut({ scope: 'local' });
  showLogin();
});
fullscreen.addEventListener('click', () => document.documentElement.requestFullscreen?.());
byId('rank-by').addEventListener('change', () => { if (currentBoard) renderRanking(currentBoard.leaderboard); });
setInterval(() => { if (!board.hidden) void refresh(); }, 30_000);
void start();
