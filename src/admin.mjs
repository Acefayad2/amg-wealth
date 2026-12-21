import { mountGuestChat } from "../admin/guest-chat.mjs";
import { captainsDate, captainsRow } from "../admin/captains-view.mjs";
import { easternDay, addDays, mondayOf, examTimeLabel } from "../admin/licensing-calendar.mjs";
import { licensingReminderLinks, licensingGroupTextLink } from "../admin/licensing-reminders.mjs";
import { learnerProgressCard } from "../admin/licensing-learning.mjs";
import { licensingSteps, licensingProgress, selectedStepsForStage, taskDone } from "../licensing-progress/steps.js";
import { normalizeUsPhone } from "../netlify/functions/_shared/us-phone.mjs";
import { createClient } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { isAmgAppHost } from "../integrations/matchup-ui/lib/app-embed.ts";
import { STATUS_LABELS, contactsForGroupContext, defaultScheduleValue, eligibleTarget, filterContacts, sortContacts, localDayKey, personalizationHint, recurringCalendarEntries, scheduleInputValue, weekCells, weekRangeLabel } from "../admin/core.mjs";

const $ = (selector) => document.querySelector(selector);
const state = { contacts: [], sidebar_names: {}, groups: [], messages: [], recurring_reminders: [], scheduler_events: [], admin_invitations: [], dispatch_control: { individual_enabled: false, scheduled_enabled: false, version: 1, audit: [] }, storage_verified: false, transport: {}, week: new Date(), search: "", selectedGroupId: null, composerGroupId: null, draftId: null, messageEditSnapshot: null, messageRequestKey: null, messageBusy: false, pendingScheduleSave: null, contactBusy: false, contactEditVersion: null, recurringDraftId: null, recurringEditSnapshot: null, recurringRequestKey: null, recurringBusy: false, recurringStatusBusy: false, dispatchBusy: false, pendingDispatchChange: null, adminInviteBusy: false };
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
let authClient = null;
let startupBusy = false;
let accountUserId = null;

function renderAccountProfile(user, profile = null) {
  const reportStatus = $("#licensing-report-status");
  if (accountUserId !== (user?.id || null) && reportStatus) reportStatus.textContent = "";
  if (accountUserId !== (user?.id || null)) $("#guest-chat-dialog")?.close?.();
  accountUserId = user?.id || null;
  $("#account-profile").hidden = !user;
  const metadata = user?.user_metadata || {};
  const savedName = profile?.display_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
  const name = user ? savedName || metadata.full_name || [metadata.first_name, metadata.last_name].filter(Boolean).join(" ") || metadata.name || user.email || "AMG account" : "";
  $("#account-name").textContent = name;
  $("#account-email").textContent = user?.email || "";
  $("#account-avatar").textContent = initials(name);
}
const inquiryState = { records: [], total: 0, page: 1, pageSize: 25, loading: false, error: "", requestId: 0, controller: null, preview: false };
let licensingDeletePerson = null;
const licensingState = { people: [], learners: [], total: 0, tracked: 0, unlicensed: 0, licensed: 0, eoCompleted: 0, appointed: 0, followUpsDue: 0, category: "all", page: 1, pageSize: 25, query: "", status: "", loading: false, error: "", requestId: 0, controller: null, preview: false };
const learningProgressState = { learners: [], total: 0, page: 1, pageSize: 25, loading: false, error: "", requestId: 0, controller: null };
const captainsState = { guests: [], rawGuests: [], includeRecords: false, checkedAt: null, lastError: null, query: '', month: "", date: "", loading: false, syncing: false, busyId: null, requestId: 0, controller: null };
let learningProgressTimer = null;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const initials = (name) => String(name || "?").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
const contactLabel = (contact) => contact.full_name || contact.phone;
const formatTime = (value) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
const formatDateTime = (value) => value ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Not scheduled";

async function api(body) {
  const { data: sessionData, error: sessionError } = await authClient.auth.getSession();
  if (sessionError) throw sessionError;
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Sign in required.");
  const response = await fetch("/api/admin/crm", {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "content-type": "application/json" } : {}), authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "The CRM request failed.");
  return payload;
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 2800);
}

async function load() {
  const payload = await api();
  Object.assign(state, payload);
  render();
}

function resetInquiries() {
  inquiryState.controller?.abort();
  inquiryState.requestId += 1;
  Object.assign(inquiryState, { records: [], total: 0, page: 1, loading: false, error: "", controller: null });
  renderInquiries();
  $("#communications-view").hidden = false;
  $("#inquiries-view").hidden = true;
  $("#licensing-view").hidden = true;
  $(".sidebar").classList.remove("focused-mode");
  document.querySelectorAll("[data-admin-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.adminView === "communications")));
}

function resetLicensing() {
  licensingState.controller?.abort();
  licensingState.requestId += 1;
  Object.assign(licensingState, { people: [], learners: [], total: 0, tracked: 0, unlicensed: 0, licensed: 0, eoCompleted: 0, appointed: 0, followUpsDue: 0, category: "all", page: 1, loading: false, error: "", controller: null });
  learningProgressState.controller?.abort();
  clearTimeout(learningProgressTimer);
  learningProgressState.requestId += 1;
  Object.assign(learningProgressState, { learners: [], total: 0, page: 1, loading: false, error: "", controller: null });
  $("#licensing-learning-dialog").close();
  $("#licensing-delete-dialog").close();
  licensingDeletePerson = null;
  renderLearningProgress();
  examCalendarState.requestId += 1; examCalendarState.exams = []; examCalendarState.loading = false;
  lockCalendarSettings();
  renderExamCalendar();
  renderLicensing();
}

function inquiryContact(value, kind) {
  const text = String(value || "").trim();
  if (!text) return '<span class="muted">Not provided</span>';
  const phone = text.replace(/[().\s-]/g, "");
  const href = kind === "email" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text)
    ? `mailto:${encodeURIComponent(text)}`
    : kind === "phone" && /^\+?\d{7,15}$/.test(phone) ? `tel:${phone}` : null;
  return href ? `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>` : escapeHtml(text);
}

function renderInquiries() {
  const { records, total, page, pageSize, loading, error } = inquiryState;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  $("#inquiries-list").setAttribute("aria-busy", String(loading));
  $("#inquiries-summary").textContent = loading ? "Loading inquiries…" : error ? "Inquiries could not be refreshed." : `${total.toLocaleString()} submitted ${total === 1 ? "inquiry" : "inquiries"}`;
  $("#inquiries-error").hidden = !error;
  $("#inquiries-error").textContent = error;
  $("#refresh-inquiries").disabled = loading;
  $("#previous-inquiries").disabled = loading || page <= 1;
  $("#next-inquiries").disabled = loading || page >= pages;
  $("#inquiries-pagination").hidden = pages <= 1;
  $("#inquiries-page").textContent = `Page ${page} of ${pages}`;
  $("#inquiries-list").innerHTML = records.length ? records.map((inquiry) => {
    const received = Number.isFinite(Date.parse(inquiry.created_at)) ? formatDateTime(inquiry.created_at) : "Date unavailable";
    return `<article class="inquiry-card">
      <header><div><p class="eyebrow">${escapeHtml(inquiry.interest || "Consultation request")}</p><h2>${escapeHtml(inquiry.full_name)}</h2></div><span class="inquiry-date">Received ${escapeHtml(received)}</span></header>
      <dl class="inquiry-contacts"><div><dt>Email</dt><dd>${inquiryContact(inquiry.email, "email")}</dd></div><div><dt>Phone</dt><dd>${inquiryContact(inquiry.phone, "phone")}</dd></div></dl>
      <div class="inquiry-message"><h3>Goals &amp; message</h3><p>${escapeHtml(inquiry.message || "No additional message provided.")}</p></div>
    </article>`;
  }).join("") : loading ? '<p class="empty">Retrieving website inquiries…</p>' : error ? '<p class="empty">Use Refresh inquiries to try again.</p>' : '<div class="inquiry-empty"><h2>No inquiries yet</h2><p>New consultation requests from the website will appear here. Use Refresh inquiries to check for new submissions.</p></div>';
}

