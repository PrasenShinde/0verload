const Lead = require('../models/Lead');
const LeadActivity = require('../models/LeadActivity');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { orgAdminIds } = require('../utils/access');
const { findInScope } = require('../utils/scoped');
const { audit } = require('../utils/audit');
const { validateRows, MAX_IMPORT_ROWS } = require('../utils/leadImport');
const Membership = require('../models/Membership');

// Organisation-level lead tracker. Routes are mounted behind requireOrgAdmin, so only admins of
// :orgId reach these handlers, and every query is filtered by that organisation.

const populateLead = (query) =>
  query
    .populate('owner', 'name email')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .populate('project', 'name');

// Field changes worth recording in the lead's history.
const TRACKED = {
  status: 'Status',
  owner: 'Owner',
  priority: 'Priority',
  value: 'Estimated value',
  nextFollowUp: 'Next follow-up',
  expectedCloseDate: 'Expected close',
};

const normalise = (v) => {
  if (v === undefined || v === null || v === '') return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && v._id) return String(v._id);
  return typeof v === 'object' ? String(v) : v;
};

async function assertOwner(organisationId, owner) {
  if (!owner) return;
  const admins = await orgAdminIds(organisationId);
  if (!admins.includes(String(owner))) throw new ApiError(400, 'The lead owner must be an admin of this organisation');
}

function scopeFor(req) {
  req.scope = { filter: { organisation: req.organisation._id } };
}

const listLeads = asyncHandler(async (req, res) => {
  const filter = { organisation: req.organisation._id };
  const { status, owner, priority, q } = req.query;
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (owner === 'none') filter.owner = null;
  else if (owner) filter.owner = owner;
  if (q) {
    const rx = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').slice(0, 100), 'i');
    filter.$or = [{ name: rx }, { companyName: rx }, { contactPerson: rx }, { email: rx }, { interestedService: rx }];
  }
  const leads = await populateLead(Lead.find(filter)).sort({ order: 1, createdAt: -1 });
  res.json({ leads });
});

const getLead = asyncHandler(async (req, res) => {
  scopeFor(req);
  const lead = await findInScope(Lead, req, 'leadId', 'lead');
  const [populated, activity] = await Promise.all([
    populateLead(Lead.findById(lead._id)),
    LeadActivity.find({ lead: lead._id }).populate('user', 'name email').sort({ createdAt: -1 }).limit(200),
  ]);
  res.json({ lead: populated, activity });
});

const createLead = asyncHandler(async (req, res) => {
  const data = req.body;
  await assertOwner(req.organisation._id, data.owner);
  const status = data.status || 'New';
  if (data.order === undefined) {
    const last = await Lead.findOne({ organisation: req.organisation._id, status }).sort({ order: -1 });
    data.order = last ? last.order + 1 : 0;
  }
  const lead = await Lead.create({
    ...data,
    status,
    organisation: req.organisation._id,
    createdBy: req.user._id,
    updatedBy: req.user._id,
  });
  await LeadActivity.create({
    lead: lead._id,
    organisation: req.organisation._id,
    type: 'created',
    message: `Lead created in ${status}`,
    to: status,
    user: req.user._id,
  });
  res.status(201).json({ lead: await populateLead(Lead.findById(lead._id)) });
});

const updateLead = asyncHandler(async (req, res) => {
  scopeFor(req);
  const lead = await findInScope(Lead, req, 'leadId', 'lead');
  const data = req.body;
  if (data.owner !== undefined) await assertOwner(req.organisation._id, data.owner);

  const changes = [];
  for (const [field, label] of Object.entries(TRACKED)) {
    if (data[field] === undefined) continue;
    const from = normalise(lead[field]);
    const to = normalise(data[field]);
    if (from !== to) changes.push({ field, label, from, to });
  }

  Object.assign(lead, data, { updatedBy: req.user._id });
  await lead.save();

  if (changes.length) {
    await LeadActivity.insertMany(
      changes.map((c) => ({
        lead: lead._id,
        organisation: req.organisation._id,
        type: c.field === 'status' ? 'status' : 'update',
        field: c.field,
        from: c.from,
        to: c.to,
        message: c.field === 'status' ? `Moved from ${c.from} to ${c.to}` : `${c.label} changed`,
        user: req.user._id,
      }))
    );
  }
  res.json({ lead: await populateLead(Lead.findById(lead._id)) });
});

const deleteLead = asyncHandler(async (req, res) => {
  scopeFor(req);
  const lead = await findInScope(Lead, req, 'leadId', 'lead');
  await Promise.all([lead.deleteOne(), LeadActivity.deleteMany({ lead: lead._id })]);
  res.json({ message: 'Lead deleted', id: lead._id });
});

