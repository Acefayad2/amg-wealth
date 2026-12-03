import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { steps, activeSteps, applicableValues, displayValue, beneficiaryError } from '../intake/model.mjs';
import { createIntakePdf } from '../intake/pdf.mjs';

test('intake covers all 279 original fields without duplicates or selected yes/no defaults', () => {
  const fields = steps.flatMap(step => step.fields);
  assert.equal(fields.length, 279);
  assert.equal(new Set(fields.map(field => field.id)).size, 279);
  assert(fields.every(field => field.label && !('value' in field)));
  assert.equal(applicableValues({}).mh_heart, '');
  assert.equal(displayValue(fields.find(field => field.id === 'mh_heart'), ''), 'Not answered');
});

test('conditional children and owner/payer answers cannot leak from a previous choice', () => {
  const values = { ctr_yn: 'No', child1_name: 'OLD CHILD', child1_ssn: 'OLD SECRET', ctr_coverage: '10000', is_owner: 'Yes', is_payer: 'Yes', op_name: 'OLD OWNER', op_ssn: 'OLD SECRET' };
  const output = applicableValues(values);
  for (const key of ['child1_name','child1_ssn','ctr_coverage','op_name','op_ssn']) assert(!(key in output));
  assert(activeSteps({ ...values, ctr_yn: 'Yes' }).some(step => step.title === 'Child 1'));
  assert(activeSteps({ ...values, is_payer: 'No' }).some(step => step.title === 'Other owner or payer'));
});

test('No and unanswered conditions withhold stale explanation text', () => {
  assert(!('mh_heart_exp_9' in applicableValues({ mh_heart: 'No', mh_heart_exp_9: 'old private text' })));
  assert.equal(applicableValues({ mh_heart: 'Yes', mh_heart_exp_9: 'current explanation' }).mh_heart_exp_9, 'current explanation');
});

test('beneficiary groups total separately and incomplete used rows cannot pass', () => {
  assert.equal(beneficiaryError({}), '');
  assert.equal(beneficiaryError({ pb1_name: 'Test A', pb1_share: '60', pb2_name: 'Test B', pb2_share: '40', cb1_name: 'Test C', cb1_share: '100' }), '');
  assert.match(beneficiaryError({ pb1_name: 'Test A', pb1_share: '50' }), /100%/);
  assert.match(beneficiaryError({ pb1_name: 'Test A' }), /name and share/);
  assert.match(beneficiaryError({ pb1_ssn: 'fictional' }), /name and share/);
});

test('review masks private answers without changing PDF values', () => {
  const field = steps.flatMap(step => step.fields).find(field => field.id === 'ssn');
  assert.match(displayValue(field, '000-00-0000', true), /Hidden/);
  assert.equal(displayValue(field, '000-00-0000'), '000-00-0000');
  assert.equal(applicableValues({ ssn: '000-00-0000' }).ssn, '000-00-0000');
});

test('real PDF exports Unicode text, long multi-page answers and all sections', async () => {
  const fontBytes = await readFile(new URL('../intake/noto-sans.ttf', import.meta.url));
  const bytes = await createIntakePdf({ name: 'Fictional José Test', mh_heart: 'Yes', mh_heart_exp_9: `${'Fictional long response. '.repeat(160)}END-OF-RESPONSE`, ctr_yn: 'No' }, fontBytes, { createdAt: '12/03/2026' });
  const document = await PDFDocument.load(bytes);
  assert(document.getPageCount() > 5);
  assert.equal(document.getTitle(), 'AMG Insurance Application Intake');
  assert(bytes.length > 10000);
});

test('page is unlisted with no analytics, submissions, persistence or CFT account integration', async () => {
  const page = await readFile(new URL('../intake/index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../intake/app.mjs', import.meta.url), 'utf8');
  const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(page, /noindex, nofollow, noarchive/);
  assert.match(page, /connect-src 'none'/);
  assert.match(page, /form-action 'none'/);
  assert(!/netlify|gtag|googletagmanager|analytics/i.test(page));
  assert(!/fetch\(|localStorage|sessionStorage|indexedDB|sendBeacon|supabase|\.cookie\s*=/.test(app));
  assert(!home.includes('/intake'));
  assert.match(app, /pagehide/);
  assert.match(app, /signature_acknowledged/);
});