async function loadInquiries(page = 1) {
  if (inquiryState.loading) return;
  if (inquiryState.preview) { renderInquiries(); return; }
  const requestId = ++inquiryState.requestId;
  const controller = new AbortController();
  Object.assign(inquiryState, { loading: true, error: "", controller });
  renderInquiries();
  try {
    const { data, error } = await authClient.auth.getSession();
    if (error) throw error;
    if (requestId !== inquiryState.requestId) return;
    const token = data.session?.access_token;
    if (!token) throw new Error("Sign in again to view submitted inquiries.");
    const response = await fetch(`/.netlify/functions/admin-inquiries?page=${page}`, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` },
      cache: "no-store", signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Unable to load inquiries. Try refreshing again.");
    if (requestId !== inquiryState.requestId) return;
    if (!Array.isArray(payload.inquiries) || !Number.isInteger(payload.total) || payload.total < 0
      || !Number.isInteger(payload.page) || payload.page < 1 || !Number.isInteger(payload.page_size) || payload.page_size < 1) {
      throw new Error("The inquiry response was incomplete. Try refreshing again.");
    }
    Object.assign(inquiryState, { records: payload.inquiries, total: payload.total, page: payload.page, pageSize: payload.page_size });
  } catch (error) {
    if (requestId !== inquiryState.requestId || error.name === "AbortError") return;
    inquiryState.error = error.message || "Unable to load inquiries. Try refreshing again.";
  } finally {
    if (requestId === inquiryState.requestId) {
      inquiryState.loading = false;
      inquiryState.controller = null;
      renderInquiries();
    }
  }
}

const examCalendarState = { week: mondayOf(), exams: [], loading: false, requestId: 0, error: '' };
let calendarUnlock = '';
async function licensingCalendarRequest(url, body = null, unlock = '') {
  const { data, error } = await authClient.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sign in again to access licensing.');
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${data.session.access_token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(unlock ? { 'x-calendar-unlock': unlock } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'The exam calendar could not load.');
  return payload;
}
function renderExamCalendar() {
  const { week, exams, loading, error } = examCalendarState;
  const displayDate = day => new Intl.DateTimeFormat('en-US', {month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(day + 'T12:00:00Z'));
  $('#exam-week-heading').textContent = `${displayDate(week)} – ${displayDate(addDays(week,6))}, ${week.slice(0,4)}`;
  $('#exam-week-summary').textContent = loading ? 'Loading exams…' : `${exams.length} ${exams.length === 1 ? 'exam' : 'exams'} booked · select an exam to edit`;
  $('#exam-week-grid').setAttribute('aria-busy', String(loading));
  $('#exam-week-error').textContent = error;
  $('#exam-week-grid').innerHTML = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,index) => {
    const date = addDays(week,index), matches = exams.filter(person => person.exam_date === date);
    return `<section class="exam-week-day${date === easternDay() ? ' today' : ''}"><h3><span>${day}</span><time datetime="${date}">${displayDate(date)}</time></h3><div>${matches.length ? matches.map(person => `<button type="button" class="exam-week-event" data-exam-person="${person.id}"><time>${examTimeLabel(person.exam_time)}</time><strong>${escapeHtml(person.name)}</strong><small>${escapeHtml(person.track === 'both' ? 'Life + Health' : person.track)} exam</small></button>`).join('') : `<p class="exam-day-empty">${loading ? 'Loading…' : 'No exams'}</p>`}</div></section>`;
  }).join('');
}
async function loadExamCalendar() {
  if (licensingState.preview) { renderExamCalendar(); return; }
  const requestId = ++examCalendarState.requestId;
  examCalendarState.loading = true; examCalendarState.error = ''; examCalendarState.exams = []; renderExamCalendar();
  try {
    const result = await licensingCalendarRequest(`/api/licensing-pipeline?calendar_week=${examCalendarState.week}`);
    if (requestId !== examCalendarState.requestId) return;
    if (!Array.isArray(result.exams)) throw new Error('Exam data was incomplete.');
    examCalendarState.exams = result.exams;
  } catch (error) { if (requestId === examCalendarState.requestId) examCalendarState.error = error.message; }
  finally { if (requestId === examCalendarState.requestId) { examCalendarState.loading = false; renderExamCalendar(); } }
}
function lockCalendarSettings() {
  calendarUnlock = '';
  $('#calendar-unlock-form').hidden = false;
  $('#calendar-connect-panel').hidden = true;
  $('#calendar-unlock-password').value = '';
  $('#calendar-feed-url').value = '';
  $('#calendar-google-link').removeAttribute('href');
  $('#calendar-settings-status').textContent = '';
}
async function showCalendarConnection(action = 'status') {
  const payload = await licensingCalendarRequest('/api/licensing-calendar-settings', { action }, calendarUnlock);
  $('#calendar-feed-url').value = payload.feedUrl;
  $('#calendar-google-link').href = payload.googleUrl;
  $('#calendar-unlock-form').hidden = true;
  $('#calendar-connect-panel').hidden = false;
}

async function licensingApi(body = null, page = 1) {
  const { data, error } = await authClient.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to manage licensing.");
  const params = new URLSearchParams({ page: String(page) });
  if (licensingState.query) params.set("q", licensingState.query);
  if (licensingState.status) params.set("status", licensingState.status);
  params.set("category", licensingState.category);
  const response = await fetch(`/api/licensing-pipeline?${params}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Licensing could not be updated.");
  return payload;
}

const licensingStageLabel = (stage) => stage === 6 ? 'Licensing complete' : `Step ${stage} of 5 · ${licensingSteps[stage - 1].label}`;
function licensingSlider(person, editor = false) {
  const progress = licensingProgress(person || {});
  const stage = progress.current < 0 ? 6 : progress.current + 1;
  const id = editor ? 'license-stage-editor' : `license-stage-${person.id}`;
  return `<div class="licensing-slider stage-${stage}"><div class="licensing-slider-heading"><label for="${id}">Current step</label><output for="${id}" data-stage-label>${escapeHtml(licensingStageLabel(stage))}</output></div><input id="${id}" type="range" min="1" max="6" step="1" value="${stage}" aria-label="Current licensing step${editor ? '' : ` for ${escapeHtml(person.name)}`}" aria-valuetext="${escapeHtml(licensingStageLabel(stage))}" ${editor ? 'data-stage-editor' : `data-license-stage="${person.id}"`}><ol class="licensing-slider-stops" aria-hidden="true">${[...licensingSteps.map(step => step.label), 'Complete'].map((label, index) => `<li${index + 1 === stage ? ' class="selected"' : ''}><span>${index === 5 ? '✓' : index + 1}</span><small>${label}</small></li>`).join('')}</ol><p class="licensing-slider-hint" role="status" aria-live="polite">${editor ? 'Earlier steps will be marked complete when you save.' : 'Drag to their current step. Release to save.'}</p></div>`;
}
function updateLicensingSlider(input) {
  const stage = Number(input.value);
  const box = input.closest('.licensing-slider');
  box.className = `licensing-slider stage-${stage}`;
  box.querySelector('[data-stage-label]').textContent = licensingStageLabel(stage);
  input.setAttribute('aria-valuetext', licensingStageLabel(stage));
  box.querySelectorAll('li').forEach((item, index) => item.classList.toggle('selected', index + 1 === stage));
}

function licensingMembership(person) {
  const appointed = taskDone(person, 'appointed');
  const licensed = taskDone(person, 'license_uploaded');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { all: true, unlicensed: !licensed, licensed, eo_completed: taskDone(person, 'eo_active'), appointed, follow_ups_due: !!person.follow_up_date && person.follow_up_date <= today && !appointed };
}
function renderLicensing() {
  const { people, total, page, pageSize, loading, error } = licensingState;
  const metrics = [['all', 'People tracked', licensingState.tracked], ['unlicensed', 'Unlicensed', licensingState.unlicensed], ['licensed', 'Licensed', licensingState.licensed], ['eo_completed', 'E&O completed', licensingState.eoCompleted], ['appointed', 'Appointed', licensingState.appointed], ['follow_ups_due', 'Follow-ups due', licensingState.followUpsDue]];
  $("#licensing-metrics").innerHTML = metrics.map(([key, label, value]) => `<button type="button" class="licensing-metric${key === 'follow_ups_due' && value ? ' urgent' : ''}" data-license-category="${key}" aria-pressed="${licensingState.category === key}" ${loading ? 'disabled' : ''}><strong>${Number(value || 0).toLocaleString()}</strong><span>${label}</span></button>`).join('');
  $("#licensing-list").setAttribute("aria-busy", String(loading));
  $("#licensing-summary").textContent = loading ? "Loading the pipeline…" : error ? "The pipeline could not be refreshed." : `${total.toLocaleString()} ${total === 1 ? "person" : "people"} in this view`;
  $("#licensing-error").hidden = !error;
  $("#licensing-error").textContent = error;
  $("#refresh-licensing").disabled = loading;
  $("#previous-licensing").disabled = loading || page <= 1;
  $("#next-licensing").disabled = loading || page * pageSize >= total;
  $("#licensing-pagination").hidden = total <= pageSize;
  $("#licensing-page").textContent = `Page ${page} of ${Math.max(1, Math.ceil(total / pageSize))}`;
  $("#licensing-list").innerHTML = people.length ? people.map((person) => {
    const progress = licensingProgress(person);
    const due = licensingMembership(person).follow_ups_due;
    const stage = progress.label;
    const reminders = licensingReminderLinks(person, navigator);
    const groupText = licensingGroupTextLink(person, navigator);
    return `<article class="licensing-person" data-person-id="${person.id}"><div class="licensing-person-main"><div class="licensing-avatar">${escapeHtml(initials(person.name))}</div><div class="licensing-person-title"><p class="eyebrow">${escapeHtml(stage)} · ${escapeHtml(person.track === "both" ? "Life + Health" : person.track)}</p><h2>${escapeHtml(person.name)}</h2><p>${person.email ? escapeHtml(person.email) : '<span class="licensing-missing">Add email to connect their checklist</span>'}${person.phone ? ` · ${escapeHtml(person.phone)}` : ""}${person.recruiter ? ` · Upline: ${escapeHtml(person.recruiter)}${person.recruiter_phone ? ` (${escapeHtml(person.recruiter_phone)})` : ""}` : ""}</p></div><span class="licensing-due${due ? " overdue" : ""}">${person.follow_up_date ? `${due ? "Due · " : "Follow up · "}${escapeHtml(person.follow_up_date)}` : "No follow up date"}</span></div>${licensingSlider(person)}${person.next_action || person.blocker ? `<div class="licensing-notes">${person.next_action ? `<p><strong>Next:</strong> ${escapeHtml(person.next_action)}</p>` : ""}${person.blocker ? `<p><strong>Blocker:</strong> ${escapeHtml(person.blocker)}</p>` : ""}</div>` : ""}<div class="licensing-person-actions"><button class="secondary" type="button" data-license-edit="${person.id}">Edit person & progress</button>${reminders.text ? `<a class="secondary" data-license-text-link href="${escapeHtml(reminders.text)}" title="Open a personalized draft in your Messages app">Text reminder</a>` : '<button class="secondary" type="button" disabled title="Add a phone number first">Text reminder</button>'}${groupText ? `<a class="secondary" data-license-group-link href="${escapeHtml(groupText)}" title="Open a group draft with the agent and recruiter / upline">Group text</a>` : '<button class="secondary" type="button" disabled title="Add distinct phone numbers for the agent and recruiter / upline to group text">Group text</button>'}${reminders.email ? `<a class="secondary" data-license-email-link href="${escapeHtml(reminders.email)}" title="Open a personalized draft in your email app">Email reminder</a>` : '<button type="button" class="secondary" disabled title="Add an email first">Email reminder</button>'}<button class="secondary licensing-delete-button" type="button" data-license-delete="${person.id}">Delete person</button></div><p class="licensing-reminder-help">Reminders are written for this step. Open a draft in Messages or your email app, then review and send.</p></article>`;
  }).join("") : loading ? '<p class="empty">Loading people…</p>' : error ? '<p class="empty">Refresh to try again.</p>' : '<div class="learner-empty"><h2>No one in this view yet</h2><p>Add a person to track their licensing steps, or clear the filters to see everyone.</p></div>';
}

async function loadLicensing(page = 1) {
  if (licensingState.preview) { renderLicensing(); return; }
  const requestId = ++licensingState.requestId;
  licensingState.loading = true; licensingState.error = ""; renderLicensing();
  try {
    const payload = await licensingApi(null, page);
    if (requestId !== licensingState.requestId) return;
    if (!Array.isArray(payload.people) || !Number.isInteger(payload.total)) throw new Error("Licensing data was incomplete.");
    Object.assign(licensingState, { people: payload.people, total: payload.total, tracked: payload.tracked, unlicensed: payload.unlicensed, licensed: payload.licensed, eoCompleted: payload.eo_completed, appointed: payload.appointed, followUpsDue: payload.follow_ups_due, page, pageSize: payload.page_size });
  } catch (reason) {
    if (requestId !== licensingState.requestId) return;
    licensingState.error = reason.message || "Licensing progress could not be loaded.";
  } finally {
    if (requestId === licensingState.requestId) { licensingState.loading = false; renderLicensing(); }
  }
}

function renderLearningProgress(updateList = true) {
  const { learners, total, page, pageSize, loading, error } = learningProgressState;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  $("#licensing-activity-list").setAttribute('aria-busy', String(loading));
  $("#learning-progress-summary").textContent = loading ? 'Loading saved progress…' : `${total.toLocaleString()} ${total === 1 ? 'learner' : 'learners'} · Page ${page} of ${pages}`;
  $("#learning-progress-error").hidden = !error;
  $("#learning-progress-error").textContent = error;
  $("#learning-progress-connection").textContent = error ? 'Reconnecting automatically…' : 'Updates automatically';
  $("#learning-progress-connection").classList.toggle('reconnecting', Boolean(error));
  $("#previous-learning-progress").disabled = loading || page <= 1;
  $("#next-learning-progress").disabled = loading || page >= pages;
  $("#learning-progress-pagination").hidden = pages <= 1;
  $("#learning-progress-page").textContent = `Page ${page} of ${pages}`;
  if (!updateList) return;
  const detailState = new Map([...document.querySelectorAll('#licensing-activity-list [data-progress-detail]')].map(detail => [detail.dataset.progressDetail, detail.open]));
  $("#licensing-activity-list").innerHTML = loading ? '<p class="empty">Retrieving learner progress…</p>' : learners.length ? learners.map(learnerProgressCard).join('') : error ? '<p class="empty">Reconnecting to saved progress automatically…</p>' : '<div class="learner-empty"><h3>No saved learner activity yet</h3><p>People appear here after signing in to AMG Learning. Completed lessons and saved exam attempts, including unfinished attempts, will appear with their account.</p></div>';
  document.querySelectorAll('#licensing-activity-list [data-progress-detail]').forEach(detail => { if (detailState.has(detail.dataset.progressDetail)) detail.open = detailState.get(detail.dataset.progressDetail); });
}

function scheduleLearningProgress() {
  clearTimeout(learningProgressTimer);
  if (!$('#licensing-learning-dialog').open) return;
  learningProgressTimer = setTimeout(() => {
    if (document.visibilityState === 'visible' && !learningProgressState.loading) void loadLearningProgress(learningProgressState.page, true);
    else scheduleLearningProgress();
  }, 15000);
}

async function loadLearningProgress(page = 1, silent = false) {
  learningProgressState.controller?.abort();
  const requestId = ++learningProgressState.requestId;
  const controller = new AbortController();
  Object.assign(learningProgressState, { loading: true, error: silent ? learningProgressState.error : "", controller });
  if (!silent) renderLearningProgress();
  let changed = !silent;
  try {
    if (licensingState.preview) { Object.assign(learningProgressState, { learners: [], total: 0, page: 1 }); return; }
    const { data } = await authClient.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Sign in to view learner progress.');
    const response = await fetch(`/.netlify/functions/admin-learning?page=${page}`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal });
    const payload = await response.json();
    if (requestId !== learningProgressState.requestId) return;
    if (!response.ok) throw new Error(payload.error || 'Course activity could not load.');
    if (!Array.isArray(payload.learners) || !Number.isInteger(payload.total)) throw new Error('Learner progress was incomplete.');
    changed ||= JSON.stringify(payload.learners) !== JSON.stringify(learningProgressState.learners) || payload.total !== learningProgressState.total;
    Object.assign(learningProgressState, { learners: payload.learners, total: payload.total, page, pageSize: payload.page_size || 25, error: "" });
  } catch (reason) {
    if (requestId === learningProgressState.requestId) learningProgressState.error = reason.message || 'Course activity could not load.';
  } finally {
    if (requestId === learningProgressState.requestId) { learningProgressState.loading = false; renderLearningProgress(changed); scheduleLearningProgress(); }
  }
}

function openLicensingPerson(person = null) {
  $("#licensing-person-form").reset();
  $("#licensing-person-title").textContent = person?.id ? "Edit licensing progress" : "Add a person";
  $("#licensing-person-id").value = person?.id || "";
  $("#licensing-person-version").value = person?.version || "";
  for (const [id, key] of [["license-name", "name"], ["license-email", "email"], ["license-phone", "phone"], ["license-recruiter", "recruiter"], ["license-recruiter-phone", "recruiter_phone"], ["license-state", "state"], ["license-track", "track"], ["license-exam-status", "exam_status"], ["license-exam-date", "exam_date"], ["license-exam-time", "exam_time"], ["license-follow-up", "follow_up_date"], ["license-first-check", "first_check_date"], ["license-next-action", "next_action"], ["license-blocker", "blocker"]]) $("#" + id).value = person?.[key] || (id === "license-track" ? "both" : id === "license-exam-status" ? "studying" : "");
  $("#license-steps").innerHTML = licensingSlider(person, true);
  $("#licensing-person-error").textContent = "";
  $("#licensing-person-dialog").showModal();
}

function showAdminView(view) {
  if (view !== 'communications') {
    $('.sidebar').classList.remove('contacts-open');
    $('#toggle-mobile-contacts')?.setAttribute('aria-expanded', 'false');
  }
  const inquiries = view === "inquiries";
  const licensing = view === "licensing";
  const captains = view === "captains";
  $("#communications-view").hidden = inquiries || licensing || captains;
  $("#inquiries-view").hidden = !inquiries;
  $("#licensing-view").hidden = !licensing;
  $("#captains-view").hidden = !captains;
  $(".sidebar").classList.toggle("focused-mode", inquiries || licensing || captains);
  document.querySelectorAll("[data-admin-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.adminView === view)));
  if (inquiries) void loadInquiries();
  if (licensing) { void loadLicensing(); void loadExamCalendar(); }
  if (captains) void loadCaptains();
}

async function captainsApi(body, signal) {
  const { data, error } = await authClient.auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token) throw new Error("Sign in required.");
  const response = await fetch('/api/admin/captains', {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${data.session.access_token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || 'Captains data could not be loaded.'), { status: response.status });
  return payload;
}

const captainsMonth = value => value === 'unknown' ? 'unknown' : value.slice(0, 7);
const captainsMarkup = new WeakMap();
function updateCaptainsMarkup(selector, markup) {
  const element = $(selector);
  if (captainsMarkup.get(element) === markup && element.childNodes.length) return;
  element.innerHTML = markup;
  captainsMarkup.set(element, markup);
}

function renderCaptains() {
  const displayGuests = captainsState.includeRecords ? captainsState.rawGuests : captainsState.guests;
  const months = [...new Set(displayGuests.map(guest => captainsMonth(guest.eventDate)))].sort((a, b) => a === 'unknown' ? 1 : b === 'unknown' ? -1 : b.localeCompare(a));
  if (months.length && !months.includes(captainsState.month)) captainsState.month = months[0];
  updateCaptainsMarkup('#captains-month', months.length ? months.map(month => `<option value="${escapeHtml(month)}">${month === 'unknown' ? 'Date pending' : new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`))}</option>`).join('') : '<option value="">No event months yet</option>');
  if ($('#captains-month').value !== captainsState.month) $('#captains-month').value = captainsState.month;
  const monthly = displayGuests.filter(guest => captainsMonth(guest.eventDate) === captainsState.month);
  const days = [...new Set(monthly.map(guest => guest.eventDate))].sort();
  if (!days.includes(captainsState.date)) captainsState.date = days.includes('2026-12-19') ? '2026-12-19' : days[0] || '';
  updateCaptainsMarkup('#captains-date', days.length ? days.map(day => `<option value="${escapeHtml(day)}">${escapeHtml(captainsDate(day))}</option>`).join('') : '<option value="">No event dates yet</option>');
  if ($('#captains-date').value !== captainsState.date) $('#captains-date').value = captainsState.date;
  $('#captains-date').disabled = !days.length || captainsState.syncing || !!captainsState.busyId;
  $('#captains-month').disabled = !months.length || captainsState.syncing || !!captainsState.busyId;
  $('#sync-captains').disabled = captainsState.syncing || captainsState.loading || !captainsState.date || captainsState.date === 'unknown';
  const query = (captainsState.query || '').trim().toLocaleLowerCase();
  const guests = monthly.filter(guest => guest.eventDate === captainsState.date && (!query || `${guest.name} ${guest.team} ${guest.inviterName || ""}`.toLocaleLowerCase().includes(query)));
  const canonicalCount = captainsState.guests.filter(guest => guest.eventDate === captainsState.date).length;
  const recordCount = captainsState.rawGuests.filter(guest => guest.eventDate === captainsState.date).length;
  $('#captains-summary').textContent = `${canonicalCount} ${canonicalCount === 1 ? 'guest' : 'guests'} for this event${captainsState.includeRecords ? ` · ${recordCount} admin records shown` : recordCount > canonicalCount ? ` · ${recordCount - canonicalCount} test or extra registration records excluded` : ''}${query ? ` · ${guests.length} matching search` : ''} · records kept for six months`;
  const checked = captainsState.checkedAt ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).format(new Date(captainsState.checkedAt)) : null;
  $('#captains-freshness').textContent = captainsState.lastError ? `Update failed. ${checked ? `Showing records last checked ${checked}.` : 'Current records have not been verified.'} Retrying automatically.` : captainsState.loading ? `Updating saved records…${checked ? ` Last checked ${checked}.` : ''}` : checked ? `Live records · checked ${checked} · refreshes automatically` : 'Loading saved records…';
  updateCaptainsMarkup('#captains-list', guests.length ? guests.map(guest => captainsRow(guest, captainsState.busyId)).join('') : `<p class="empty">${query ? 'No guests match this search for the selected event.' : 'No guests for this event yet.'}</p>`);
  $('#captains-list').setAttribute('aria-busy', String(captainsState.loading || captainsState.syncing));
}

async function loadCaptains() {
  if (captainsState.loading || captainsState.syncing || captainsState.busyId) return;
  captainsState.loading = true;
  const requestId = ++captainsState.requestId;
  const owner = accountUserId;
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
  captainsState.controller = controller;
  $('#captains-error').hidden = true;
  $('#captains-list').setAttribute('aria-busy', 'true');
  renderCaptains();
  try {
    const payload = await captainsApi(undefined, controller.signal);
    if (owner !== accountUserId || requestId !== captainsState.requestId) return;
    captainsState.rawGuests = payload.guests || [];
    captainsState.guests = payload.canonicalGuests || payload.guests || [];
    captainsState.checkedAt = payload.checkedAt || new Date().toISOString();
    captainsState.lastError = null;
    renderCaptains();
  } catch (error) {
    if ((controller.signal.aborted && !timedOut) || owner !== accountUserId || requestId !== captainsState.requestId) return;
    if ([401, 403].includes(error.status)) { showLogin('Communications admin access could not be verified. Sign in with an approved account.'); return; }
    captainsState.lastError = timedOut ? 'Saved guest records timed out.' : error.message;
    $('#captains-error').textContent = captainsState.lastError;
    $('#captains-error').hidden = false;
  } finally {
    clearTimeout(timeout);
    if (requestId === captainsState.requestId) {
      captainsState.loading = false;
      renderCaptains();
    }
  }
}

async function syncCaptains() {
  if (captainsState.loading || captainsState.syncing || !captainsState.date || captainsState.date === 'unknown') return;
  const eventDate = captainsState.date;
  const owner = accountUserId;
  const requestId = ++captainsState.requestId;
  const controller = new AbortController();
  captainsState.controller = controller;
  captainsState.syncing = true;
  $('#captains-sync-status').textContent = `Checking Quo replies for ${captainsDate(eventDate)}…`;
  $('#captains-error').hidden = true;
  renderCaptains();
  try {
    const payload = await captainsApi({ action: 'sync_replies', eventDate }, controller.signal);
    if (owner !== accountUserId || requestId !== captainsState.requestId) return;
    captainsState.rawGuests = payload.guests || [];
    captainsState.guests = payload.canonicalGuests || payload.guests || [];
    captainsState.checkedAt = payload.checkedAt || new Date().toISOString();
    captainsState.lastError = null;
    const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(payload.sync.checkedAt));
    $('#captains-sync-status').textContent = `Checked ${captainsDate(eventDate)} at ${time} · ${payload.sync.matched} matched guest records${payload.sync.conflicts ? ` · ${payload.sync.conflicts} records changed during sync; refresh to check them` : ''}. No texts sent.`;
    renderCaptains();
  } catch (error) {
    if (controller.signal.aborted || owner !== accountUserId || requestId !== captainsState.requestId) return;
    $('#captains-sync-status').textContent = 'Replies could not be verified. Previously saved replies are still shown.';
    $('#captains-error').textContent = error.message;
    $('#captains-error').hidden = false;
  } finally {
    if (requestId === captainsState.requestId) { captainsState.syncing = false; renderCaptains(); }
  }
}

function showStartup(message = "Restoring your secure AMG session and checking CRM admin access…") {
  $("#startup-view").hidden = false;
  $("#auth-view").hidden = true;
  $("#app").hidden = true;
  $("#startup-title").textContent = "Verifying access";
  $("#startup-status").textContent = message;
  $("#startup-error-actions").hidden = true;
}

function showStartupError(message) {
  $("#startup-view").hidden = false;
  $("#auth-view").hidden = true;
  $("#app").hidden = true;
  $("#startup-title").textContent = "Verification paused";
  $("#startup-status").textContent = message;
  $("#startup-error-actions").hidden = false;
}

function showLogin(message = "") {
  $("#guest-chat-dialog")?.close?.();
  renderAccountProfile(null);
  captainsState.controller?.abort();
  captainsState.requestId++;
  captainsState.guests = [];
  captainsState.rawGuests = [];
  captainsState.includeRecords = false;
  captainsState.query = '';
  $('#captains-search').value = '';
  captainsState.checkedAt = null;
  captainsState.lastError = null;
  $('#captains-show-records').checked = false;
  captainsState.month = '';
  captainsState.date = '';
  captainsState.loading = false;
  captainsState.syncing = false;
  $('#captains-sync-status').textContent = '';
  $('#captains-list').replaceChildren();
  $("#startup-view").hidden = true;
  $("#app").hidden = true;
  $("#auth-view").hidden = false;
  $("#login-error").textContent = message;
}

function isExpiredSessionError(error) {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();
  return ["refresh_token_not_found", "refresh_token_already_used", "refresh_token_invalid"].includes(code)
    || /invalid refresh token|refresh token.*not found|auth session missing|session.*expired|sign in required/.test(message);
}

async function verifyAdminSession() {
  if (startupBusy) return;
  startupBusy = true;
  showStartup();
  try {
    const { data, error } = await authClient.auth.getUser();
    if (error) throw error;
    if (!data.user) {
      showLogin();
      return;
    }
    await load();
    renderAccountProfile(data.user);
    const user = data.user;
    void authClient.from("profiles").select("first_name,last_name").eq("id", user.id).maybeSingle().then(async ({ data: profile }) => {
      if (!profile?.first_name && !profile?.last_name && accountUserId === user.id) {
        const membership = await authClient.from("amg_organization_memberships").select("display_name").eq("user_id", user.id).eq("is_active", true).limit(1).maybeSingle();
        profile = membership.data;
      }
      if (accountUserId === user.id) renderAccountProfile(user, profile);
    });
    $("#startup-view").hidden = true;
    $("#auth-view").hidden = true;
    $("#app").hidden = false;
  } catch (error) {
    if (error.message === "AMG CRM admin access required.") {
      showLogin("This account does not have AMG CRM admin access.");
    } else if (isExpiredSessionError(error)) {
      await authClient.auth.signOut({ scope: "local" }).catch(() => {});
      showLogin("Your saved session expired. Sign in again.");
    } else {
      showStartupError(error.message || "AMG could not verify this session. Retry when your connection is ready.");
    }
  } finally {
    startupBusy = false;
  }
}

function render() {
  renderAdminInvitations();
  renderGroups();
  renderContacts();
  renderRecurring();
  renderCalendar();
  renderMessages();
  renderStats();
  const { configured, verified, enabled } = state.transport;
  const banner = $("#transport-banner");
  const individualEnabled = Boolean(state.dispatch_control?.individual_enabled && enabled);
  const scheduledEnabled = Boolean(state.dispatch_control?.scheduled_enabled && enabled);
  banner.classList.toggle("ready", configured && verified && state.storage_verified);
  banner.textContent = !configured
    ? "Quo sending is locked: add the approved API key and AMG sender number before enabling dispatch. Drafts and schedules remain visible, but no texts will send."
    : !verified
      ? "Quo credentials are stored, but the approved AMG sender could not be verified. Dispatch remains disabled."
    : !state.storage_verified
      ? "Quo is connected, but scheduler storage is unavailable. Sending is locked until the server-only database connection is verified."
    : `Quo is connected to the approved AMG sender. Individual Texts are ${individualEnabled ? "ON" : "OFF"}; Scheduled Texts are ${scheduledEnabled ? "ON" : "OFF"}. Opt-outs are checked again before every recipient.`;
  renderDispatchControl();
}

function renderAdminInvitations() {
  const invitations = state.admin_invitations || [];
  $("#admin-invitations").innerHTML = invitations.length ? invitations.map((invitation) => `
    <article class="message-row">
      <div class="message-copy"><strong>${escapeHtml(invitation.phone)}</strong><span>${escapeHtml(invitation.status === "accepted" ? `Admin access accepted${invitation.chosen_email ? ` · ${invitation.chosen_email}` : ""}` : invitation.status === "sent" ? "Private setup text accepted by Quo" : invitation.status === "phone_verified" ? "Account setup pending" : invitation.status === "uncertain" ? "Provider outcome uncertain — do not retry" : invitation.status === "expired" ? "Expired — a new invitation is required" : invitation.status)}</span></div>
      <span class="message-meta">${escapeHtml(invitation.accepted_at ? formatDateTime(invitation.accepted_at) : invitation.expires_at ? `Expires ${formatDateTime(invitation.expires_at)}` : formatDateTime(invitation.created_at))}</span>
    </article>`).join("") : '<p class="empty">No admin invitations have been prepared.</p>';
}

async function createAdminInvitation(event) {
  event.preventDefault();
  if (state.adminInviteBusy) return;
  const phone = normalizeUsPhone($("#admin-invite-phone").value);
  const submit = $("#admin-invite-submit");
  const error = $("#admin-invite-error");
  error.textContent = "";
  if (!phone) {
    error.textContent = "Enter a valid US phone number.";
    error.focus();
    return;
  }
  if (!window.confirm(`Send one private, single-use AMG admin setup link to ${phone}? Anyone with this link can create an AMG admin account. The link expires when used or after 12 hours.`)) return;
  state.adminInviteBusy = true;
  submit.disabled = true;
  try {
    const result = await api({ action: "create_admin_invitation", phone });
    $("#admin-invite-form").reset();
    await load();
    toast(result.already_pending ? "A valid invitation is already pending for that phone." : "Private setup text accepted by Quo.");
  } catch (reason) {
    error.textContent = reason.message;
    error.focus();
  } finally {
    state.adminInviteBusy = false;
    submit.disabled = false;
  }
}

function renderDispatchControl() {
  const control = state.dispatch_control || { individual_enabled: false, scheduled_enabled: false, version: 1, audit: [] };
  for (const channel of ["individual", "scheduled"]) {
    const label = channel === "individual" ? "Individual Texts" : "Scheduled Texts";
    const enabled = Boolean(control[`${channel}_enabled`]);
    const effectiveEnabled = Boolean(enabled && state.transport?.enabled);
    const card = document.querySelector(`[data-delivery-card="${channel}"]`);
    card.classList.toggle("enabled", effectiveEnabled);
    $(`#${channel}-control-title`).textContent = `${label} ${effectiveEnabled ? "ON" : "OFF"}`;
    $(`#${channel}-control-detail`).textContent = enabled && state.transport?.emergency_disabled
      ? "The portal control is on, but the emergency lock is blocking delivery."
      : enabled && !state.storage_verified
        ? "The portal control is on, but delivery storage is unavailable. Delivery remains blocked."
      : enabled && !state.transport?.verified
        ? "The portal control is on, but the approved Quo sender is not verified. Delivery remains blocked."
      : effectiveEnabled
        ? channel === "individual"
          ? "Confirmed Send now requests to one contact or a group may dispatch. Scheduled delivery is controlled separately."
          : "Eligible future and active recurring messages may dispatch when due. Individual delivery is controlled separately."
        : channel === "individual"
          ? "Send now is blocked. Drafts and scheduled delivery are unchanged."
          : "Future and recurring delivery is blocked. Send now is unchanged.";
    const latest = control.audit?.find((item) => item.channel === channel);
    $(`#${channel}-control-audit`).textContent = latest
      ? `Last turned ${latest.new_enabled ? "on" : "off"} by ${latest.changed_by || "an AMG CRM admin"} · ${formatDateTime(latest.changed_at)}`
      : `No ${label.toLowerCase()} control changes have been recorded.`;
    const button = document.querySelector(`[data-toggle-channel="${channel}"]`);
    button.textContent = `Turn ${label} ${enabled ? "OFF" : "ON"}`;
    button.disabled = Boolean(state.dispatchBusy) || (!enabled && (!state.storage_verified || !state.transport?.verified || state.transport?.emergency_disabled));
  }
}

