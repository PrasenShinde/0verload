const mongoose = require('mongoose');
const Project = require('../models/Project');
const Organisation = require('../models/Organisation');
const Membership = require('../models/Membership');
const Task = require('../models/Task');
const ProjectFile = require('../models/ProjectFile');
const Meeting = require('../models/Meeting');
const Note = require('../models/Note');
const CalendarEvent = require('../models/CalendarEvent');
const ChecklistItem = require('../models/ChecklistItem');
const ChecklistTemplate = require('../models/ChecklistTemplate');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { ensureMemberships } = require('../utils/access');
const { projectRoleFor } = require('../middleware/auth');
const storage = require('../utils/storage');
const Lead = require('../models/Lead');
const LeadActivity = require('../models/LeadActivity');
const ChatMessage = require('../models/ChatMessage');
const ChatReadState = require('../models/ChatReadState');
const Notification = require('../models/Notification');
const { audit } = require('../utils/audit');
const realtime = require('../utils/realtime');

// Lead status set when a lead is converted into a project.
const CONVERTED_LEAD_STATUS = 'Won';

const MEMBER_FIELDS = 'name email role';

function populateProject(query) {
  return query
    .populate('organisation', 'name slug order theme')
    .populate('assignedUsers', MEMBER_FIELDS)
    .populate('createdBy', 'name email')
    .populate('lead', 'name status companyName');
}

/** { [projectId]: { total, completed, byStatus } } for the given project ids. */
async function taskStatsFor(projectIds) {
  const rows = await Task.aggregate([
    { $match: { project: { $in: projectIds } } },
    { $group: { _id: { project: '$project', status: '$status' }, count: { $sum: 1 } } },
  ]);
  const stats = {};
  for (const { _id, count } of rows) {
    const key = String(_id.project);
    stats[key] ??= { total: 0, completed: 0, byStatus: {} };
    stats[key].total += count;
    stats[key].byStatus[_id.status] = count;
    if (_id.status === 'Completed') stats[key].completed += count;
  }
  return stats;
}

/** { [projectId]: { total, done } } checklist progress. */
async function checklistStatsFor(projectIds) {
  const rows = await ChecklistItem.aggregate([
    { $match: { project: { $in: projectIds } } },
    { $group: { _id: '$project', total: { $sum: 1 }, done: { $sum: { $cond: ['$done', 1, 0] } } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), { total: r.total, done: r.done }]));
}

/** Project JSON plus the caller's role on it and the managers list as plain ids. */
function serialise(req, project, extra = {}) {
  const json = project.toJSON();
  json.managers = (project.managers || []).map(String);
  json.myRole = projectRoleFor(req, project);
  return { ...json, ...extra };
}

/** Every id must be an active member of the organisation (invite people who aren't yet). */
async function assertOrgMembers(userIds, organisationId) {
  const unique = [...new Set(userIds.map(String))];
  if (!unique.length) return [];
  const count = await Membership.countDocuments({
    user: { $in: unique },
    organisation: organisationId,
    status: 'active',
  });
  if (count !== unique.length) {
    throw new ApiError(400, 'Everyone you add must already be a member of this organisation. Invite new people first.');
  }
  return unique;
}

const listProjects = asyncHandler(async (req, res) => {
  const { organisation } = req.validatedQuery || {};
  const activeOrgs = [...req.memberships.keys()];

  // Org admins see every project in organisations they administer; everyone sees projects they're a member of
  // (only inside organisations where their membership is active).
  const filter = {
    $or: [
      { organisation: { $in: req.adminOrgIds } },
      { assignedUsers: req.user._id, organisation: { $in: activeOrgs } },
    ],
  };
  if (organisation) filter.organisation = organisation;

  const projects = await populateProject(Project.find(filter)).sort({ updatedAt: -1 });
  const ids = projects.map((p) => p._id);
  const [stats, checklist] = await Promise.all([taskStatsFor(ids), checklistStatsFor(ids)]);

  res.json({
    projects: projects.map((p) =>
      serialise(req, p, {
        taskStats: stats[String(p._id)] || { total: 0, completed: 0, byStatus: {} },
        checklistStats: checklist[String(p._id)] || { total: 0, done: 0 },
      })
    ),
  });
});

