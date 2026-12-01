const { z } = require('zod');
const mongoose = require('mongoose');
const { TASK_STATUSES, TASK_PRIORITIES } = require('../models/Task');
const { LEAD_STATUSES, LEAD_PRIORITIES } = require('../models/Lead');

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid id' });

const optionalDate = z
  .preprocess((v) => (v === '' || v === undefined ? undefined : v), z.coerce.date().nullable())
  .optional();

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long');

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(80);
const email = z.string().trim().toLowerCase().email('Enter a valid email address');

// ---- Auth ----
const login = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

// ---- Users ----
const orgRole = z.enum(['admin', 'user']);

// Per-organisation roles. Legacy clients may still send a single `role` + `organisations`;
// the controller turns that into memberships.
const membershipsInput = z
  .array(z.object({ organisation: objectId, role: orgRole }))
  .refine((list) => new Set(list.map((m) => m.organisation)).size === list.length, {
    message: 'Each organisation can only be listed once',
  });

const userCreate = z.object({
  name,
  email,
  password,
  memberships: membershipsInput.optional(),
  role: orgRole.default('user'),
  organisations: z.array(objectId).default([]),
  projectIds: z.array(objectId).optional(),
});

const userUpdate = z.object({
  name: name.optional(),
  email: email.optional(),
  password: z.union([password, z.literal('')]).optional(),
  memberships: membershipsInput.optional(),
  role: orgRole.optional(),
  organisations: z.array(objectId).optional(),
  projectIds: z.array(objectId).optional(),
});

// ---- Projects ----
const projectBase = {
  name: z.string().trim().min(1, 'Project name is required').max(120),
  description: z.string().max(5000).optional(),
  clientName: z.string().trim().min(1, 'Client name is required').max(120),
  organisation: objectId,
};

const projectCreate = z.object({
  ...projectBase,
  description: projectBase.description.default(''),
  assignedUserIds: z.array(objectId).optional(),
  managerIds: z.array(objectId).optional(),
  projectType: z.string().trim().max(60).nullable().optional(),
  // Final checklist (template items as reviewed / edited in the create dialog).
  checklist: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
  clientContact: z.string().trim().max(120).optional(),
  clientEmail: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid client email')]).optional(),
  clientPhone: z.string().trim().max(40).optional(),
  category: z.string().trim().max(160).optional(),
  // Converting a CRM lead: the lead must be in the same organisation. A lead that already has a
  // project is refused (409) unless allowDuplicateConversion is set after an explicit confirmation.
  leadId: objectId.optional(),
  allowDuplicateConversion: z.boolean().optional(),
});

const projectUpdate = z
  .object({
    name: projectBase.name.optional(),
    description: projectBase.description,
    clientName: projectBase.clientName.optional(),
    organisation: objectId.optional(),
    clientContact: z.string().trim().max(120).optional(),
    clientEmail: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid client email')]).optional(),
    clientPhone: z.string().trim().max(40).optional(),
    category: z.string().trim().max(160).optional(),
  })
  .strict();

const projectListQuery = z.object({
  organisation: objectId.optional(),
});

const assign = z.object({
  userIds: z.array(objectId).min(1, 'Select at least one user'),
  role: z.enum(['admin', 'user']).default('user'),
});

const memberRole = z.object({ role: z.enum(['admin', 'user']) });

// ---- Tasks ----
const subtasks = z
  .array(
    z.object({
      _id: objectId.optional(),
      title: z.string().trim().min(1, 'Subtask title is required').max(200),
      done: z.boolean().default(false),
    })
  )
  .max(100);

const taskCreate = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().max(5000).default(''),
  status: z.enum(TASK_STATUSES).default('To Do'),
  priority: z.enum(TASK_PRIORITIES).default('Medium'),
  assignee: objectId.nullable().optional(),
  dueDate: optionalDate,
  subtasks: subtasks.default([]),
  order: z.number().finite().optional(),
});

const taskUpdate = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200).optional(),
  description: z.string().max(5000).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assignee: objectId.nullable().optional(),
  dueDate: optionalDate,
  subtasks: subtasks.optional(),
  order: z.number().finite().optional(),
});

// ---- Meetings ----
const link = z.union([z.string().trim().url('Enter a valid URL (https://…)').max(500), z.literal('')]);

const meetingCreate = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200),
    description: z.string().max(5000).default(''),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
    link: link.default(''),
    attendees: z.array(objectId).default([]),
  })
  .refine((m) => m.endTime > m.startTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

const meetingUpdate = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200).optional(),
  description: z.string().max(5000).optional(),
  startTime: z.coerce.date().optional(),
  endTime: z.coerce.date().optional(),
  link: link.optional(),
  attendees: z.array(objectId).optional(),
});