function openDispatchConfirmation(channel) {
  if (state.dispatchBusy) return;
  const label = channel === "individual" ? "Individual Texts" : "Scheduled Texts";
  const enabled = Boolean(state.dispatch_control?.[`${channel}_enabled`]);
  const nextEnabled = !enabled;
  state.pendingDispatchChange = { channel, enabled: nextEnabled };
  $("#delivery-control-confirm-title").textContent = `Turn ${label} ${nextEnabled ? "ON" : "OFF"}?`;
  $("#delivery-control-confirm-copy").textContent = channel === "individual"
    ? nextEnabled
      ? "Confirmed Send now requests to one contact or a group may deliver immediately through the approved AMG number. Scheduled delivery stays unchanged."
      : "New Send now requests will be blocked immediately. Scheduled delivery stays unchanged."
    : nextEnabled
      ? "Eligible future one-time messages and active weekly reminders may deliver when due. Individual delivery stays unchanged."
      : "Future and recurring delivery will stop immediately. Individual delivery stays unchanged.";
  $("#delivery-control-confirm-warning").textContent = nextEnabled
    ? channel === "individual"
      ? "This control does not send anything by itself. Each direct or group message still requires its own final Send now confirmation."
      : "This control does not activate draft reminders. Incomplete audiences, missing links, consent and opt-outs remain enforced."
    : "A provider request already accepted cannot be recalled. No failed or uncertain message is retried automatically.";
  $("#confirm-delivery-control").textContent = `Turn ${label} ${nextEnabled ? "ON" : "OFF"}`;
  $("#delivery-control-error").textContent = "";
  $("#delivery-control-dialog").showModal();
}

