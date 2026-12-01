import { format } from 'date-fns';

/**
 * Spreadsheet helpers for the lead tracker (import + export). SheetJS is loaded on demand so it
 * never weighs on the main bundle. The browser only reads the file and maps its columns — the API
 * validates every row before anything is saved.
 */
const loadXlsx = () => import('xlsx');

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;
export const IMPORT_EXTENSIONS = ['xlsx', 'xls', 'csv'];

/** Importable fields, in the order shown in the mapping step. `synonyms` drive auto-mapping. */
export const LEAD_FIELDS = [
  { key: 'name', label: 'Lead Name', required: true, synonyms: ['lead name', 'lead', 'name', 'title', 'opportunity', 'deal', 'deal name'] },
  { key: 'companyName', label: 'Company Name', synonyms: ['company name', 'company', 'organisation', 'organization', 'client', 'account', 'business'] },
  { key: 'contactPerson', label: 'Contact Person', synonyms: ['contact person', 'contact', 'contact name', 'person', 'full name'] },
  { key: 'email', label: 'Email', synonyms: ['email', 'e-mail', 'email address', 'mail'] },
  { key: 'phone', label: 'Phone', synonyms: ['phone', 'phone number', 'mobile', 'contact number', 'telephone', 'tel', 'whatsapp'] },
  { key: 'source', label: 'Lead Source', synonyms: ['lead source', 'source', 'channel', 'origin'] },
  { key: 'interestedService', label: 'Interested Service', synonyms: ['interested service', 'service', 'interest', 'product', 'requirement'] },
  { key: 'owner', label: 'Lead Owner', synonyms: ['lead owner', 'owner', 'assigned to', 'assignee', 'sales rep', 'owner email'] },
  { key: 'status', label: 'Status', synonyms: ['status', 'stage', 'pipeline stage', 'lead status'] },
  { key: 'priority', label: 'Priority', synonyms: ['priority', 'importance'] },
  { key: 'value', label: 'Estimated Deal Value', synonyms: ['estimated deal value', 'deal value', 'value', 'amount', 'estimated value', 'budget', 'deal size'] },
  { key: 'expectedCloseDate', label: 'Expected Closing Date', synonyms: ['expected closing date', 'expected close date', 'expected close', 'close date', 'closing date'] },
  { key: 'nextFollowUp', label: 'Next Follow-up Date', synonyms: ['next follow-up date', 'next follow up date', 'next follow-up', 'next follow up', 'follow-up date', 'follow up date', 'follow up', 'followup'] },
  { key: 'description', label: 'Description', synonyms: ['description', 'notes', 'note', 'details', 'comments', 'remarks'] },
];

const norm = (s) => String(s ?? '').toLowerCase().replace(/[_\s]+/g, ' ').replace(/[^\w\s-]/g, '').trim();
export const extOf = (name = '') => (/\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1] || '').toLowerCase();

const pad = (n) => String(n).padStart(2, '0');
const toDateString = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Reads the first sheet of an .xlsx / .xls / .csv file.
 * Returns { sheetName, headers: string[], rows: object[] (keyed by header, with __row) }.
 */
export async function readSpreadsheet(file) {
  const ext = extOf(file.name);
  if (!IMPORT_EXTENSIONS.includes(ext)) throw new Error('Choose an .xlsx, .xls or .csv file.');
  if (!file.size) throw new Error('The file is empty.');
  if (file.size > MAX_IMPORT_BYTES) throw new Error('The file is larger than 5 MB. Split it into smaller files.');
  const XLSX = await loadXlsx();
  const data = await file.arrayBuffer();
  let wb;
  try {
    // CSV: keep cells as text (no US-style date guessing); the API parses dates itself.
    wb = XLSX.read(data, { type: 'array', cellDates: true, raw: ext === 'csv', dense: true });
  } catch {
    throw new Error('This file couldn’t be read. Save it as .xlsx or .csv and try again.');
  }
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('The file has no sheets.');
  const matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: '', blankrows: false });
  const headerIndex = matrix.findIndex((r) => r.some((c) => String(c).trim()));
  if (headerIndex === -1) throw new Error('The first sheet is empty.');
  const seen = new Map();
  const headers = matrix[headerIndex].map((h, i) => {
    let label = String(h ?? '').trim() || `Column ${i + 1}`;
    const n = seen.get(label) || 0;
    seen.set(label, n + 1);
    if (n) label = `${label} (${n + 1})`;
    return label;
  });
  const rows = [];
  for (let i = headerIndex + 1; i < matrix.length; i += 1) {
    const cells = matrix[i];
    if (!cells.some((c) => String(c ?? '').trim())) continue;
    const row = { __row: i + 1 };
    headers.forEach((h, j) => {
      const v = cells[j];
      row[h] = v instanceof Date ? (Number.isNaN(v.getTime()) ? '' : toDateString(v)) : v ?? '';
    });
    rows.push(row);
  }
  if (!rows.length) throw new Error('The sheet has a header row but no leads under it.');
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`The sheet has ${rows.length} rows. Import up to ${MAX_IMPORT_ROWS} at a time.`);
  return { sheetName, headers, rows };
}

