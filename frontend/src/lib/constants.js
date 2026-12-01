import { Atom, Box, Braces, Building2, CheckCircle2, Circle, CircleDashed, PauseCircle } from 'lucide-react';

export const TASK_STATUSES = ['To Do', 'In Progress', 'Pending', 'Completed'];

export const STATUS_META = {
  'To Do': { token: 'status-todo', icon: Circle, dot: 'bg-status-todo', text: 'text-status-todo' },
  'In Progress': {
    token: 'status-progress',
    icon: CircleDashed,
    dot: 'bg-status-progress',
    text: 'text-status-progress',
  },
  Pending: { token: 'status-pending', icon: PauseCircle, dot: 'bg-status-pending', text: 'text-status-pending' },
  Completed: { token: 'status-done', icon: CheckCircle2, dot: 'bg-status-done', text: 'text-status-done' },
};

/**
 * Organisation brand themes. The colour comes from the organisation record (`organisation.theme`,
 * stored in the database) so new organisations need no code change; the map below only supplies
 * icons/taglines and a fallback for records without a stored theme.
 * hsl: brand colour · foreground: text on the brand colour · ink: brand colour for text on light surfaces.
 */
export const ORG_THEMES = {
  'rubiks-work': {
    token: 'org-rubiks',
    hsl: '221 83% 53%', // blue
    foreground: '0 0% 100%',
    ink: '221 83% 45%',
    icon: Box,
    tagline: 'Cube-solid delivery',
  },
  'logica-work': {
    token: 'org-logica',
    hsl: '45 96% 53%', // yellow
    foreground: '232 38% 13%',
    ink: '35 92% 33%',
    icon: Braces,
    tagline: 'Logic-first builds',
  },
  neutrinowork: {
    token: 'org-neutrino',
    hsl: '258 84% 63%',
    foreground: '0 0% 100%',
    ink: '258 70% 52%',
    icon: Atom,
    tagline: 'Small team, big reach',
  },
};

export const DEFAULT_ORG_THEME = {
  token: 'org',
  hsl: '233 62% 56%',
  foreground: '0 0% 100%',
  ink: '233 62% 50%',
  icon: Building2,
  tagline: '',
};

/** Accepts an organisation object (preferred: uses its stored theme) or a slug. */
export function orgTheme(slugOrOrg) {
  const slug = typeof slugOrOrg === 'string' ? slugOrOrg : slugOrOrg?.slug;
  const base = ORG_THEMES[slug] || DEFAULT_ORG_THEME;
  const stored = typeof slugOrOrg === 'object' ? slugOrOrg?.theme : null;
  if (!stored?.primary) return base;
  return {
    ...base,
    hsl: stored.primary,
    foreground: stored.foreground || base.foreground,
    ink: stored.ink || stored.primary,
  };
}

/** CSS variables that scope the organisation accent to an element subtree. */
export function orgVars(slugOrOrg) {
  const theme = orgTheme(slugOrOrg);
  return { '--org': theme.hsl, '--org-foreground': theme.foreground, '--org-ink-light': theme.ink };
}

/** Inline style that scopes the --org accent to an element subtree. */
export const orgStyle = orgVars;

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const PRIORITY_META = {
  Low: { dot: 'bg-status-todo', text: 'text-muted-foreground', badge: 'bg-muted text-muted-foreground' },
  Medium: { dot: 'bg-status-progress', text: 'text-status-progress', badge: 'bg-status-progress/10 text-status-progress' },
  High: { dot: 'bg-status-pending', text: 'text-status-pending', badge: 'bg-status-pending/15 text-status-pending' },
  Urgent: { dot: 'bg-destructive', text: 'text-destructive', badge: 'bg-destructive/10 text-destructive' },
};

export const LEAD_STATUSES = ['New', 'Contacted', 'Meeting Scheduled', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'];

/** Pipeline colours (hue only, so they sit well in light and dark mode). */
export const LEAD_STATUS_META = {
  New: { hue: 222, label: 'New' },
  Contacted: { hue: 199, label: 'Contacted' },
  'Meeting Scheduled': { hue: 258, label: 'Meeting scheduled' },
  'Proposal Sent': { hue: 36, label: 'Proposal sent' },
  Negotiation: { hue: 14, label: 'Negotiation' },
  Won: { hue: 152, label: 'Won' },
  Lost: { hue: 356, label: 'Lost' },
};

export const LEAD_SOURCES = ['Website', 'Referral', 'LinkedIn', 'Cold outreach', 'Event', 'Advertising', 'Partner', 'Other'];

// Matches the API's default UPLOAD_MAX_MB (10). The server enforces the real limit.
export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;
export const MAX_PDF_SIZE = MAX_UPLOAD_SIZE;

/** Executables and scripts the API refuses — checked early so people get instant feedback. */
export const BLOCKED_EXTENSIONS = new Set(
  'exe msi msp msc bat cmd com scr pif cpl dll sys drv ocx ps1 psm1 psd1 vbs vbe js jse mjs cjs wsf wsh hta lnk reg jar class sh bash zsh csh ksh fish command app apk ipa deb rpm pkg run bin elf out gadget inf scf url xbap appx msix'.split(' ')
);
