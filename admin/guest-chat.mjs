export function createGuestChatSession({ read, send, owner, changed, uuid = () => crypto.randomUUID() }) {
  let generation = 0, actor = null, controller = null;
  let state = fresh();
  function fresh() { return { guest: null, data: null, messages: [], loading: false, sending: false, draft: '', key: null, uncertain: false, notice: '', error: '', cursors: null, hasMore: false }; }
  const emit = () => changed(state);
  const current = scope => scope === generation && actor === owner() && !!state.guest;
  const close = () => { generation++; controller?.abort(); state = fresh(); actor = null; emit(); };
  async function reload(older = false) {
    if (!state.guest || state.loading || state.sending) return;
    if (actor !== owner()) { close(); return; }
    const scope = generation; controller = new AbortController(); state.loading = true; state.error = ''; emit();
    try {
      const data = await read({ guest: state.guest.id, ...(older && state.cursors ? state.cursors : {}), ...(state.uncertain && state.key ? { requestKey: state.key } : {}) }, controller.signal);
      if (!current(scope)) return;
      if (data.guest?.id !== state.guest.id) throw Error('The conversation does not match this guest. Reopen guest info.');
      const messages = new Map(state.messages.map(m => [m.id, m]));
      for (const message of data.messages) messages.set(message.id, message);
      state.messages = [...messages.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      state.data = data;
      if (older || !state.cursors) { state.cursors = data.cursors; state.hasMore = data.hasMore; }
      if (state.uncertain && data.pendingSend && !data.pendingSend.uncertain) {
        state.notice = data.pendingSend.status === 'sent' ? 'Message accepted by Quo. Delivery status appears in the conversation.' : data.pendingSend.pending ? 'Message queued. No duplicate was sent.' : 'The send failed. Review the conversation before sending a new message.';
        if (data.pendingSend.status === 'sent' || data.pendingSend.pending) state.draft = '';
        state.uncertain = false; state.key = null;
      }
    } catch (error) { if (current(scope) && error.name !== 'AbortError') { if ([401, 403].includes(error.status)) { close(); return; } state.error = error.message || 'Conversation could not load.'; } }
    finally { if (current(scope)) { state.loading = false; emit(); } }
  }
  async function submit() {
    if (!state.guest || state.sending || state.loading || state.uncertain || !state.data?.canSend || !state.draft.trim()) return;
    if (actor !== owner()) { close(); return; }
    const scope = generation, targetId = state.data.contact.id, body = state.draft.trim();
    state.key ||= uuid(); state.sending = true; state.error = ''; state.notice = ''; emit();
    try {
      const result = await send({ action: 'send_message_now', messageId: null, targetType: 'individual', targetId, body, timezone: 'America/New_York', idempotencyKey: state.key, personalizeName: false });
      if (!current(scope)) return;
      if (!['queued', 'sent'].includes(result.status)) throw Error('The send result needs review. Check the conversation before sending again.');
      state.draft = ''; state.key = null;
      state.notice = result.status === 'queued' ? 'Text queued for AMG delivery. Its status will appear in the conversation.' : 'Text accepted by Quo. Delivery is not yet confirmed.';
    } catch (error) { if (current(scope)) { state.uncertain = true; state.error = `${error.message || 'The send could not be confirmed.'} Your draft is kept. Check send status before another send.`; } }
    finally { if (current(scope)) { state.sending = false; emit(); } }
    if (current(scope) && !state.uncertain) await reload();
  }
  return { get state() { return state; }, close, reload, submit,
    open(guest) { close(); actor = owner(); state.guest = { ...guest }; emit(); return reload(); },
    draft(value) { state.draft = value; emit(); },
  };
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function conversationMessages(messages) {
  const label = { sent: 'Sent · delivery not confirmed', delivered: 'Delivered', queued: 'Queued', sending: 'Sending', failed: 'Failed', undelivered: 'Undelivered', received: 'Received' };
  return messages.map(m => `<li class="guest-text ${m.direction === 'incoming' ? 'incoming' : 'outgoing'}"><span class="text-sender">${m.direction === 'incoming' ? 'Guest' : 'AMG'}</span><p>${escape(m.text || (m.attachments ? 'Attachment' : 'Empty message'))}</p>${m.attachments ? `<small>${m.attachments} attachment${m.attachments === 1 ? '' : 's'} · view in Quo</small>` : ''}<div><time datetime="${escape(m.createdAt)}">${escape(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(m.createdAt)))}</time><span>${escape(label[m.status] || 'Status pending')}</span></div></li>`).join('');
}

export function mountGuestChat({ read, send, owner, guestById, ready, manageContact }) {
  const $ = id => document.getElementById(id);
  const dialog = $('guest-chat-dialog'), list = $('guest-chat-messages');
  let shownMessages = '';
  const session = createGuestChatSession({ read, send, owner, changed(state) {
    const data = state.data;
    $('guest-chat-name').textContent = state.guest?.name || 'Guest conversation';
    $('guest-chat-details').textContent = state.guest ? `${state.guest.team} · ${state.guest.eventDate} · Invited by: ${state.guest.inviterName || "Not recorded"}` : '';
    $('guest-chat-route').textContent = data ? `Guest phone: ${data.guest.phone}${data.guest.email ? ` · Email: ${data.guest.email}` : ''} · Texting from AMG ${data.sender}` : state.guest ? 'Guest phone: not yet verified' : '';
    $('guest-chat-status').textContent = state.notice || (state.loading ? 'Loading the guest’s Quo conversation…' : data ? 'New replies refresh every 30 seconds while this is open.' : '');
    $('guest-chat-error').textContent = state.error;
    $('guest-chat-older').hidden = !state.hasMore;
    $('guest-chat-older').disabled = state.loading || state.sending;
    $('guest-chat-refresh').disabled = state.loading || state.sending;
    $('guest-chat-refresh').textContent = state.uncertain ? 'Check send status' : 'Refresh conversation';
    $('guest-chat-quo').hidden = !data?.quoUrl;
    if (data?.quoUrl) $('guest-chat-quo').href = data.quoUrl; else $('guest-chat-quo').removeAttribute('href');
    $('guest-chat-contact').hidden = !data || data.stopped;
    $('guest-chat-permission-note').textContent = !data ? '' : data.stopped ? 'This guest opted out. Sending is blocked.' : !data.canSend ? 'Record the guest’s texting permission in Texting settings before sending. Permission is never assumed from an invitation.' : !ready() ? 'AMG text delivery is currently unavailable. You can still read replies.' : 'Texts send from AMG’s number. Opt-out status is checked again before delivery.';
    const enabled = data?.canSend && ready() && !state.sending && !state.loading && !state.uncertain && !state.error;
    $('guest-chat-send').disabled = !enabled || !state.draft.trim();
    $('guest-chat-send').textContent = state.sending ? 'Sending…' : 'Send text';
    $('guest-chat-body').disabled = !data?.canSend || state.sending || state.uncertain;
    if ($('guest-chat-body').value !== state.draft) $('guest-chat-body').value = state.draft;
    list.setAttribute('aria-busy', String(state.loading));
    const html = conversationMessages(state.messages);
    if (html !== shownMessages) {
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      const previousHeight = list.scrollHeight, previousTop = list.scrollTop;
      list.innerHTML = html || '<li class="guest-chat-empty">No messages found for this guest yet.</li>';
      if (nearBottom || !shownMessages) list.scrollTop = list.scrollHeight;
      else list.scrollTop = previousTop + Math.max(0, list.scrollHeight - previousHeight);
      shownMessages = html;
    }
    if (!state.guest) { list.replaceChildren(); shownMessages = ''; }
  } });
  document.getElementById('captains-list').addEventListener('click', event => {
    const button = event.target.closest('[data-guest-info]');
    if (!button) return;
    const guest = guestById(button.dataset.guestInfo); if (!guest) return;
    if (!dialog.open) dialog.showModal();
    void session.open(guest);
  });
  dialog.addEventListener('close', () => session.close());
  $('guest-chat-body').addEventListener('input', event => session.draft(event.target.value));
  $('guest-chat-form').addEventListener('submit', event => { event.preventDefault(); if (ready()) void session.submit(); });
  $('guest-chat-refresh').addEventListener('click', () => session.reload());
  $('guest-chat-older').addEventListener('click', () => session.reload(true));
  $('guest-chat-contact').addEventListener('click', () => { if (session.state.data) void manageContact(session.state.data); });
  setInterval(() => { if (dialog.open && document.visibilityState === 'visible' && !session.state.uncertain) void session.reload(); }, 30000);
  return session;
}