async function setDispatchChannel(channel, enabled) {
  if (state.dispatchBusy) return;
  state.dispatchBusy = channel;
  renderDispatchControl();
  const error = $("#delivery-control-error");
  error.textContent = "";
  $("#delivery-loading").hidden = false;
  $("#app").setAttribute("aria-busy", "true");
  try {
    let result;
    try {
      result = await api({ action: "set_dispatch_channel", channel, enabled, expectedVersion: state.dispatch_control.version });
    } catch (reason) {
      error.textContent = reason.message;
      error.focus();
      await load().catch(() => {});
      return;
    }
    if (result.dispatch_control) state.dispatch_control = result.dispatch_control;
    if ($("#delivery-control-dialog").open) $("#delivery-control-dialog").close();
    state.pendingDispatchChange = null;
    const label = channel === "individual" ? "Individual Texts" : "Scheduled Texts";
    try {
      await load();
      toast(`${label} turned ${enabled ? "on" : "off"}.`);
    } catch {
      renderDispatchControl();
      toast(`${label} changed, but the page could not refresh. Reload before making another change.`);
    }
  } finally {
    state.dispatchBusy = false;
    $("#delivery-loading").hidden = true;
    $("#app").removeAttribute("aria-busy");
    renderDispatchControl();
  }
}

const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function formatLocalTime(value) {
  if (!value) return "Time needed";
  const [hour, minute] = String(value).split(":").map(Number);
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, 0, 1, hour, minute)));
}

function renderRecurring() {
  const reminders = state.recurring_reminders || [];
  $("#recurring-list").innerHTML = reminders.length ? reminders.map((reminder) => {
    const group = state.groups.find((item) => item.id === reminder.target_group_id);
    const lastEvent = (state.scheduler_events || []).find((item) => item.reminder_id === reminder.id);
    const missing = [
      !reminder.target_group_id && "recipient group",
      reminder.target_group_id && !(group?.eligible_count > 0) && "opted-in recipients",
      !reminder.local_time && "send time",
      reminder.meeting_url_required && !reminder.zoom_url && "Zoom URL",
    ].filter(Boolean);
    const schedule = reminder.weekdays.map((day) => weekdayNames[day]).join(", ") + " · " + formatLocalTime(reminder.local_time) + " ET";
    const needs = missing.length ? "Needs " + missing.join(" and ") : reminder.status === "active" ? "Active schedule" : "Ready to activate";
    const statusLabel = reminder.status === "active" ? "Active" : reminder.status === "paused" ? "Paused" : "Inactive draft";
    const nextStatus = reminder.status === "active" ? "paused" : "active";
    const actionLabel = reminder.status === "active" ? "Pause" : "Activate";
    return '<article class="message-row">' +
      '<span class="status ' + escapeHtml(reminder.status) + '">' + statusLabel + '</span>' +
      '<div class="message-copy"><strong>' + escapeHtml(reminder.name) + '</strong><span>' + escapeHtml(schedule) + '</span><span class="needs-input">' + escapeHtml(needs) + '</span>' + (lastEvent?.failure_reason ? '<span class="needs-input">Last run: ' + escapeHtml(lastEvent.failure_reason) + '</span>' : '') + '</div>' +
      '<span class="message-meta">' + escapeHtml(reminder.target_group_name || "No audience selected") + '</span>' +
      '<span class="row-actions">' + (reminder.status === "active" ? '' : '<button class="secondary" data-edit-recurring="' + reminder.id + '">Edit</button>') +
      '<button class="secondary" data-recurring-status="' + reminder.id + '" data-next-status="' + nextStatus + '" ' + (nextStatus === "active" && missing.length ? 'disabled title="Complete the missing readiness items first."' : '') + '>' + actionLabel + '</button></span></article>';
  }).join("") : '<p class="empty">No recurring drafts yet.</p>';
  document.querySelectorAll("[data-edit-recurring]").forEach((button) =>
    button.addEventListener("click", () => editRecurring(button.dataset.editRecurring)));
  document.querySelectorAll("[data-recurring-status]").forEach((button) =>
    button.addEventListener("click", () => setRecurringStatus(button.dataset.recurringStatus, button.dataset.nextStatus)));
}

