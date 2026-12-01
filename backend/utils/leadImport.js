const { LEAD_STATUSES, LEAD_PRIORITIES } = require('../models/Lead');

/**
 * Validation and normalisation for spreadsheet lead imports. The browser only parses the file and
 * maps columns; every rule that decides what is stored lives here.
 */

const MAX_IMPORT_ROWS = 2000;

const LIMITS = {
  name: 160,
  companyName: 160,
  contactPerson: 120,
  email: 200,
  phone: 40,
  source: 80,
  interestedService: 160,
  description: 5000,
};

const LABELS = {
  name: 'Lead name',
  companyName: 'Company name',
  contactPerson: 'Contact person',
  email: 'Email',
  phone: 'Phone',
  source: 'Lead source',
  interestedService: 'Interested service',
  owner: 'Lead owner',
  status: 'Status',
  priority: 'Priority',
  value: 'Estimated deal value',
  expectedCloseDate: 'Expected closing date',
  nextFollowUp: 'Next follow-up date',
  description: 'Description',
};

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const squash = (s) => String(s).toLowerCase().replace(/[\s_-]+/g, ' ').trim();
const STATUS_BY_KEY = new Map(LEAD_STATUSES.map((s) => [squash(s), s]));
const PRIORITY_BY_KEY = new Map(LEAD_PRIORITIES.map((p) => [squash(p), p]));

const text = (v) => (v === null || v === undefined ? '' : String(v).replace(/\s+$/g, '').replace(/^\s+/g, ''));

/** Excel serial date (days since 1899-12-30) → Date. */
function fromExcelSerial(n) {
  const d = new Date(Math.round((Math.floor(n) - 25569) * 86400 * 1000));
  if (Number.isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
}

/**
 * Accepts ISO dates (2026-12-31, 2026-12-31T10:00:00Z), day-first dates (31/12/2026, 31-12-2026,
 * 31.12.2026) and Excel serial numbers. Returns { date } or { error }. Empty → { date: null }.
 */
function parseDate(raw) {
  if (raw === null || raw === undefined || raw === '') return { date: null };
  if (typeof raw === 'number') {
    if (raw > 0 && raw < 2958466) return { date: fromExcelSerial(raw) };
    return { error: 'is not a valid date' };
  }
  const s = text(raw);
  if (!s) return { date: null };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return build(+m[3], +m[2], +m[1]);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return { date: d };
  }
  if (/^\d+(\.\d+)?$/.test(s)) return parseDate(Number(s));
  return { error: 'is not a valid date (use YYYY-MM-DD or DD/MM/YYYY)' };
}

function build(y, mo, d) {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return { error: 'is not a valid date' };
  // Noon UTC keeps the calendar day stable across time zones (matches the lead form).
  const date = new Date(Date.UTC(y, mo - 1, d, 12));
  if (date.getUTCMonth() !== mo - 1) return { error: 'is not a valid date' };
  return { date };
}

function parseValue(raw) {
  if (raw === null || raw === undefined || raw === '') return { value: null };
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? { value: raw } : { error: 'must be a number of 0 or more' };
  const cleaned = text(raw).replace(/[,\s]/g, '').replace(/^[^\d.-]+/, '').replace(/[^\d.]+$/, '');
  if (!cleaned) return { value: null };
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { error: 'must be a number' };
  const n = Number(cleaned);
  if (n < 0) return { error: 'can’t be negative' };
  return { value: n };
}

const dupKeyName = (name, company) => `${squash(name)}|${squash(company || '')}`;

/**
 * Validates raw rows. `admins` are the organisation's admins ({ _id, name, email }); `existing` the
 * organisation's current leads ({ _id, name, companyName, email }).
 * Returns one result per row: { row, ok, errors[], duplicate: null | { reason, leadId? , row? }, data }.
 */