const createProject = asyncHandler(async (req, res) => {
  const {
    name,
    description,
    clientName,
    organisation,
    assignedUserIds = [],
    managerIds = [],
    projectType = null,
    checklist,
    clientContact = '',
    clientEmail = '',
    clientPhone = '',
    category = '',
    leadId,
    allowDuplicateConversion = false,
  } = req.body;

  if (req.orgRole(organisation) !== 'admin') {
    // Not an admin there (or not a member at all): don't reveal whether the organisation exists.
    throw new ApiError(403, 'Only admins of this organisation can create projects in it');
  }
  if (!(await Organisation.exists({ _id: organisation }))) throw new ApiError(400, 'Organisation does not exist');

  const members = await assertOrgMembers([...assignedUserIds, ...managerIds], organisation);
  const managers = [...new Set(managerIds.map(String))];

  // Lead conversion: the lead must belong to the same organisation (an id from elsewhere is a 404).
  let lead = null;
  if (leadId) {
    lead = await Lead.findOne({ _id: leadId, organisation });
    if (!lead) throw new ApiError(404, 'Lead not found in this organisation');
    if (lead.project && !allowDuplicateConversion) {
      const existing = await Project.findOne({ _id: lead.project, organisation }).select('name');
      if (existing) {
        throw new ApiError(409, `“${lead.name}” was already converted into “${existing.name}”.`, {
          code: 'LEAD_ALREADY_CONVERTED',
          existingProject: { _id: existing._id, name: existing.name },
        });
      }
    }
  }

  // Checklist: what the dialog sent (reviewed / edited), else the template's defaults.
  let items = checklist;
  if (projectType) {
    const template = await ChecklistTemplate.findOne({ key: projectType, active: true });
    if (!template) throw new ApiError(400, 'Unknown project type');
    if (!items) items = template.items;
  }

  const project = await Project.create({
    name,
    description,
    clientName,
    organisation,
    createdBy: req.user._id,
    assignedUsers: members,
    managers,
    projectType: projectType || null,
    clientContact,
    clientEmail,
    clientPhone,
    category,
    lead: lead?._id || null,
  });

  if (lead) {
    // Claim the lead atomically (optimistic check on the `project` value read above): if someone
    // converted it in the meantime, undo the new project instead of linking a second one.
    const now = new Date();
    const linked = await Lead.findOneAndUpdate(
      { _id: lead._id, organisation, project: lead.project ?? null },
      {
        $set: {
          project: project._id,
          convertedAt: now,
          convertedBy: req.user._id,
          status: CONVERTED_LEAD_STATUS,
          updatedBy: req.user._id,
        },
        $push: { conversions: { project: project._id, at: now, by: req.user._id } },
      },
      { new: true }
    );
    if (!linked) {
      await project.deleteOne();
      throw new ApiError(409, `“${lead.name}” was just converted by someone else. Refresh to see the project.`, {
        code: 'LEAD_ALREADY_CONVERTED',
      });
    }
    const history = [
      {
        lead: lead._id,
        organisation,
        type: 'converted',
        message: `Converted into project “${project.name}”`,
        to: String(project._id),
        user: req.user._id,
      },
    ];
    if (lead.status !== CONVERTED_LEAD_STATUS) {
      history.push({
        lead: lead._id,
        organisation,
        type: 'status',
        field: 'status',
        from: lead.status,
        to: CONVERTED_LEAD_STATUS,
        message: `Moved from ${lead.status} to ${CONVERTED_LEAD_STATUS}`,
        user: req.user._id,
      });
    }
    await LeadActivity.insertMany(history);
    await audit(req, 'lead.convert', {
      organisation,
      targetType: 'Lead',
      targetId: lead._id,
      meta: { project: String(project._id), duplicate: Boolean(lead.project) },
    });
  }

  if (items?.length) {
    await ChecklistItem.insertMany(
      items.map((title, i) => ({ project: project._id, title, order: i, createdBy: req.user._id }))
    );
  }

  const populated = await populateProject(Project.findById(project._id));
  res.status(201).json({ project: serialise(req, populated) });
});

const getProject = asyncHandler(async (req, res) => {
  const project = await populateProject(Project.findById(req.project._id));
  const [stats, checklist, fileCount, upcomingMeetings, noteCount] = await Promise.all([
    taskStatsFor([project._id]),
    checklistStatsFor([project._id]),
    ProjectFile.countDocuments({ project: project._id }),
    Meeting.countDocuments({ project: project._id, endTime: { $gte: new Date() } }),
    Note.countDocuments({ project: project._id }),
  ]);

  res.json({
    project: serialise(req, project, {
      taskStats: stats[String(project._id)] || { total: 0, completed: 0, byStatus: {} },
      checklistStats: checklist[String(project._id)] || { total: 0, done: 0 },
      fileCount,
      upcomingMeetings,
      noteCount,
    }),
  });
});