async function setRecurringStatus(id, status) {
  if (state.recurringStatusBusy) return;
  const reminder = (state.recurring_reminders || []).find((item) => item.id === id);
  if (!reminder) return;
  const activating = status === "active";
  if (!window.confirm(activating
    ? `Activate ${reminder.name}? Occurrences can send only when Scheduled Texts are also on.`
    : `Pause ${reminder.name}? Future occurrences will not be created.`)) return;
  state.recurringStatusBusy = true;
  try {
    await api({ action: "set_recurring_status", id, status, expectedUpdatedAt: reminder.updated_at });
    await load();
    toast(activating ? "Recurring reminder activated." : "Recurring reminder paused.");
  } catch (reason) {
    toast(reason.message);
  } finally {
    state.recurringStatusBusy = false;
  }
}

function renderGroups() {
  $("#groups").innerHTML = state.groups.map((group) => `
    <button class="group-button" data-view-group="${group.id}">
      <span>${escapeHtml(group.name)}</span><small>${group.eligible_count}/${group.member_count}</small>
    </button>`).join("");
  document.querySelectorAll("[data-view-group]").forEach((button) => button.addEventListener("click", () => openGroupMembers(button.dataset.viewGroup)));
}

function openGroupMembers(id) {
  const group = state.groups.find((item) => item.id === id);
  if (!group) return;
  state.selectedGroupId = id;
  const members = state.contacts.filter((contact) => contact.group_ids?.includes(id));
  $("#group-members-title").textContent = group.name;
  $("#group-members-summary").textContent = `${members.length} member${members.length === 1 ? "" : "s"}; ${group.eligible_count} currently opted in.`;
  $("#group-members-list").innerHTML = members.length ? members.map((contact) => `
    <div class="group-member"><div><strong>${escapeHtml(contactLabel(contact))}</strong><span>${escapeHtml(contact.phone)}</span></div><span class="status ${escapeHtml(contact.consent_status)}">${escapeHtml(contact.consent_status.replace("_", " "))}</span></div>`).join("")
    : '<p class="empty">No contacts are assigned to this group.</p>';
  $("#group-new-message").disabled = group.eligible_count < 1;
  $("#group-new-message").title = group.eligible_count < 1 ? "This group has no opted-in recipients." : "Compose a message to this group.";
  $("#group-members-dialog").showModal();
}

function composeSelectedGroup() {
  const id = state.selectedGroupId;
  if (!id) return;
  $("#group-members-dialog").close();
  openComposer("group", id, null, id);
}

function renderContacts() {
  const contacts = filterContacts(state.contacts.map((contact) => ({
    ...contact, full_name: state.sidebar_names?.[contact.id] || null,
  })), state.search);
  const sortControl = $("#contact-sort");
  const newestOption = sortControl.querySelector('[value="newest"]');
  const datesAvailable = state.contacts.some((contact) => Number.isFinite(Date.parse(contact.created_at)));
  newestOption.disabled = state.contacts.length > 0 && !datesAvailable;
  newestOption.textContent = newestOption.disabled ? "Newest added (dates unavailable)" : "Newest added";
  if (newestOption.disabled && sortControl.value === "newest") sortControl.value = "name";
  const sortedContacts = sortContacts(contacts, sortControl.value);
  $("#contact-count").textContent = state.contacts.length;
  $("#contacts").innerHTML = sortedContacts.length ? sortedContacts.map((contact) => `
    <button class="contact-button" data-contact="${contact.id}">
      <span class="avatar">${contact.full_name ? escapeHtml(initials(contact.full_name)) : "☎"}</span>
      <span class="contact-copy"><strong>${escapeHtml(contactLabel(contact))}</strong><small>${contact.full_name ? escapeHtml(contact.phone) : "Phone-only contact"}</small></span>
      <span class="consent-dot ${contact.consent_status}" title="${escapeHtml(contact.consent_status.replace("_", " "))}"></span>
    </button>`).join("") : `<p class="empty">${state.search ? "No contacts match." : "No contacts yet. Add only verified AMG contacts."}</p>`;
  document.querySelectorAll("[data-contact]").forEach((button) => button.addEventListener("click", () => openContact(button.dataset.contact)));
}

function renderCalendar() {
  const cells = weekCells(state.week);
  $("#week-title").textContent = weekRangeLabel(cells);
  const today = localDayKey(new Date());
  const grouped = state.messages.filter((message) => message.scheduled_for).reduce((days, message) => {
    const key = localDayKey(message.scheduled_for);
    (days[key] ||= []).push(message);
    return days;
  }, {});
  for (const reminder of state.recurring_reminders || []) {
    for (const occurrence of recurringCalendarEntries(reminder, cells)) {
      (grouped[occurrence.dateKey] ||= []).push({
        recurring_id: reminder.id,
        body: occurrence.body,
        status: "draft",
        target_name: occurrence.name,
        display_time: occurrence.displayTime,
        inactive_recurring: true,
      });
    }
  }
  $("#calendar").innerHTML = cells.map((date) => {
    const key = localDayKey(date);
    const messages = grouped[key] || [];
    const dayName = weekdayNames[date.getDay()];
    const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
    return `<div class="day${key === today ? " today" : ""}">
      <button class="day-number" type="button" data-day="${key}" aria-label="Compose a message for ${escapeHtml(dateLabel)}"><span class="day-weekday">${dayName}</span><span class="day-date">${escapeHtml(dateLabel)}</span></button>
      ${messages.map((message) => {
        const content = `${message.inactive_recurring ? '<strong>Inactive series</strong> · ' : ''}${escapeHtml(message.display_time || formatTime(message.scheduled_for))} · ${escapeHtml(message.target_name)}`;
        if (message.inactive_recurring) return `<button type="button" class="calendar-message ${message.status}" title="${escapeHtml(message.body)}" data-edit-recurring-occurrence="${message.recurring_id}">${content}</button>`;
        if (["draft", "scheduled"].includes(message.status)) return `<button type="button" class="calendar-message ${message.status}" title="${escapeHtml(message.body)}" data-edit-scheduled-message="${message.id}">${content}</button>`;
        return `<span class="calendar-message ${message.status}" title="${escapeHtml(message.body)}">${content}</span>`;
      }).join("")}
    </div>`;
  }).join("");
  document.querySelectorAll("[data-day]").forEach((button) => button.addEventListener("click", () => openComposer("individual", null, button.dataset.day)));
  document.querySelectorAll("[data-edit-scheduled-message]").forEach((button) => button.addEventListener("click", () => editMessage(button.dataset.editScheduledMessage)));
  document.querySelectorAll("[data-edit-recurring-occurrence]").forEach((button) => button.addEventListener("click", () => editRecurring(button.dataset.editRecurringOccurrence)));
}

function renderMessages() {
  const list = $("#message-list");
  list.innerHTML = state.messages.length ? state.messages.map((message) => `
    <article class="message-row">
      <span class="status ${message.status}">${escapeHtml(STATUS_LABELS[message.status] || message.status)}</span>
      <div class="message-copy"><strong>${escapeHtml(message.body)}</strong><span>${escapeHtml(message.target_name)} · ${message.recipient_count} recipient${message.recipient_count === 1 ? "" : "s"}</span>${message.failure_reason ? `<span class="needs-input">${escapeHtml(message.failure_reason)}</span>` : ""}</div>
      <span class="message-meta">${escapeHtml(formatDateTime(message.scheduled_for || message.created_at))}</span>
      ${["draft", "scheduled"].includes(message.status) ? `<button class="secondary" data-edit-message="${message.id}">Edit</button>` : ""}
    </article>`).join("") : `<p class="empty">No messages yet. Draft, send now, or schedule the first communication.</p>`;
  document.querySelectorAll("[data-edit-message]").forEach((button) => button.addEventListener("click", () => editMessage(button.dataset.editMessage)));
}

function renderStats() {
  for (const status of ["draft", "scheduled", "sent", "failed"]) {
    $(`#${status}-count`).textContent = state.messages.filter((message) => message.status === status).length;
  }
}

function targetOptions(type, selected) {
  const source = type === "individual" ? contactsForGroupContext(state.contacts, state.composerGroupId) : state.groups;
  $("#target-id").innerHTML = `<option value="">Select ${type === "individual" ? "a contact" : "a group"}</option>` + source.map((item) => `<option value="${item.id}" ${item.id === selected ? "selected" : ""}>${escapeHtml(item.full_name || item.name || item.phone)}</option>`).join("");
  updateRecipientNote();
}

function updateRecipientNote() {
  const type = $("#target-type").value;
  const id = $("#target-id").value;
  const target = (type === "individual" ? state.contacts : state.groups).find((item) => item.id === id);
  const eligible = eligibleTarget(type, target, state.contacts);
  const note = $("#recipient-note");
  note.classList.toggle("warning", target && !eligible);
  const contextGroup = state.groups.find((group) => group.id === state.composerGroupId);
  note.textContent = !target ? (type === "individual" && contextGroup
    ? `Choose an individual member of ${contextGroup.name}.`
    : "Choose a recipient. Drafts can be saved before consent is verified.")
    : type === "individual"
      ? eligible ? "Verified opt-in. Consent will be checked again before immediate or scheduled delivery." : `This contact is ${target.consent_status.replace("_", " ")} and cannot receive a text.`
      : eligible ? `${target.eligible_count} opted-in member${target.eligible_count === 1 ? "" : "s"} will receive separate messages.` : "This group has no opted-in members and cannot receive a text.";
  const personalization = $("#personalize-name");
  const individual = type === "individual";
  $("#personalize-name-choice").hidden = !individual;
  personalization.disabled = !individual;
  if (!individual) personalization.checked = false;
  $("#personalization-note").textContent = personalizationHint(type, target, individual && personalization.checked);
  $("#schedule-message").disabled = Boolean(target && !eligible);
  const sendNow = $("#send-now");
  const immediateReady = Boolean(target && eligible && state.dispatch_control?.individual_enabled && state.storage_verified &&
    state.transport?.verified && state.transport?.enabled && !state.transport?.emergency_disabled && !state.messageBusy);
  sendNow.disabled = !immediateReady;
  sendNow.title = immediateReady ? "Send immediately through the approved AMG Quo number."
    : !state.dispatch_control?.individual_enabled ? "Turn Individual Texts on before using Send now."
      : "Choose an eligible opted-in recipient and verify the delivery connection.";
}

function openComposer(type = "individual", id = null, day = null, groupContextId = null) {
  state.draftId = null;
  state.messageEditSnapshot = null;
  state.composerGroupId = groupContextId;
  state.messageRequestKey = crypto.randomUUID();
  $("#composer-form").reset();
  $("#target-type").value = type;
  $("#message-timezone").value = timezone;
  $("#scheduled-for").value = day ? `${day}T09:00` : defaultScheduleValue();
  $("#char-count").textContent = "0 / 1600";
  $("#composer-error").textContent = "";
  $("#save-draft").hidden = false;
  targetOptions(type, id);
  $("#composer").showModal();
}

function editMessage(id) {
  const message = state.messages.find((item) => item.id === id);
  if (!message || !["draft", "scheduled"].includes(message.status)) return;
  openComposer(message.target_type, message.target_id);
  state.draftId = id;
  state.messageEditSnapshot = { id: message.id, updated_at: message.updated_at, status: message.status };
  $("#save-draft").hidden = message.status === "scheduled";
  $("#message-body").value = message.body;
  $("#message-timezone").value = message.timezone;
  if (message.scheduled_for) $("#scheduled-for").value = scheduleInputValue(message.scheduled_for, message.timezone);
  $("#char-count").textContent = `${message.body.length} / 1600`;
}