/** Free-text note / follow-up record on the lead's timeline. */
const addLeadNote = asyncHandler(async (req, res) => {
  scopeFor(req);
  const lead = await findInScope(Lead, req, 'leadId', 'lead');
  const activity = await LeadActivity.create({
    lead: lead._id,
    organisation: req.organisation._id,
    type: 'note',
    message: req.body.message,
    user: req.user._id,
  });
  await Lead.updateOne({ _id: lead._id }, { $set: { updatedBy: req.user._id, updatedAt: new Date() } });
  res.status(201).json({ activity: await LeadActivity.findById(activity._id).populate('user', 'name email') });
});

/**
 * Bulk delete. Every id must belong to this organisation, otherwise nothing is deleted — an id from
 * another organisation is treated exactly like a missing one (no cross-organisation probing).
 */
const bulkDeleteLeads = asyncHandler(async (req, res) => {
  const ids = [...new Set(req.body.ids.map(String))];
  const orgId = req.organisation._id;
  const found = await Lead.find({ _id: { $in: ids }, organisation: orgId }).select('_id name').lean();
  if (found.length !== ids.length) {
    throw new ApiError(404, 'Some of the selected leads were not found in this organisation. Refresh and try again.');
  }
  const [{ deletedCount }] = await Promise.all([
    Lead.deleteMany({ _id: { $in: ids }, organisation: orgId }),
    LeadActivity.deleteMany({ lead: { $in: ids }, organisation: orgId }),
  ]);
  await audit(req, 'leads.bulk_delete', {
    organisation: orgId,
    targetType: 'Lead',
    meta: { count: deletedCount, ids, names: found.slice(0, 50).map((l) => l.name) },
  });
  res.json({ message: `${deletedCount} lead${deletedCount === 1 ? '' : 's'} deleted`, deleted: deletedCount, ids });
});

/**
 * Spreadsheet import. The browser parses the file and maps columns; this validates every row
 * (required fields, email, dates, numbers, status, priority, owner = admin of this organisation,
 * duplicates against existing leads and within the file). `dryRun: true` only reports; otherwise
 * valid, non-duplicate rows are saved and the rest are reported back — nothing is skipped silently.
 */
const importLeads = asyncHandler(async (req, res) => {
  const { rows, dryRun, includeDuplicates } = req.body;
  if (rows.length > MAX_IMPORT_ROWS) throw new ApiError(400, `Import up to ${MAX_IMPORT_ROWS} rows at a time`);
  const orgId = req.organisation._id;

  const [adminRows, existing] = await Promise.all([
    Membership.find({ organisation: orgId, role: 'admin', status: 'active' }).populate('user', 'name email').lean(),
    Lead.find({ organisation: orgId }).select('name companyName email').lean(),
  ]);
  const admins = adminRows.filter((m) => m.user).map((m) => m.user);
  const results = validateRows(rows, { admins, existing });

  const importable = results.filter((r) => r.ok && (!r.duplicate || includeDuplicates));
  const summary = {
    total: results.length,
    valid: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    duplicates: results.filter((r) => r.ok && r.duplicate).length,
    imported: 0,
  };

  if (!dryRun && importable.length) {
    // Append to the end of each pipeline column.
    const lastOrders = await Lead.aggregate([
      { $match: { organisation: orgId } },
      { $group: { _id: '$status', max: { $max: '$order' } } },
    ]);
    const next = Object.fromEntries(lastOrders.map((r) => [r._id, (r.max ?? -1) + 1]));
    const docs = importable.map((r) => {
      const order = next[r.data.status] ?? 0;
      next[r.data.status] = order + 1;
      return {
        ...r.data,
        organisation: orgId,
        order,
        createdBy: req.user._id,
        updatedBy: req.user._id,
      };
    });
    const created = await Lead.insertMany(docs, { ordered: true });
    await LeadActivity.insertMany(
      created.map((lead) => ({
        lead: lead._id,
        organisation: orgId,
        type: 'imported',
        message: `Imported from a spreadsheet into ${lead.status}`,
        to: lead.status,
        user: req.user._id,
      }))
    );
    importable.forEach((r, i) => {
      r.imported = true;
      r.leadId = String(created[i]._id);
    });
    summary.imported = created.length;
    await audit(req, 'leads.import', {
      organisation: orgId,
      targetType: 'Lead',
      meta: { ...summary, fileName: String(req.body.fileName || '').slice(0, 200) },
    });
  }

  res.status(dryRun ? 200 : 201).json({
    dryRun: Boolean(dryRun),
    summary,
    results: results.map(({ row, ok, errors, duplicate, imported, leadId, data }) => ({
      row,
      status: !ok ? 'error' : imported ? 'imported' : duplicate ? 'duplicate' : dryRun ? 'valid' : 'skipped',
      errors,
      duplicate,
      leadId: leadId || null,
      name: data.name || '',
    })),
  });
});

module.exports = { listLeads, getLead, createLead, updateLead, deleteLead, addLeadNote, bulkDeleteLeads, importLeads };
