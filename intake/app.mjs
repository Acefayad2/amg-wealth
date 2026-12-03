import { activeSteps, applicableValues, displayValue, explanationParent, beneficiaryError, choiceGroups } from './model.mjs';

const $ = id => document.getElementById(id);
const form = $('intake-form'), fields = $('fields'), review = $('review');
let values = {}, current = 0, reviewing = false, editing = false, started = false, dirty = false, busy = false, downloadUrl;
const arrow = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
function error(message = '') { $('error').textContent = message; $('error').hidden = !message; }
function updateProgress() {
  const all = activeSteps(values);
  $('step-count').textContent = reviewing ? 'Review & download' : `Step ${current + 1} of ${all.length}`;
  $('progress').max = all.length;
  $('progress').value = reviewing ? all.length : current;
}
function updateConditions() {
  for (const node of fields.querySelectorAll('[data-parent]')) node.hidden = values[node.dataset.parent] !== 'Yes';
  updateProgress();
}
function setAnswer(id, value) {
  values[id] = value;
  if (id === 'client_signature') values.signature_acknowledged = false;
  dirty = true;
  error();
  $('status').replaceChildren();
}
function options(items, label, groupName, exclusive = false, yesno = false) {
  const group = element('fieldset', 'options');
  group.append(element('legend', '', label));
  const grid = element('div', 'option-grid');
  for (const field of items) {
    const option = element('label', 'option');
    const input = element('input');
    input.type = exclusive || yesno ? 'radio' : 'checkbox';
    input.name = groupName;
    input.value = field.id;
    input.checked = yesno ? values[groupName] === field.id : values[field.id] === true;
    input.autocomplete = 'off';
    input.addEventListener('change', () => {
      if (yesno) setAnswer(groupName, field.id);
      else {
        if (exclusive) for (const item of items) values[item.id] = false;
        setAnswer(field.id, input.checked);
      }
      updateConditions();
    });
    option.append(input, element('span', '', field.label));
    grid.append(option);
  }
  group.append(grid);
  return group;
}
function inputFor(field, step) {
  if (field.type === 'yesno') return options([{ id: 'Yes', label: 'Yes' }, { id: 'No', label: 'No' }], field.label, field.id, true, true);
  const label = element('label', 'field');
  label.append(element('span', '', field.label));
  const input = element(field.type === 'textarea' ? 'textarea' : 'input');
  input.name = field.id;
  input.id = `answer-${field.id}`;
  if (field.type !== 'textarea') input.type = field.type === 'private' ? 'password' : field.type;
  input.autocomplete = 'off';
  input.setAttribute('data-1p-ignore', '');
  input.setAttribute('data-lpignore', 'true');
  if (['private', 'number'].includes(field.type)) input.inputMode = 'numeric';
  if (field.type === 'number') { input.min = '0'; input.step = field.id.endsWith('_share') ? '0.01' : '1'; if (field.id.endsWith('_share')) input.max = '100'; }
  input.maxLength = field.type === 'textarea' ? 4000 : 300;
  input.value = values[field.id] || '';
  if (field.type === 'textarea') input.rows = 4;
  input.addEventListener('input', () => {
    setAnswer(field.id, input.value);
    if (field.id === 'client_signature') {
      const acknowledgement = fields.querySelector('[name=signature_acknowledged]');
      if (acknowledgement) acknowledgement.checked = false;
    }
  });
  if (field.type === 'private') {
    const wrap = element('span', 'private-wrap');
    const show = element('button', 'show-value', 'Show');
    show.type = 'button';
    show.setAttribute('aria-label', `Show ${field.label.toLowerCase()}`);
    show.setAttribute('aria-pressed', 'false');
    show.addEventListener('click', event => {
      event.preventDefault();
      const visible = input.type === 'password'; input.type = visible ? 'text' : 'password';
      show.textContent = visible ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', String(visible));
      show.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} ${field.label.toLowerCase()}`);
    });
    wrap.append(input, show); label.append(wrap);
  } else label.append(input);
  const parent = explanationParent(field, step) || (field.id === 'ctr_coverage' ? 'ctr_yn' : null);
  if (parent) { label.dataset.parent = parent; label.hidden = values[parent] !== 'Yes'; }
  return label;
}
function renderFields(step) {
  fields.replaceChildren();
  const grouped = new Set();
  for (const field of step.fields) {
    const choice = choiceGroups.find(group => group.ids.includes(field.id));
    if (choice) {
      if (grouped.has(choice)) continue;
      grouped.add(choice);
      fields.append(options(step.fields.filter(item => choice.ids.includes(item.id)), choice.label, choice.ids[0], choice.exclusive));
    } else fields.append(inputFor(field, step));
  }
  if (step.group === 'Declaration') {
    const label = element('label', 'signature-consent');
    const input = element('input'); input.type = 'checkbox'; input.name = 'signature_acknowledged'; input.checked = !!values.signature_acknowledged;
    input.addEventListener('change', () => { setAnswer('signature_acknowledged', input.checked); });
    label.append(input, element('span', '', 'I have read the declaration above and am adding my typed name to this intake intentionally.'));
    fields.append(label);
  }
}
function renderReview() {
  review.replaceChildren();
  const applicable = applicableValues(values), all = activeSteps(values);
  const answered = Object.entries(applicable).filter(([, value]) => value !== '' && value !== false).length;
  review.append(element('p', 'review-note', `${answered} ${answered === 1 ? 'answer' : 'answers'} entered. Open a section to review or edit. Unanswered fields stay blank in meaning: they are marked “Not answered” in your PDF and are never assumed to mean “No”.`));
  const groups = new Map();
  for (const [index, step] of all.entries()) {
    if (!groups.has(step.group)) groups.set(step.group, []);
    groups.get(step.group).push({ step, index });
  }
  for (const [group, entries] of groups) {
    const detail = element('details', 'review-section');
    const summary = element('summary');
    const caption = element('span', '', group);
    const count = entries.flatMap(({ step }) => step.fields).filter(field => applicable[field.id] !== '' && applicable[field.id] !== false && applicable[field.id] !== undefined).length;
    caption.append(element('small', '', `${count} ${count === 1 ? 'answer' : 'answers'}`));
    summary.append(caption); detail.append(summary);
    for (const { step, index } of entries) {
      const section = element('section', 'review-step');
      section.append(element('h2', '', step.title));
      const list = element('dl', 'review-values');
      for (const field of step.fields) {
        if (!(field.id in applicable)) continue;
        const row = element('div');
        row.append(element('dt', '', field.label), element('dd', '', displayValue(field, applicable[field.id], true)));
        list.append(row);
      }
      section.append(list);
      const edit = element('button', 'edit-step', 'Edit this step'); edit.type = 'button';
      edit.setAttribute('aria-label', `Edit ${step.title}`);
      edit.addEventListener('click', () => { current = index; reviewing = false; editing = true; render(); });
      section.append(edit); detail.append(section);
    }
    review.append(detail);
  }
  const reset = element('button', 'restart', 'Clear all answers and start over'); reset.type = 'button';
  reset.addEventListener('click', () => { if (window.confirm('Clear every answer from this page? Download a PDF first if you want to keep a copy.')) resetForm(); });
  review.append(reset);
}
function render(focus = true) {
  const all = activeSteps(values), step = all[current];
  fields.hidden = reviewing; review.hidden = !reviewing;
  $('step-group').textContent = reviewing ? 'Your intake' : step.group;
  $('step-title').textContent = reviewing ? 'Does everything look right?' : step.title;
  $('step-description').textContent = reviewing ? 'Download a PDF copy to this device. Nothing will be submitted to AMG, emailed, or added to a CFT account. Keep the downloaded file private.' : step.description;
  $('continue').innerHTML = `${reviewing ? 'Download PDF' : editing ? 'Save & review' : current === all.length - 1 ? 'Review answers' : 'Continue'} ${arrow}`;
  $('back').hidden = current === 0 && !reviewing && !editing;
  $('review-shortcut').hidden = reviewing || editing;
  $('reassurance').textContent = reviewing ? 'Your PDF may contain SSNs, bank details, and health history.' : 'Your progress is kept only while this page stays open.';
  if (reviewing) renderReview(); else renderFields(step);
  error(); updateProgress();
  if (focus) { $('step-title').focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }
}
function resetForm() {
  values = {}; current = 0; reviewing = false; editing = false; dirty = false; started = false;
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = undefined;
  fields.replaceChildren(); review.replaceChildren(); form.reset();
  form.hidden = true; $('welcome').hidden = false; $('step-count').textContent = '';
  $('step-title').textContent = 'Your insurance intake, one step at a time.';
  $('step-description').textContent = 'Complete the same information as your paper intake, then download a PDF for your records and your agent.';
  $('step-group').textContent = 'Getting started'; $('progress').value = 0; $('status').replaceChildren(); error();
}
$('start').addEventListener('click', () => { started = true; $('welcome').hidden = true; form.hidden = false; render(); });
$('review-shortcut').addEventListener('click', () => { reviewing = true; editing = false; render(); });
$('back').addEventListener('click', () => {
  if (busy) return;
  if (editing) { editing = false; reviewing = true; }
  else if (reviewing) { reviewing = false; current = activeSteps(values).length - 1; }
  else current = Math.max(0, current - 1);
  render();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  if (!reviewing) {
    for (const input of fields.querySelectorAll('input,textarea')) {
      if (!input.closest('[hidden]') && !input.reportValidity()) return;
    }
    if (editing || current === activeSteps(values).length - 1) { reviewing = true; editing = false; }
    else current++;
    render(); return;
  }
  const shareError = beneficiaryError(values);
  if (shareError) { error(shareError); return; }
  if (String(values.client_signature || '').trim() && !values.signature_acknowledged) { error('Please return to Declaration and signature and acknowledge the declaration, or remove the typed signature to download an unsigned copy.'); return; }
  busy = true; $('continue').disabled = true; $('back').disabled = true;
  $('continue').textContent = 'Creating your PDF…'; error();
  try {
    const { downloadIntakePdf } = await import('./pdf-export.mjs');
    const bytes = await downloadIntakePdf(values);
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = element('a', 'save-link', 'Download your PDF again');
    link.href = downloadUrl; link.download = 'AMG-Insurance-Intake.pdf';
    $('status').replaceChildren(element('span', '', 'Your PDF is ready. If your device opens a preview, use Share or Save to Files to keep a copy. Nothing was submitted to AMG.'), element('br'), link);
    link.click(); dirty = false;
  } catch (cause) {
    error(cause instanceof Error && cause.message.startsWith('One of your answers') ? cause.message : 'We couldn’t create the PDF. Your answers are still here. Please try Download PDF again.');
  } finally {
    busy = false; $('continue').disabled = false; $('back').disabled = false; $('continue').innerHTML = `Download PDF ${arrow}`;
  }
});
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('pagehide', resetForm);
window.addEventListener('pageshow', event => { if (event.persisted) resetForm(); });