function editRecurring(id) {
  const reminder = (state.recurring_reminders || []).find((item) => item.id === id);
  if (!reminder) return;
  state.recurringDraftId = id;
  state.recurringEditSnapshot = { ...reminder, weekdays: [...reminder.weekdays] };
  state.recurringRequestKey = reminder.idempotency_key;
  $("#recurring-form").reset();
  $("#recurring-id").value = id;
  $("#recurring-title").textContent = reminder.name;
  $("#recurring-name").value = reminder.name;
  $("#recurring-body").value = reminder.body;
  $("#recurring-url").value = reminder.zoom_url || "";
  $("#recurring-url-note").textContent = reminder.meeting_url_required
    ? "Required before activation. No Zoom link has been inferred."
    : "Optional for this reminder; no meeting link was requested.";
  $("#recurring-time").value = reminder.local_time ? String(reminder.local_time).slice(0, 5) : "";
  $("#recurring-timezone").value = reminder.timezone;
  $("#recurring-group").innerHTML = '<option value="">Choose later</option>' + state.groups.map((group) =>
    '<option value="' + group.id + '" ' + (group.id === reminder.target_group_id ? "selected" : "") + '>' + escapeHtml(group.name) + '</option>'
  ).join("");
  $("#recurring-days").textContent = "Repeats " + reminder.weekdays.map((day) => weekdayNames[day]).join(", ") + " in " + reminder.timezone + ".";
  $("#recurring-error").textContent = "";
  $("#recurring-dialog").showModal();
}

async function saveRecurring(event) {
  event.preventDefault();
  if (state.recurringBusy) return;
  const reminder = state.recurringEditSnapshot;
  const error = $("#recurring-error");
  const submit = event.submitter;
  error.textContent = "";
  state.recurringBusy = true;
  submit.disabled = true;
  let saved = false;
  try {
    await api({
      action: "save_recurring_reminder",
      id: reminder.id,
      name: $("#recurring-name").value,
      body: $("#recurring-body").value,
      targetGroupId: $("#recurring-group").value || null,
      zoomUrl: $("#recurring-url").value,
      timezone: reminder.timezone,
      localTime: $("#recurring-time").value,
      weekdays: reminder.weekdays,
      startDate: reminder.start_date,
      status: "draft",
      idempotencyKey: state.recurringRequestKey,
      expectedUpdatedAt: reminder.updated_at,
    });
    $("#recurring-dialog").close();
    saved = true;
    try {
      await load();
      toast("Inactive recurring draft saved.");
    } catch {
      toast("Reminder saved, but the dashboard could not refresh. Reload before editing again.");
    }
  } catch (reason) {
    error.textContent = reason.message;
    error.focus();
  } finally {
    state.recurringBusy = false;
    submit.disabled = false;
  }
  return saved;
}

function openContact(id = null) {
  $("#contact-phone").readOnly = false;
  const contact = state.contacts.find((item) => item.id === id);
  $("#contact-form").reset();
  $("#contact-title").textContent = contact ? "Edit contact" : "Add contact";
  $("#contact-id").value = contact?.id || "";
  state.contactEditVersion = contact?.updated_at || null;
  $("#contact-name").value = contact?.full_name || "";
  $("#contact-phone").value = contact?.phone || "";
  $("#contact-consent").value = contact?.consent_status || "opted_in";
  $("#consent-evidence").value = contact?.consent_evidence || "";
  $("#contact-timezone").value = contact?.timezone || timezone;
  $("#contact-groups").innerHTML = state.groups.map((group) => `<label><input type="checkbox" value="${group.id}" ${contact?.group_ids?.includes(group.id) ? "checked" : ""}>${escapeHtml(group.name)}</label>`).join("");
  $("#contact-error").textContent = "";
  updateManualOptInConfirmation();
  $("#contact-dialog").showModal();
}

function updateManualOptInConfirmation() {
  const confirmation = $("#manual-opt-in-confirmation");
  const checkbox = $("#manual-opt-in-confirmed");
  const required = !$("#contact-id").value && $("#contact-consent").value === "opted_in";
  confirmation.hidden = !required;
  checkbox.required = required;
  if (!required) checkbox.checked = false;
}

async function saveMessage(status) {
  if (state.messageBusy) return;
  const error = $("#composer-error");
  const form = $("#composer-form");
  error.textContent = "";
  state.messageBusy = true;
  form.setAttribute("aria-busy", "true");
  $("#save-draft").disabled = true;
  $("#send-now").disabled = true;
  $("#schedule-message").disabled = true;
  let saved = false;
  try {
    const payload = {
      action: "save_message", messageId: state.draftId,
      body: $("#message-body").value, targetType: $("#target-type").value,
      targetId: $("#target-id").value, status,
      scheduledFor: status === "scheduled" ? new Date($("#scheduled-for").value).toISOString() : null,
      timezone: $("#message-timezone").value,
      idempotencyKey: state.messageRequestKey,
      expectedUpdatedAt: state.messageEditSnapshot?.updated_at || null,
    };
    await api(payload);
    $("#composer").close();
    saved = true;
    try {
      await load();
      toast(status === "draft" ? "Draft saved." : "Message scheduled.");
    } catch {
      toast("Message saved, but the dashboard could not refresh. Reload before editing again.");
    }
  } catch (reason) {
    error.textContent = reason.message;
    error.focus();
  } finally {
    state.messageBusy = false;
    form.removeAttribute("aria-busy");
    $("#save-draft").disabled = false;
    updateRecipientNote();
  }
  return saved;
}

function openScheduleSaveConfirmation(kind) {
  const form = kind === "message" ? $("#composer-form") : $("#recurring-form");
  if (!form.reportValidity()) return;
  state.pendingScheduleSave = kind;
  $("#schedule-save-summary").textContent = kind === "message"
    ? `${state.messageEditSnapshot?.status === "scheduled" ? "Update" : "Save"} this one-time scheduled message? Contact names will not be added automatically.`
    : "Update this recurring series draft? Future calendar occurrences will reflect the saved series content.";
  $("#schedule-save-error").textContent = "";
  $("#schedule-save-dialog").showModal();
}

async function confirmScheduleSave(event) {
  event.preventDefault();
  const kind = state.pendingScheduleSave;
  if (!kind || state.messageBusy || state.recurringBusy) return;
  const submitter = $("#confirm-schedule-save");
  const submitLabel = submitter.textContent;
  submitter.disabled = true;
  submitter.textContent = "Saving…";
  try {
    const saved = kind === "message"
      ? await saveMessage("scheduled")
      : await saveRecurring({ preventDefault() {}, submitter });
    if (saved) $("#schedule-save-dialog").close();
    else {
      $("#schedule-save-error").textContent = kind === "message"
        ? $("#composer-error").textContent
        : $("#recurring-error").textContent;
      $("#schedule-save-error").focus();
    }
  } catch (reason) {
    $("#schedule-save-error").textContent = reason.message;
    $("#schedule-save-error").focus();
  } finally {
    submitter.disabled = false;
    submitter.textContent = submitLabel;
  }
}

function openSendNowConfirmation() {
  const form = $("#composer-form");
  if (!form.reportValidity()) return;
  const type = $("#target-type").value;
  const id = $("#target-id").value;
  const target = (type === "individual" ? state.contacts : state.groups).find((item) => item.id === id);
  if (!eligibleTarget(type, target, state.contacts)) {
    $("#composer-error").textContent = "Choose an eligible opted-in recipient before sending.";
    return;
  }
  if (!state.dispatch_control?.individual_enabled || !state.storage_verified || !state.transport?.verified ||
    !state.transport?.enabled || state.transport?.emergency_disabled) {
    $("#composer-error").textContent = "Send now is unavailable until the verified delivery connection and Individual Texts are on.";
    return;
  }
  const count = type === "individual" ? 1 : target.eligible_count;
  const label = target.full_name || target.name || target.phone;
  $("#send-now-summary").textContent = `Send now to ${label} as ${count} separate message${count === 1 ? "" : "s"}?`;
  $("#send-now-error").textContent = "";
  $("#send-now-dialog").showModal();
}