// ---- Notes ----
const noteCreate = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  content: z.string().max(20000).default(''),
  pinned: z.boolean().default(false),
});

const noteUpdate = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    content: z.string().max(20000).optional(),
    pinned: z.boolean().optional(),
  })
  .strict();

// ---- Calendar events ----
const eventCreate = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200),
    description: z.string().max(5000).default(''),
    start: z.coerce.date(),
    end: z.coerce.date(),
    allDay: z.boolean().default(false),
    participants: z.array(objectId).default([]),
  })
  .refine((e) => e.end >= e.start, { message: 'The end must not be before the start', path: ['end'] });

const eventUpdate = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    description: z.string().max(5000).optional(),
    start: z.coerce.date().optional(),
    end: z.coerce.date().optional(),
    allDay: z.boolean().optional(),
    participants: z.array(objectId).optional(),
  })
  .strict();

// ---- Checklist ----
const checklistItemCreate = z.object({ title: z.string().trim().min(1, 'Title is required').max(200) });
const checklistItemUpdate = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    done: z.boolean().optional(),
    order: z.number().finite().optional(),
  })
  .strict();

// ---- Leads ----
const optionalText = (max) => z.string().trim().max(max).optional();
const leadFields = {
  name: z.string().trim().min(1, 'Lead name is required').max(160),
  companyName: optionalText(160),
  contactPerson: optionalText(120),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Enter a valid email address')]).optional(),
  phone: optionalText(40),
  source: optionalText(80),
  interestedService: optionalText(160),
  owner: objectId.nullable().optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  priority: z.enum(LEAD_PRIORITIES).optional(),
  value: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().min(0, 'Value can’t be negative').nullable()).optional(),
  expectedCloseDate: optionalDate,
  nextFollowUp: optionalDate,
  description: z.string().max(5000).optional(),
  order: z.number().finite().optional(),
};

const leadCreate = z.object(leadFields);
const leadUpdate = z
  .object({ ...leadFields, name: leadFields.name.optional() })
  .strict();
const leadNote = z.object({ message: z.string().trim().min(1, 'Write something first').max(5000) });
const leadBulkDelete = z.object({
  ids: z.array(objectId).min(1, 'Select at least one lead').max(1000, 'Delete up to 1000 leads at a time'),
});
// Rows are validated field by field in utils/leadImport.js (so every problem is reported per row).
const importCell = z.union([z.string().max(10000), z.number(), z.boolean(), z.null()]).optional();
const leadImport = z.object({
  rows: z
    .array(
      z
        .object({
          _row: z.number().int().positive().optional(),
          name: importCell,
          companyName: importCell,
          contactPerson: importCell,
          email: importCell,
          phone: importCell,
          source: importCell,
          interestedService: importCell,
          owner: importCell,
          status: importCell,
          priority: importCell,
          value: importCell,
          expectedCloseDate: importCell,
          nextFollowUp: importCell,
          description: importCell,
        })
        .strip()
    )
    .min(1, 'The file has no rows to import')
    .max(2000, 'Import up to 2000 rows at a time'),
  dryRun: z.boolean().default(true),
  includeDuplicates: z.boolean().default(false),
  fileName: z.string().max(255).optional(),
});

// ---- Invitations ----
const invitationCreate = z.object({
  email,
  role: orgRole.default('user'),
  projectIds: z.array(objectId).default([]),
  // Role on the selected projects: member ('user') or project admin ('admin').
  projectRole: orgRole.default('user'),
});

const acceptNewAccount = z.object({
  name,
  password,
  // false: only create the (email-verified) account; the invitee accepts in a separate, explicit step.
  // Omitted / true keeps the original one-step behaviour for older clients.
  accept: z.boolean().default(true),
});

// ---- Chat & notifications ----
const chatMessageCreate = z.object({
  body: z.string().trim().min(1, 'Write a message first').max(4000, 'Messages can be up to 4000 characters'),
  mentions: z.array(objectId).max(50).default([]),
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid client id').optional(),
});
const chatRead = z.object({ at: z.coerce.date().optional() });
const notificationPrefs = z
  .object({ chatMentions: z.boolean().optional(), chatMessages: z.boolean().optional() })
  .strict();

module.exports = {
  objectId,
  login,
  userCreate,
  userUpdate,
  projectCreate,
  projectUpdate,
  projectListQuery,
  assign,
  taskCreate,
  taskUpdate,
  meetingCreate,
  meetingUpdate,
  memberRole,
  noteCreate,
  noteUpdate,
  eventCreate,
  eventUpdate,
  checklistItemCreate,
  checklistItemUpdate,
  leadCreate,
  leadUpdate,
  leadNote,
  leadBulkDelete,
  leadImport,
  invitationCreate,
  acceptNewAccount,
  chatMessageCreate,
  chatRead,
  notificationPrefs,
};