function validateRows(rows, { admins, existing }) {
  const adminByEmail = new Map(admins.map((a) => [a.email.toLowerCase(), a]));
  const adminsByName = new Map();
  admins.forEach((a) => {
    const k = squash(a.name);
    adminsByName.set(k, [...(adminsByName.get(k) || []), a]);
  });
  const existingByEmail = new Map();
  const existingByName = new Map();
  existing.forEach((l) => {
    if (l.email) existingByEmail.set(l.email.toLowerCase(), l);
    existingByName.set(dupKeyName(l.name, l.companyName), l);
  });
  const seenEmail = new Map();
  const seenName = new Map();

  return rows.map((raw, i) => {
    const row = Number.isInteger(raw?._row) ? raw._row : i + 2; // spreadsheet row (header is row 1)
    const errors = [];
    const data = {};
    const src = raw && typeof raw === 'object' ? raw : {};

    for (const field of ['name', 'companyName', 'contactPerson', 'email', 'phone', 'source', 'interestedService', 'description']) {
      const v = text(src[field]);
      if (v.length > LIMITS[field]) errors.push(`${LABELS[field]} is longer than ${LIMITS[field]} characters`);
      data[field] = v;
    }
    if (!data.name) errors.push('Lead name is required');
    data.email = data.email.toLowerCase();
    if (data.email && !EMAIL_RX.test(data.email)) errors.push(`Email “${data.email}” is not a valid address`);

    const statusRaw = text(src.status);
    if (!statusRaw) data.status = 'New';
    else if (STATUS_BY_KEY.has(squash(statusRaw))) data.status = STATUS_BY_KEY.get(squash(statusRaw));
    else errors.push(`Status “${statusRaw}” is not one of: ${LEAD_STATUSES.join(', ')}`);

    const priorityRaw = text(src.priority);
    if (!priorityRaw) data.priority = 'Medium';
    else if (PRIORITY_BY_KEY.has(squash(priorityRaw))) data.priority = PRIORITY_BY_KEY.get(squash(priorityRaw));
    else errors.push(`Priority “${priorityRaw}” is not one of: ${LEAD_PRIORITIES.join(', ')}`);

    const value = parseValue(src.value);
    if (value.error) errors.push(`${LABELS.value} ${value.error}`);
    else data.value = value.value;

    for (const field of ['expectedCloseDate', 'nextFollowUp']) {
      const d = parseDate(src[field]);
      if (d.error) errors.push(`${LABELS[field]} “${text(src[field])}” ${d.error}`);
      else data[field] = d.date;
    }

    const ownerRaw = text(src.owner);
    data.owner = null;
    if (ownerRaw) {
      const byEmail = adminByEmail.get(ownerRaw.toLowerCase());
      const byName = adminsByName.get(squash(ownerRaw)) || [];
      if (byEmail) data.owner = byEmail._id;
      else if (byName.length === 1) data.owner = byName[0]._id;
      else if (byName.length > 1) errors.push(`Lead owner “${ownerRaw}” matches several admins — use their email instead`);
      else errors.push(`Lead owner “${ownerRaw}” is not an admin of this organisation`);
    }

    let duplicate = null;
    if (data.name) {
      const nameKey = dupKeyName(data.name, data.companyName);
      const hit = (data.email && existingByEmail.get(data.email)) || existingByName.get(nameKey);
      if (hit) {
        duplicate = {
          reason: data.email && existingByEmail.get(data.email) ? `A lead with ${data.email} already exists` : 'A lead with this name and company already exists',
          leadId: String(hit._id),
          leadName: hit.name,
        };
      } else {
        const earlier = (data.email && seenEmail.get(data.email)) || seenName.get(nameKey);
        if (earlier) duplicate = { reason: `Same lead as row ${earlier} in this file`, row: earlier };
      }
      if (!errors.length && !duplicate) {
        if (data.email) seenEmail.set(data.email, row);
        seenName.set(nameKey, row);
      }
    }

    return { row, ok: errors.length === 0, errors, duplicate, data };
  });
}

module.exports = { validateRows, parseDate, parseValue, MAX_IMPORT_ROWS, LABELS };