async function sendMessageNow(event) {
  event.preventDefault();
  if (state.messageBusy) return;
  state.messageBusy = true;
  const submit = $("#confirm-send-now");
  const error = $("#send-now-error");
  submit.disabled = true;
  error.textContent = "";
  try {
    const result = await api({
      action: "send_message_now",
      messageId: state.draftId,
      body: $("#message-body").value,
      targetType: $("#target-type").value,
      targetId: $("#target-id").value,
      timezone: $("#message-timezone").value,
      idempotencyKey: state.messageRequestKey,
      personalizeName: $("#target-type").value === "individual" && $("#personalize-name").checked,
    });
    await load();
    if (result.status === "queued") {
      $("#send-now-dialog").close();
      $("#composer").close();
      toast(`${result.recipientCount} message${result.recipientCount === 1 ? "" : "s"} queued for delivery.`);
      return;
    }
    if (result.status !== "sent") throw new Error(result.uncertain > 0
      ? "The provider outcome is uncertain. The portal will not retry this message automatically."
      : "The message was not accepted. Review its status before trying anything else.");
    $("#send-now-dialog").close();
    $("#composer").close();
    toast("Message accepted by Quo.");
  } catch (reason) {
    error.textContent = reason.message;
    error.focus();
    await load().catch(() => {});
  } finally {
    state.messageBusy = false;
    submit.disabled = false;
    updateRecipientNote();
  }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (startupBusy) return;
  $("#login-error").textContent = "";
  $("#login-submit").disabled = true;
  resetInquiries();
  resetLicensing();
  try {
    if (!authClient) throw new Error("Sign-in service is still loading. Try again in a moment.");
    const { error } = await authClient.auth.signInWithPassword({ email: $("#login-email").value, password: $("#login-password").value });
    if (error) throw error;
    await verifyAdminSession();
  }
  catch (error) { $("#login-error").textContent = error.message || "Sign in failed."; }
  finally { $("#login-submit").disabled = !authClient; }
});
$("#sign-out").addEventListener("click", async () => {
  if (startupBusy) return;
  resetInquiries();
  resetLicensing();
  showStartup("Signing out securely…");
  await authClient.auth.signOut({ scope: "local" });
  showLogin();
});
$("#startup-retry").addEventListener("click", () => authClient ? verifyAdminSession() : init());
$("#startup-sign-in").addEventListener("click", () => showLogin());
document.querySelectorAll("[data-admin-view]").forEach((button) => button.addEventListener("click", () => showAdminView(button.dataset.adminView)));
$('#refresh-captains').addEventListener('click', () => loadCaptains());
$('#captains-search').addEventListener('input', event => { captainsState.query = event.target.value; renderCaptains(); });
$('#captains-show-records').addEventListener('change', event => { captainsState.includeRecords = event.target.checked; renderCaptains(); });
$('#sync-captains').addEventListener('click', () => syncCaptains());
$('#captains-date').addEventListener('change', event => { captainsState.date = event.target.value; $('#captains-sync-status').textContent = ''; renderCaptains(); });
setInterval(() => {
  if (accountUserId && document.visibilityState === 'visible' && !$('#captains-view').hidden) void loadCaptains();
}, 30000);
document.addEventListener('visibilitychange', () => {
  if (accountUserId && document.visibilityState === 'visible' && !$('#captains-view').hidden) void loadCaptains();
});
$('#captains-month').addEventListener('change', event => { captainsState.month = event.target.value; $('#captains-sync-status').textContent = ''; renderCaptains(); });
$('#captains-list').addEventListener('change', async event => {
  const select = event.target.closest('[data-captains-id]');
  if (!select || captainsState.busyId) return;
  const displayed = (captainsState.includeRecords ? captainsState.rawGuests : captainsState.guests).find(item => item.id === select.dataset.captainsId);
  const guest = captainsState.rawGuests.find(item => item.id === select.dataset.captainsId);
  if (!guest || !displayed || displayed.attendance === select.value) return;
  const previous = displayed.attendance;
  const owner = accountUserId;
  captainsState.controller?.abort();
  captainsState.requestId += 1;
  captainsState.loading = false;
  captainsState.busyId = guest.id;
  select.disabled = true;
  try {
    const saved = await captainsApi({ action: 'set_attendance', id: guest.id, status: select.value, expectedAttendance: guest.attendance, expectedAttendanceAt: guest.attendanceAt || '', expectedEventDate: guest.eventDate });
    if (accountUserId !== owner) return;
    guest.attendance = saved.status;
    guest.attendanceAt = saved.updatedAt;
    select.closest('.captains-row').dataset.attendance = select.value;
    toast('Attendance saved to the Captains Tracker.');
  } catch (error) {
    if (accountUserId !== owner) return;
    if ([401, 403].includes(error.status)) { showLogin('Communications admin access could not be verified. Sign in with an approved account.'); return; }
    select.value = previous;
    toast(error.message);
    $('#captains-error').textContent = error.message;
    $('#captains-error').hidden = false;
  } finally {
    captainsState.busyId = null;
    select.disabled = false;
    if (accountUserId === owner) void loadCaptains();
  }
});
$("#refresh-inquiries").addEventListener("click", () => loadInquiries(1));
$("#previous-inquiries").addEventListener("click", () => loadInquiries(inquiryState.page - 1));
$("#next-inquiries").addEventListener("click", () => loadInquiries(inquiryState.page + 1));
$('#exam-week-previous').addEventListener('click', () => { examCalendarState.week = addDays(examCalendarState.week,-7); void loadExamCalendar(); });
$('#exam-week-next').addEventListener('click', () => { examCalendarState.week = addDays(examCalendarState.week,7); void loadExamCalendar(); });
$('#exam-week-today').addEventListener('click', () => { examCalendarState.week = mondayOf(); void loadExamCalendar(); });
$('#exam-week-grid').addEventListener('click', event => { const button = event.target.closest('[data-exam-person]'); if (button) openLicensingPerson(examCalendarState.exams.find(person => person.id === button.dataset.examPerson)); });
$('#license-exam-date').addEventListener('change', event => { if (!event.target.value) $('#license-exam-time').value = ''; });
$('#licensing-settings').addEventListener('click', () => { lockCalendarSettings(); $('#licensing-settings-dialog').showModal(); });
$('#licensing-settings-dialog').addEventListener('close', lockCalendarSettings);
$('#licensing-learning').addEventListener('click', () => { $('#licensing-learning-dialog').showModal(); void loadLearningProgress(); });
$('#licensing-learning-dialog').addEventListener('close', () => { clearTimeout(learningProgressTimer); learningProgressState.controller?.abort(); learningProgressState.requestId += 1; learningProgressState.loading = false; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('#licensing-learning-dialog').open) void loadLearningProgress(learningProgressState.page, true); });
$('#previous-learning-progress').addEventListener('click', () => loadLearningProgress(learningProgressState.page - 1));
$('#next-learning-progress').addEventListener('click', () => loadLearningProgress(learningProgressState.page + 1));
$('#calendar-settings-lock').addEventListener('click', lockCalendarSettings);
$('#calendar-unlock-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true;
  $('#calendar-settings-status').textContent = 'Checking password…';
  try { const payload = await licensingCalendarRequest('/api/licensing-calendar-settings', { action: 'unlock', password: $('#calendar-unlock-password').value }); calendarUnlock = payload.unlock; $('#calendar-unlock-password').value = ''; await showCalendarConnection(); $('#calendar-settings-status').textContent = ''; }
  catch (error) { lockCalendarSettings(); $('#calendar-settings-status').textContent = error.message; }
  finally { button.disabled = false; }
});
$('#calendar-copy-link').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#calendar-feed-url').value); $('#calendar-settings-status').textContent = 'Private link copied.'; } catch { $('#calendar-feed-url').select(); $('#calendar-settings-status').textContent = 'Select and copy the private link.'; } });
$('#calendar-reset-link').addEventListener('click', async () => { if (!confirm('Reset the private link? Existing Google subscriptions will stop updating until the new link is added.')) return; try { await showCalendarConnection('rotate'); $('#calendar-settings-status').textContent = 'Link reset. Add the new link in Google Calendar.'; } catch (error) { $('#calendar-settings-status').textContent = error.message; } });
$("#refresh-licensing").addEventListener("click", () => { void loadLicensing(1); void loadExamCalendar(); });
$("#email-licensing-report").addEventListener("click", async event => {
  const actor = accountUserId, button = event.currentTarget;
  if (!actor || button.disabled || licensingState.preview) return;
  button.disabled = true;
  $("#licensing-report-status").textContent = 'Sending this month’s incomplete licensing progress to Simi…';
  try {
    const result = await licensingCalendarRequest('/api/admin/licensing-report', { action: 'send' });
    if (accountUserId !== actor) return;
    $("#licensing-report-status").textContent = ['sent','already_sent'].includes(result.status)
      ? 'Report accepted by AMG’s email provider for Simi. Delivery is checked separately. Daily updates run at 9 AM Eastern.'
      : 'The send result is uncertain. The original report reference is retained; checking again will not send a duplicate.';
  } catch (error) { if (accountUserId === actor) $("#licensing-report-status").textContent = error.message; }
  finally { button.disabled = false; }
});
$("#previous-licensing").addEventListener("click", () => loadLicensing(licensingState.page - 1));
$("#next-licensing").addEventListener("click", () => loadLicensing(licensingState.page + 1));
$("#add-license-person").addEventListener("click", () => openLicensingPerson());
let licensingSearchTimer;
$("#licensing-search").addEventListener("input", (event) => { clearTimeout(licensingSearchTimer); licensingSearchTimer = setTimeout(() => { licensingState.query = event.target.value.trim(); void loadLicensing(1); }, 250); });
$("#licensing-metrics").addEventListener('click', (event) => {
  const button = event.target.closest('[data-license-category]');
  if (!button || licensingState.loading) return;
  licensingState.category = button.dataset.licenseCategory;
  void loadLicensing(1);
});
$("#licensing-filter").addEventListener("change", (event) => { licensingState.status = event.target.value; void loadLicensing(1); });
$("#license-exam-status").addEventListener("change", (event) => {
  const slider = $("#license-stage-editor");
  if (event.target.value === 'passed' && Number(slider.value) < 3) slider.value = '3';
  else if (event.target.value !== 'passed' && Number(slider.value) >= 3) slider.value = ['scheduled', 'rescheduled', 'failed'].includes(event.target.value) ? '2' : '1';
  else if (['scheduled', 'rescheduled', 'failed'].includes(event.target.value)) slider.value = '2';
  else if (event.target.value === 'studying') slider.value = '1';
  updateLicensingSlider(slider);
});
$("#license-steps").addEventListener("input", (event) => {
  if (!event.target.matches('[data-stage-editor]')) return;
  updateLicensingSlider(event.target);
  const stage = Number(event.target.value);
  $("#license-exam-status").value = stage >= 3 ? 'passed' : stage === 2 ? 'scheduled' : 'studying';
});
$("#licensing-person-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('[type="submit"]');
  button.disabled = true;
  $("#licensing-person-error").textContent = "";
  try {
    await licensingApi({ action: "save_person", id: $("#licensing-person-id").value || null, expectedVersion: Number($("#licensing-person-version").value) || null,
      name: $("#license-name").value, email: $("#license-email").value, phone: $("#license-phone").value,
      recruiter: $("#license-recruiter").value, recruiterPhone: $("#license-recruiter-phone").value, state: $("#license-state").value, track: $("#license-track").value,
      examStatus: $("#license-exam-status").value, examDate: $("#license-exam-date").value, examTime: $("#license-exam-time").value,
      followUpDate: $("#license-follow-up").value, firstCheckDate: $("#license-first-check").value,
      nextAction: $("#license-next-action").value, blocker: $("#license-blocker").value,
      completedSteps: selectedStepsForStage(Number($("#license-stage-editor").value)) });
    $("#licensing-person-dialog").close();
    await loadLicensing(1);
    void loadExamCalendar();
    toast("Licensing progress saved.");
  } catch (reason) { $("#licensing-person-error").textContent = reason.message; } finally { button.disabled = false; }
});
$("#licensing-list").addEventListener("input", (event) => {
  if (event.target.matches('[data-license-stage]')) updateLicensingSlider(event.target);
});
$("#licensing-list").addEventListener("change", async (event) => {
  const input = event.target.closest('[data-license-stage]');
  if (!input) return;
  const person = licensingState.people.find(item => item.id === input.dataset.licenseStage);
  if (!person) return;
  const box = input.closest('.licensing-slider');
  input.disabled = true;
  box.querySelector('[role="status"]').textContent = 'Saving…';
  try {
    const payload = await licensingApi({ action: "set_stage", id: person.id, expectedVersion: person.version, stage: Number(input.value) });
    const updated = payload.person;
    const oldMembership = licensingMembership(person), newMembership = licensingMembership(updated);
    for (const [key, category] of [['unlicensed', 'unlicensed'], ['licensed', 'licensed'], ['eoCompleted', 'eo_completed'], ['appointed', 'appointed'], ['followUpsDue', 'follow_ups_due']]) licensingState[key] += Number(newMembership[category]) - Number(oldMembership[category]);
    if (oldMembership[licensingState.category] && !newMembership[licensingState.category]) licensingState.total -= 1;
    licensingState.people = licensingState.people.map(item => item.id === person.id ? updated : item).filter(item => licensingMembership(item)[licensingState.category]);
    renderLicensing();
    const saved = document.getElementById(`license-stage-${person.id}`);
    if (!saved) { toast('Saved. This person moved out of the current filter.'); return; }
    saved.closest('.licensing-slider').querySelector('[role="status"]').textContent = 'Saved. Earlier steps are marked complete.';
    saved.focus({ preventScroll: true });
  } catch (reason) {
    const progress = licensingProgress(person);
    input.value = String(progress.current < 0 ? 6 : progress.current + 1);
    updateLicensingSlider(input);
    input.disabled = false;
    box.querySelector('[role="status"]').textContent = reason.message || 'Could not save. Try again.';
    toast(reason.message || 'Could not update step.');
  }
});
$("#licensing-delete-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!licensingDeletePerson) return;
  const person = licensingDeletePerson;
  const button = $("#licensing-delete-confirm");
  if (button.disabled) return;
  button.disabled = true; button.textContent = "Deleting…";
  $("#licensing-delete-error").textContent = "";
  try {
    const result = await licensingApi({ action: "delete_person", id: person.id, expectedVersion: person.version, confirmDelete: true });
    if (result.deleted !== true || result.id !== person.id) throw new Error("Deletion was not confirmed. Refresh to check this person's status.");
    $("#licensing-delete-dialog").close();
    licensingDeletePerson = null;
    await loadLicensing(licensingState.page);
    if (!licensingState.people.length && licensingState.page > 1) await loadLicensing(licensingState.page - 1);
    void loadExamCalendar();
    toast("Person, licensing records, and learning history deleted.");
  } catch (reason) { $("#licensing-delete-error").textContent = reason.message || "Could not delete this person. Try again."; }
  finally { button.disabled = false; button.textContent = "Delete person & records"; }
});
$("#licensing-delete-dialog").addEventListener("close", () => { licensingDeletePerson = null; });
$("#licensing-list").addEventListener("click", (event) => {
  const remove = event.target.closest('[data-license-delete]');
  if (remove) {
    const person = licensingState.people.find(item => item.id === remove.dataset.licenseDelete);
    if (!person || licensingState.preview) return;
    licensingDeletePerson = { ...person };
    $("#licensing-delete-name").textContent = person.name;
    $("#licensing-delete-email").textContent = person.email || "No email on file";
    $("#licensing-delete-error").textContent = "";
    $("#licensing-delete-dialog").showModal();
    $("#licensing-delete-dialog [data-close]").focus();
    return;
  }
  const edit = event.target.closest('[data-license-edit]');
  if (edit) { openLicensingPerson(licensingState.people.find((person) => person.id === edit.dataset.licenseEdit)); return; }

});
$("#licensing-activity-list").addEventListener("click", (event) => {
  const button = event.target.closest('[data-license-learner]');
  if (!button) return;
  try { const learner = JSON.parse(decodeURIComponent(button.dataset.licenseLearner)); $('#licensing-learning-dialog').close(); openLicensingPerson(learner); } catch { toast("Could not open learner."); }
});
$("#new-message").addEventListener("click", () => openComposer());
$("#group-new-message").addEventListener("click", composeSelectedGroup);
$("#add-contact").addEventListener("click", () => openContact());
$("#contact-sort").addEventListener("change", renderContacts);
$("#contact-search").addEventListener("input", (event) => { state.search = event.target.value; renderContacts(); });
$("#contact-consent").addEventListener("change", updateManualOptInConfirmation);
$("#target-type").addEventListener("change", (event) => {
  $("#personalize-name").checked = false;
  targetOptions(event.target.value);
});
$("#target-id").addEventListener("change", updateRecipientNote);
$("#personalize-name").addEventListener("change", updateRecipientNote);
$("#message-body").addEventListener("input", (event) => { $("#char-count").textContent = `${event.target.value.length} / 1600`; });
$("#save-draft").addEventListener("click", () => saveMessage("draft"));
$("#send-now").addEventListener("click", openSendNowConfirmation);
$("#composer-form").addEventListener("submit", (event) => { event.preventDefault(); openScheduleSaveConfirmation("message"); });
$("#send-now-form").addEventListener("submit", sendMessageNow);
$("#recurring-form").addEventListener("submit", (event) => { event.preventDefault(); openScheduleSaveConfirmation("recurring"); });
$("#schedule-save-form").addEventListener("submit", confirmScheduleSave);
$("#schedule-save-dialog").addEventListener("close", () => { state.pendingScheduleSave = null; });
document.querySelectorAll("[data-toggle-channel]").forEach((button) =>
  button.addEventListener("click", () => openDispatchConfirmation(button.dataset.toggleChannel)));