/** Best-guess column for each field: { fieldKey: header | '' }. */
export function autoMap(headers) {
  const used = new Set();
  const mapping = {};
  for (const field of LEAD_FIELDS) {
    const match =
      headers.find((h) => !used.has(h) && [field.label, ...field.synonyms].map(norm).includes(norm(h))) ||
      headers.find((h) => !used.has(h) && field.synonyms.some((s) => norm(h).startsWith(norm(s))));
    mapping[field.key] = match || '';
    if (match) used.add(match);
  }
  return mapping;
}

/** Rows in the API's shape: [{ _row, name, companyName, … }]. */
export function applyMapping(rows, mapping) {
  return rows.map((r) => {
    const out = { _row: r.__row };
    for (const field of LEAD_FIELDS) {
      const h = mapping[field.key];
      if (!h) continue;
      const v = r[h];
      out[field.key] = typeof v === 'number' || typeof v === 'boolean' ? v : v === '' || v === undefined ? null : String(v);
    }
    return out;
  });
}

async function saveWorkbook(sheetRows, columns, fileName, sheetName) {
  const XLSX = await loadXlsx();
  const ws = XLSX.utils.json_to_sheet(sheetRows, { header: columns.map((c) => c.label), cellDates: true, dateNF: 'dd-mmm-yyyy' });
  ws['!cols'] = columns.map((c) => ({ wch: c.width || 16 }));
  if (sheetRows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sheetRows.length, c: columns.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, fileName, { compression: true });
}

const asDate = (v) => (v ? new Date(v) : null);

/** Downloads leads as a formatted .xlsx (header filter, column widths, real date and number cells). */
export async function exportLeads(leads, { fileName, sheetName = 'Leads' }) {
  const columns = [
    { label: 'Lead Name', width: 30, get: (l) => l.name },
    { label: 'Company Name', width: 24, get: (l) => l.companyName || '' },
    { label: 'Contact Person', width: 20, get: (l) => l.contactPerson || '' },
    { label: 'Email', width: 28, get: (l) => l.email || '' },
    { label: 'Phone', width: 16, get: (l) => l.phone || '' },
    { label: 'Lead Source', width: 14, get: (l) => l.source || '' },
    { label: 'Interested Service', width: 20, get: (l) => l.interestedService || '' },
    { label: 'Lead Owner', width: 18, get: (l) => l.owner?.name || '' },
    { label: 'Lead Owner Email', width: 26, get: (l) => l.owner?.email || '' },
    { label: 'Status', width: 18, get: (l) => l.status },
    { label: 'Priority', width: 10, get: (l) => l.priority || '' },
    { label: 'Estimated Deal Value', width: 18, get: (l) => (l.value ?? '') },
    { label: 'Expected Closing Date', width: 18, get: (l) => asDate(l.expectedCloseDate) || '' },
    { label: 'Next Follow-up Date', width: 18, get: (l) => asDate(l.nextFollowUp) || '' },
    { label: 'Description', width: 40, get: (l) => l.description || '' },
    { label: 'Project', width: 24, get: (l) => l.project?.name || '' },
    { label: 'Created', width: 18, get: (l) => asDate(l.createdAt) || '' },
    { label: 'Last Updated', width: 18, get: (l) => asDate(l.updatedAt) || '' },
  ];
  const rows = leads.map((l) => Object.fromEntries(columns.map((c) => [c.label, c.get(l)])));
  await saveWorkbook(rows, columns, fileName, sheetName);
}

/** Error report: the original columns of every row that wasn't imported, plus the reason. */
export async function exportImportReport({ results, sourceRows, headers, fileName }) {
  const byRow = new Map(sourceRows.map((r) => [r.__row, r]));
  const problems = results.filter((r) => r.status === 'error' || r.status === 'duplicate' || r.status === 'skipped');
  const columns = [
    { label: 'Row', width: 6 },
    { label: 'Result', width: 12 },
    { label: 'Reason', width: 60 },
    ...headers.map((h) => ({ label: h, width: 18 })),
  ];
  const rows = problems.map((p) => {
    const src = byRow.get(p.row) || {};
    return {
      Row: p.row,
      Result: p.status === 'error' ? 'Failed' : 'Duplicate',
      Reason: p.status === 'error' ? p.errors.join('; ') : p.duplicate?.reason || 'Duplicate',
      ...Object.fromEntries(headers.map((h) => [h, src[h] ?? ''])),
    };
  });
  await saveWorkbook(rows, columns, fileName, 'Import errors');
}

/** Template with every supported column, for people starting from scratch. */
export async function downloadImportTemplate() {
  const columns = LEAD_FIELDS.map((f) => ({ label: f.label, width: Math.max(14, f.label.length + 2) }));
  const example = {
    'Lead Name': 'Website redesign',
    'Company Name': 'Acme Pvt Ltd',
    'Contact Person': 'Asha Rao',
    Email: 'asha@acme.example',
    Phone: '+91 98765 43210',
    'Lead Source': 'Referral',
    'Interested Service': 'Website',
    'Lead Owner': '',
    Status: 'New',
    Priority: 'Medium',
    'Estimated Deal Value': 150000,
    'Expected Closing Date': new Date(Date.now() + 30 * 864e5),
    'Next Follow-up Date': new Date(Date.now() + 3 * 864e5),
    Description: 'Owner: use an admin’s email. Dates: YYYY-MM-DD or DD/MM/YYYY.',
  };
  await saveWorkbook([example], columns, 'overload-lead-import-template.xlsx', 'Leads');
}

export const exportFileName = (orgSlug, suffix = '') => `${orgSlug || 'organisation'}-leads${suffix ? `-${suffix}` : ''}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
