import schema from './schema.json' with { type: 'json' };

export const steps = schema;
export const declaration = 'I hereby give consent to my agent to E-Sign the application on my behalf. I also agree that all the information stated above is truthful and to the best of my knowledge. I understand that any misrepresentation may result in denial of claims or cancellation of coverage.';

export const choiceGroups = [
  { label: 'Account type', ids: ['acct_checking', 'acct_savings'], exclusive: true },
  { label: 'Marital status', ids: ['ms_single', 'ms_married', 'ms_widowed', 'ms_divorced'], exclusive: true },
  { label: 'Employment status', ids: ['emp_employed', 'emp_unemployed', 'emp_retired', 'emp_self_employed', 'emp_military', 'emp_student'] },
  { label: 'Policy type', ids: ['ptype_term', 'ptype_iul', 'ptype_whole_life', 'ptype_other'], exclusive: true },
  { label: 'Employment status', ids: ['op_emp_employed', 'op_emp_unemployed', 'op_emp_retired', 'op_emp_self_employed', 'op_emp_military', 'op_emp_student'] },
];

export function activeSteps(values = {}) {
  return steps.filter(step => !step.when || (step.when.ownerPayer
    ? values.is_owner !== 'Yes' || values.is_payer !== 'Yes'
    : values[step.when.field] === step.when.equals));
}

export function explanationParent(field, step) {
  if (!field.id.includes('_exp_')) return null;
  return step.fields.find(item => item.id === field.id.split('_exp_')[0])?.id || null;
}

export function applicableValues(values = {}) {
  const output = {};
  for (const step of activeSteps(values)) {
    for (const field of step.fields) {
      const parent = explanationParent(field, step);
      if (parent && values[parent] !== 'Yes') continue;
      output[field.id] = values[field.id] ?? (field.type === 'checkbox' ? false : '');
    }
  }
  if (values.ctr_yn !== 'Yes') delete output.ctr_coverage;
  return output;
}

export function displayValue(field, value, mask = false) {
  if (field.type === 'checkbox') return value ? 'Selected' : 'Not selected';
  if (value === '' || value === undefined || value === null) return 'Not answered';
  if (mask && field.type === 'private') return 'Hidden in review · included in your PDF';
  if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-');
    return `${month}/${day}/${year}`;
  }
  return String(value);
}

export function beneficiaryError(values) {
  for (const [prefix, count, label] of [['pb', 4, 'Primary'], ['cb', 2, 'Contingent']]) {
    const rows = Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);
    const populated = rows.filter(row => ['name', 'rel', 'share', 'dob', 'ssn'].some(key => String(values[`${row}_${key}`] || '').trim()));
    if (!populated.length) continue;
    if (populated.some(row => !String(values[`${row}_name`] || '').trim() || values[`${row}_share`] === '' || values[`${row}_share`] === undefined)) {
      return `${label} beneficiaries need a name and share for each entry you use. You can edit them below.`;
    }
    const shares = populated.map(row => Number(values[`${row}_share`]));
    if (shares.some(share => !Number.isFinite(share) || share <= 0 || share > 100) || Math.abs(shares.reduce((a, b) => a + b, 0) - 100) > 0.001) {
      return `${label} beneficiary shares must total 100%. You can edit them below.`;
    }
  }
  return '';
}