$("#delivery-control-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const change = state.pendingDispatchChange;
  if (change) setDispatchChannel(change.channel, change.enabled);
});
$("#delivery-control-dialog").addEventListener("close", () => {
  if (!state.dispatchBusy) state.pendingDispatchChange = null;
});
$("#prev-week").addEventListener("click", () => { state.week = new Date(state.week.getFullYear(), state.week.getMonth(), state.week.getDate() - 7); renderCalendar(); });
$("#next-week").addEventListener("click", () => { state.week = new Date(state.week.getFullYear(), state.week.getMonth(), state.week.getDate() + 7); renderCalendar(); });
$("#today").addEventListener("click", () => { state.week = new Date(); renderCalendar(); });
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => $(`#${button.dataset.close}`).close()));
$("#admin-invite-form").addEventListener("submit", createAdminInvitation);

$("#contact-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.contactBusy) return;
  const form = event.currentTarget;
  const error = $("#contact-error");
  const submit = event.submitter;
  error.textContent = "";
  state.contactBusy = true;
  form.setAttribute("aria-busy", "true");
  if (submit) submit.disabled = true;
  try {
    const previous = state.contacts.find((item) => item.id === $("#contact-id").value);
    const result = await api({
      action: "save_contact", id: $("#contact-id").value || null,
      expectedUpdatedAt: state.contactEditVersion,
      fullName: $("#contact-name").value, phone: $("#contact-phone").value,
      consentStatus: $("#contact-consent").value,
      consentConfirmed: $("#manual-opt-in-confirmed").checked,
      consentEvidence: $("#consent-evidence").value, timezone: $("#contact-timezone").value,
    });
    const contactId = result.id;
    for (const group of state.groups) {
      const isMember = Boolean($(`#contact-groups input[value="${group.id}"]`)?.checked);
      const wasMember = previous?.group_ids?.includes(group.id) || false;
      if (isMember !== wasMember) await api({ action: "set_membership", contactId, groupId: group.id, isMember });
    }
    $("#contact-dialog").close();
    await load();
    toast("Contact saved.");
  } catch (reason) {
    error.textContent = reason.message;
    error.focus();
  } finally {
    state.contactBusy = false;
    form.removeAttribute("aria-busy");
    if (submit) submit.disabled = false;
  }
});

const guestChatUI = mountGuestChat({
  owner: () => accountUserId,
  guestById: id => captainsState.rawGuests.find(guest => guest.id === id) || captainsState.guests.find(guest => guest.id === id),
  ready: () => Boolean(state.dispatch_control?.individual_enabled && state.storage_verified && state.transport?.verified && state.transport?.enabled && !state.transport?.emergency_disabled),
  send: body => api(body),
  read: async (params, signal) => {
    const { data, error } = await authClient.auth.getSession();
    if (error || !data.session?.access_token) throw Object.assign(new Error("Sign in again to read guest conversations."), { status: 401 });
    const response = await fetch(`/api/admin/guest-conversation?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${data.session.access_token}` }, cache: 'no-store', signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(payload.error || 'Guest conversation could not load.'), { status: response.status });
    return payload;
  },
  manageContact: async data => {
    const actor = accountUserId;
    await load();
    if (actor !== accountUserId || !$('#guest-chat-dialog').open || guestChatUI.state.guest?.id !== data.guest.id) return;
    openContact(data.contact?.id || null);
    $('#contact-phone').value = data.guest.phone;
    $('#contact-phone').readOnly = true;
    if (!data.contact) {
      $('#contact-name').value = data.guest.name;
      $('#contact-consent').value = 'pending';
      $('#consent-evidence').value = '';
      updateManualOptInConfirmation();
    }
  },
});
$('#contact-dialog').addEventListener('close', () => {
  $('#contact-phone').readOnly = false;
  if ($('#guest-chat-dialog').open) void guestChatUI.reload();
});

async function init() {
  const previewParams = new URLSearchParams(location.search);
  const localPreview = ["127.0.0.1", "localhost"].includes(location.hostname) && previewParams.has("preview");
  if (localPreview) {
    const previewMode = previewParams.get("preview");
    if (previewMode === "loading") { showStartup(); return; }
    if (previewMode === "verification-error") { showStartupError("The secure session could not be verified. Retry verification or return to sign in."); return; }
    if (previewMode === "login") { showLogin("Your session expired. Sign in again."); return; }
    $("#startup-view").hidden = true;
    $("#auth-view").hidden = true;
    $("#app").hidden = false;
    Object.assign(state, {
      contacts: [{ id: "preview-contact", full_name: "Test Contact", phone: "+12025550123", consent_status: "opted_in", timezone, group_ids: ["00000000-0000-4000-8000-000000000000"] }],
      groups: ["Marketing Directors", "AMG Hierarchy", "AMG Baseshop"].map((name, index) => ({ id: `00000000-0000-4000-8000-00000000000${index}`, name, member_count: index === 0 ? 1 : 0, eligible_count: index === 0 ? 1 : 0 })),
      messages: [{ id: "preview-scheduled", body: "Synthetic scheduled preview.", target_type: "individual", target_id: "preview-contact", target_name: "Test Contact", status: "scheduled", scheduled_for: "2026-11-03T14:30:00.000Z", timezone: "America/New_York", updated_at: "2026-11-03T12:00:00.000Z", recipient_count: 1, created_at: "2026-11-03T12:00:00.000Z" }],
      recurring_reminders: [
        { id: "preview-book", name: "AMG Book Club", body: "Good morning, AMG! It’s time for AMG Book Club.", target_group_id: null, target_group_name: null, zoom_url: null, meeting_url_required: true, timezone: "America/New_York", local_time: "09:00:00", weekdays: [2, 3, 4, 5], start_date: "2026-10-01", status: "draft", idempotency_key: "00000000-0000-4000-8000-000000000010" },
        { id: "preview-thursday", name: "BOM Thursday Reminder", body: "Good morning, AMG! Tonight’s BOM starts at 7 PM.", target_group_id: null, target_group_name: null, zoom_url: null, meeting_url_required: false, timezone: "America/New_York", local_time: "11:00:00", weekdays: [4], start_date: "2026-10-01", status: "draft", idempotency_key: "00000000-0000-4000-8000-000000000011" },
        { id: "preview-friday", name: "BOM Saturday Reminder", body: "Good evening, AMG! Tomorrow’s BOM starts at 9 AM.", target_group_id: null, target_group_name: null, zoom_url: null, meeting_url_required: false, timezone: "America/New_York", local_time: "21:00:00", weekdays: [5], start_date: "2026-10-01", status: "draft", idempotency_key: "00000000-0000-4000-8000-000000000012" },
      ],
      transport: { provider: "Quo", configured: true, verified: true,
        enabled: previewParams.has("individual-on") || previewParams.has("scheduled-on"), emergency_disabled: false },
      storage_verified: !previewParams.has("storage-off"),
      dispatch_control: {
        individual_enabled: previewParams.has("individual-on"),
        scheduled_enabled: previewParams.has("scheduled-on"),
        version: 1, changed_at: null, changed_by: null, audit: [],
      },
      admin_invitations: [],
    });
    if (previewMode === "contacts") {
      state.contacts = [
        { id: "preview-a", phone: "+12025550123", created_at: "2026-11-10T12:00:00Z", consent_status: "pending" },
        { id: "preview-b", phone: "+12025550124", created_at: "2026-11-01T12:00:00Z", consent_status: "opted_out" },
        { id: "preview-c", phone: "+12025550125", created_at: null, consent_status: "pending" },
      ];
      state.sidebar_names = { "preview-a": "Ana Young", "preview-b": "Zia Alvarez" };
    }
    render();
    if (previewMode === "inquiries" || previewMode === "inquiries-empty" || previewMode === "inquiries-error") {
      Object.assign(inquiryState, {
        preview: true, total: previewMode === "inquiries" ? 1 : 0,
        records: previewMode === "inquiries" ? [{ id: "preview-inquiry", full_name: "Jordan Sample", email: "jordan@example.com", phone: "+12025550123", interest: "Retirement Planning", message: "I would like to learn more about retirement planning.\nPlease contact me in the afternoon to discuss next steps.", created_at: "2026-11-04T14:30:00.000Z" }] : [],
        error: previewMode === "inquiries-error" ? "Unable to load inquiries. Try refreshing again." : "",
      });
      showAdminView("inquiries");
    } else if (previewMode === "licensing") {
      Object.assign(licensingState, { preview: true, total: 0, people: [], learners: [] });
      showAdminView("licensing");
    }
    return;
  }
  try {
    showStartup();
    const response = await fetch("/api/admin/config", { headers: { accept: "application/json" } });
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || "CRM backend is not configured.");
    const inApp = isAmgAppHost(window.location.hostname) && window.location.pathname.startsWith('/communications/');
    document.body.classList.toggle('embedded-in-app', inApp);
    authClient = inApp ? createBrowserClient(config.url, config.key) : createClient(config.url, config.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    authClient.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") { renderAccountProfile(null); resetInquiries(); resetLicensing(); showLogin(); } });
    $("#login-submit").disabled = false;
    await verifyAdminSession();
    const view = new URL(window.location.href).searchParams.get('view');
    if (inApp && accountUserId && ['communications','captains','inquiries','licensing'].includes(view)) showAdminView(view);
  } catch (error) {
    showStartupError(error.message || "AMG could not start secure verification. Retry when your connection is ready.");
  }
}

init();
$('#toggle-mobile-contacts')?.addEventListener('click', () => {
  const open = $('.sidebar').classList.toggle('contacts-open');
  $('#toggle-mobile-contacts').setAttribute('aria-expanded', String(open));
});
