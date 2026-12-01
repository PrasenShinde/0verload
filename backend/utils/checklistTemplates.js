/**
 * Default checklist templates, seeded into the ChecklistTemplate collection on start (upsert by key).
 * To add a project type (Mobile App, SaaS, CRM…), add an entry here — no other code changes needed.
 * Edits made to a template in the database are kept; only missing templates are inserted.
 */
module.exports = [
  {
    key: 'website',
    name: 'Website Development',
    description: 'Marketing sites, web apps and portals.',
    order: 1,
    items: [
      'Requirement gathering',
      'Client discussion',
      'Project scope finalisation',
      'UI/UX research',
      'Wireframing',
      'UI design',
      'Frontend development',
      'Backend development',
      'Database design',
      'API integration',
      'Testing',
      'Bug fixing',
      'Deployment',
      'Final client review',
      'Project handover',
    ],
  },
  {
    key: 'erp',
    name: 'ERP Development',
    description: 'Business systems with modules, workflows and reporting.',
    order: 2,
    items: [
      'Requirement gathering',
      'Business process analysis',
      'Module identification',
      'Workflow planning',
      'Database architecture',
      'UI/UX design',
      'Authentication and authorisation',
      'Core module development',
      'Integration development',
      'Reporting and analytics',
      'Testing',
      'User acceptance testing',
      'Deployment',
      'Documentation',
      'Training',
      'Final handover',
    ],
  },
];