const updateProject = asyncHandler(async (req, res) => {
  const updates = req.body;
  const project = req.project;

  if (updates.organisation && String(updates.organisation) !== String(project.organisation)) {
    // Moving needs admin rights in both organisations.
    if (req.orgRole(project.organisation) !== 'admin' || req.orgRole(updates.organisation) !== 'admin') {
      throw new ApiError(403, 'Only admins of both organisations can move a project between them');
    }
    if (!(await Organisation.exists({ _id: updates.organisation }))) {
      throw new ApiError(400, 'Organisation does not exist');
    }
  } else {
    delete updates.organisation;
  }

  Object.assign(project, updates);
  await project.save();
  if (updates.organisation) {
    await ensureMemberships(project.assignedUsers, updates.organisation, { addedBy: req.user._id });
  }

  const populated = await populateProject(Project.findById(project._id));
  res.json({ project: serialise(req, populated) });
});

const deleteProject = asyncHandler(async (req, res) => {
  const project = req.project;
  if (req.orgRole(project.organisation) !== 'admin') {
    throw new ApiError(403, 'Only admins of this organisation can delete projects');
  }
  const files = await ProjectFile.find({ project: project._id });

  // Remove stored files; don't block deletion if one asset is already gone.
  await Promise.allSettled(files.map((f) => storage.remove(f)));
  await Promise.all([
    Task.deleteMany({ project: project._id }),
    Meeting.deleteMany({ project: project._id }),
    Note.deleteMany({ project: project._id }),
    CalendarEvent.deleteMany({ project: project._id }),
    ChecklistItem.deleteMany({ project: project._id }),
    ProjectFile.deleteMany({ project: project._id }),
    ChatMessage.deleteMany({ project: project._id }),
    ChatReadState.deleteMany({ project: project._id }),
    Notification.deleteMany({ project: project._id }),
    // Keep the lead's conversion history, but it no longer points at a live project.
    Lead.updateMany({ project: project._id }, { $set: { project: null } }),
  ]);
  await project.deleteOne();

  res.json({ message: 'Project deleted', id: project._id });
});

/** People who could be added to the project: active members of its organisation. */
const listCandidates = asyncHandler(async (req, res) => {
  const rows = await Membership.find({ organisation: req.project.organisation, status: 'active' })
    .populate('user', MEMBER_FIELDS)
    .lean();
  const candidates = rows
    .filter((m) => m.user)
    .map((m) => ({ ...m.user, orgRole: m.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({ users: candidates });
});

const assignUsers = asyncHandler(async (req, res) => {
  const members = await assertOrgMembers(req.body.userIds, req.project.organisation);
  const update = { $addToSet: { assignedUsers: { $each: members } } };
  if (req.body.role === 'admin') update.$addToSet.managers = { $each: members };
  else update.$pull = { managers: { $in: members } };
  await Project.updateOne({ _id: req.project._id }, update);

  const populated = await populateProject(Project.findById(req.project._id));
  res.json({ project: serialise(req, populated) });
});

/** Change a member's project role ('admin' = project manager, 'user' = regular member). */
const setMemberRole = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) throw new ApiError(400, 'Invalid user id');
  if (!req.project.hasMember(userId)) throw new ApiError(404, 'This person is not a member of the project');

  const update =
    req.body.role === 'admin' ? { $addToSet: { managers: userId } } : { $pull: { managers: userId } };
  await Project.updateOne({ _id: req.project._id }, update);

  const populated = await populateProject(Project.findById(req.project._id));
  res.json({ project: serialise(req, populated) });
});

const unassignUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.isValidObjectId(userId)) throw new ApiError(400, 'Invalid user id');

  await Project.updateOne({ _id: req.project._id }, { $pull: { assignedUsers: userId, managers: userId } });
  await Task.updateMany({ project: req.project._id, assignee: userId }, { $set: { assignee: null } });
  realtime.leaveProject(userId, String(req.project._id));

  const populated = await populateProject(Project.findById(req.project._id));
  res.json({ project: serialise(req, populated) });
});

module.exports = {
  listProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
  listCandidates,
  assignUsers,
  setMemberRole,
  unassignUser,
  taskStatsFor,
};
