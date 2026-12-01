import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { endOfDay, format, startOfDay } from 'date-fns';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileUp,
  KanbanSquare,
  Plus,
  Search,
  Table2,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { leadsKey, useBulkDeleteLeads, useDeleteLead, useLeads, useUpdateLead } from '@/hooks/useLeads';
import { LEAD_STATUSES, LEAD_STATUS_META, TASK_PRIORITIES } from '@/lib/constants';
import { downloadImportTemplate, exportFileName, exportLeads } from '@/lib/leadSpreadsheet';
import { cn, getErrorMessage } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { KanbanBoard } from '@/components/tasks/KanbanBoard';
import { ProjectFormDialog } from '@/components/projects/ProjectFormDialog';
import { LeadCardView, LeadStatusDot, SortableLeadCard, formatMoney } from './LeadCard';
import { LeadTable } from './LeadTable';
import { LeadDialog } from './LeadDialog';
import { LeadImportDialog } from './LeadImportDialog';

const VIEW_KEY = 'pm_lead_view';
const PRIORITY_RANK = Object.fromEntries(TASK_PRIORITIES.map((p, i) => [p, i]));
const OPEN = (l) => l.status !== 'Won' && l.status !== 'Lost';

const FOLLOW_UP_FILTERS = [
  { v: 'all', label: 'Any follow-up' },
  { v: 'overdue', label: 'Overdue' },
  { v: 'today', label: 'Due today' },
  { v: 'week', label: 'Due in 7 days' },
  { v: 'none', label: 'No follow-up' },
  { v: 'date', label: 'On a date…' },
];

function matchesFollowUp(lead, mode, date) {
  if (mode === 'all') return true;
  const d = lead.nextFollowUp ? new Date(lead.nextFollowUp) : null;
  if (mode === 'none') return !d;
  if (!d) return false;
  const today = startOfDay(new Date());
  if (mode === 'overdue') return d < today && OPEN(lead);
  if (mode === 'today') return d >= today && d <= endOfDay(today);
  if (mode === 'week') return d >= today && d <= endOfDay(new Date(today.getTime() + 6 * 864e5));
  if (mode === 'date') return date ? format(d, 'yyyy-MM-dd') === date : true;
  return true;
}

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'board';
  } catch {
    return 'board';
  }
}

function compare(a, b, field) {
  const get = (l) => {
    if (field === 'owner') return l.owner?.name?.toLowerCase() ?? '￿';
    if (field === 'status') return LEAD_STATUSES.indexOf(l.status);
    if (field === 'priority') return PRIORITY_RANK[l.priority] ?? 1;
    if (['nextFollowUp', 'expectedCloseDate', 'updatedAt', 'createdAt'].includes(field))
      return l[field] ? new Date(l[field]).getTime() : Infinity;
    if (field === 'value') return l.value ?? -1;
    return String(l[field] ?? '').toLowerCase();
  };
  const x = get(a);
  const y = get(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function Stat({ label, value, hint, accent }) {
  return (
    <div className="relative overflow-hidden rounded-xl border bg-card px-4 py-3.5 shadow-soft">
      {accent && <span className="absolute inset-y-0 left-0 w-1 bg-org" aria-hidden />}
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold tabular-nums leading-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Organisation lead tracker: pipeline (Kanban) and table views over one shared cache, so a status
 * changed in the table moves the card in the pipeline and vice versa. Admins can import/export
 * spreadsheets, select and delete leads in bulk, and convert a lead into a project.
 */
export function LeadsPanel({ organisation, owners = [] }) {
  const orgId = organisation._id;
  const qc = useQueryClient();
  const { data: leads, isLoading } = useLeads(orgId);
  const updateLead = useUpdateLead(orgId);
  const deleteLead = useDeleteLead(orgId);
  const bulkDelete = useBulkDeleteLeads(orgId);

  const [view, setView] = useState(readView);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [owner, setOwner] = useState('all');
  const [priority, setPriority] = useState('all');
  const [followUp, setFollowUp] = useState('all');
  const [followUpDate, setFollowUpDate] = useState('');
  const [sort, setSort] = useState({ field: 'updatedAt', dir: 'desc' });
  const [dialog, setDialog] = useState(null); // { lead?, status? }
  const [deleting, setDeleting] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // The lead stays set while the dialog animates closed, so its title doesn't flip mid-animation.
  const [converting, setConverting] = useState(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const changeView = (v) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* ignore */
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (leads || []).filter(
      (l) =>
        (!q ||
          [l.name, l.companyName, l.contactPerson, l.email, l.phone, l.interestedService, l.source].some((v) => v?.toLowerCase().includes(q))) &&
        (status === 'all' || l.status === status) &&
        (owner === 'all' || (owner === 'none' ? !l.owner : l.owner?._id === owner)) &&
        (priority === 'all' || l.priority === priority) &&
        matchesFollowUp(l, followUp, followUpDate)
    );
  }, [leads, search, status, owner, priority, followUp, followUpDate]);

  const sorted = useMemo(() => {
    const list = [...filtered].sort((a, b) => compare(a, b, sort.field));
    return sort.dir === 'desc' ? list.reverse() : list;
  }, [filtered, sort]);

  // Selection only ever covers leads that are on screen (filters prune it).
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev;
      const visible = new Set(filtered.map((l) => l._id));
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  const stats = useMemo(() => {
    const list = leads || [];
    const open = list.filter(OPEN);
    const won = list.filter((l) => l.status === 'Won');
    const closed = list.filter((l) => !OPEN(l)).length;
    return {
      open: open.length,
      pipeline: open.reduce((n, l) => n + (l.value || 0), 0),
      won: won.reduce((n, l) => n + (l.value || 0), 0),
      wonCount: won.length,
      winRate: closed ? Math.round((won.length / closed) * 100) : null,
      due: open.filter((l) => l.nextFollowUp && new Date(l.nextFollowUp) <= endOfDay(new Date())).length,
    };
  }, [leads]);

  const onSort = (field) =>
    setSort((s) => (s.field === field ? { field, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { field, dir: field === 'name' ? 'asc' : 'desc' }));

  const save = (lead, data, label) => updateLead.mutate({ leadId: lead._id, data, label });

  // Drag-and-drop: apply synchronously so the card doesn't jump back, then persist.
  const handleMove = (leadId, patch) => {
    const key = leadsKey(orgId);
    const lead = (leads || []).find((l) => l._id === leadId);
    qc.setQueryData(key, (old = []) => old.map((l) => (l._id === leadId ? { ...l, ...patch } : l)));
    const moved = lead && lead.status !== patch.status;
    updateLead.mutate({
      leadId,
      data: patch,
      silent: !moved,
      label: moved ? `Moved to ${LEAD_STATUS_META[patch.status]?.label || patch.status}` : undefined,
    });
  };

  const hasFilters = search || status !== 'all' || owner !== 'all' || priority !== 'all' || followUp !== 'all';
  const clear = () => {
    setSearch('');
    setStatus('all');
    setOwner('all');
    setPriority('all');
    setFollowUp('all');
    setFollowUpDate('');
  };

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = (on) => setSelected(on ? new Set(sorted.map((l) => l._id)) : new Set());
  const clearSelection = () => setSelected(new Set());

  const runExport = async (list, suffix) => {
    if (!list.length) {
      toast.error('There are no leads to export.');
      return;
    }
    setExporting(true);
    try {
      await exportLeads(list, { fileName: exportFileName(organisation.slug, suffix), sheetName: `${organisation.name} leads` });
      toast.success(`Exported ${list.length} lead${list.length === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the Excel file'));
    } finally {
      setExporting(false);
    }
  };

  const confirmBulkDelete = async () => {
    await bulkDelete.mutateAsync([...selected]);
    clearSelection();
  };

  const startConvert = (lead) => {
    setDialog(null);
    setConverting(lead);
    setConvertOpen(true);
  };

  const onConverted = (project) => {
    qc.invalidateQueries({ queryKey: leadsKey(orgId) });
    qc.invalidateQueries({ queryKey: ['lead', orgId] });
    toast.success(
      (t) => (
        <span>
          Lead converted.{' '}
          <Link to={`/projects/${project._id}`} className="font-semibold underline" onClick={() => toast.dismiss(t.id)}>
            Open {project.name}
          </Link>
        </span>
      ),
      { duration: 7000 }
    );
  };

  const selectedLeads = sorted.filter((l) => selected.has(l._id));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat accent label="Open leads" value={stats.open} hint={stats.due ? `${stats.due} follow-up${stats.due === 1 ? '' : 's'} due` : 'No follow-ups due'} />
        <Stat label="Open pipeline value" value={formatMoney(stats.pipeline) || '0'} hint={`${(leads || []).length} leads in total`} />
        <Stat label="Won value" value={formatMoney(stats.won) || '0'} hint={`${stats.wonCount} won`} />
        <Stat label="Win rate" value={stats.winRate === null ? '—' : `${stats.winRate}%`} hint="Won ÷ closed leads" />
      </div>

      {/* Toolbar: view switch + primary actions, then search and filters. */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border bg-card p-1 shadow-sm" role="tablist" aria-label="Lead view">
            {[
              { v: 'board', label: 'Pipeline', icon: KanbanSquare },
              { v: 'table', label: 'Table', icon: Table2 },
            ].map(({ v, label, icon: Icon }) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => changeView(v)}
                className={cn(
                  'focus-ring inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" loading={exporting}>
                  {!exporting && <FileSpreadsheet />}
                  Actions
                  <ChevronDown className="opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-64">
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Import</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => setImportOpen(true)}>
                  <FileUp />
                  Import from Excel / CSV…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => downloadImportTemplate()}>
                  <Download />
                  Download import template
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Export to Excel</DropdownMenuLabel>
                <DropdownMenuItem disabled={!filtered.length || !hasFilters} onSelect={() => runExport(sorted, 'filtered')}>
                  <Download />
                  Current view ({filtered.length})
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!selected.size} onSelect={() => runExport(selectedLeads, 'selected')}>
                  <Download />
                  Selected leads ({selected.size})
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!leads?.length} onSelect={() => runExport([...(leads || [])].sort((a, b) => compare(b, a, 'updatedAt')), 'all')}>
                  <Download />
                  All leads ({leads?.length ?? 0})
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="org" onClick={() => setDialog({})}>
              <Plus />
              New lead
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 [&>*]:min-w-0">
          <div className="relative flex-[2_1_260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search leads, companies, emails…" className="pl-9" aria-label="Search leads" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className="flex-[1_1_160px]">
            <option value="all">All statuses</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {LEAD_STATUS_META[s]?.label || s}
              </option>
            ))}
          </Select>
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner" className="flex-[1_1_150px]">
            <option value="all">Any owner</option>
            <option value="none">Unassigned</option>
            {owners.map((o) => (
              <option key={o._id} value={o._id}>
                {o.name}
              </option>
            ))}
          </Select>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority" className="flex-[1_1_140px]">
            <option value="all">Any priority</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
          <div className="flex flex-[1_1_170px] gap-2">
            <Select value={followUp} onChange={(e) => setFollowUp(e.target.value)} aria-label="Filter by follow-up date" className="min-w-0 flex-1">
              {FOLLOW_UP_FILTERS.map((f) => (
                <option key={f.v} value={f.v}>
                  {f.label}
                </option>
              ))}
            </Select>
            {followUp === 'date' && (
              <Input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} aria-label="Follow-up date" className="w-[150px]" />
            )}
          </div>
        </div>
      </div>

      {(hasFilters || selected.size > 0) && leads?.length > 0 && (
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2 text-sm',
            selected.size ? 'border border-org/30 bg-org/[0.07]' : 'text-muted-foreground'
          )}
          role={selected.size ? 'toolbar' : undefined}
          aria-label={selected.size ? 'Bulk actions' : undefined}
        >
          {selected.size > 0 ? (
            <>
              <span className="font-medium text-foreground">
                {selected.size} lead{selected.size === 1 ? '' : 's'} selected
              </span>
              {selected.size < sorted.length && (
                <button className="font-medium text-org-ink hover:underline" onClick={() => toggleAll(true)}>
                  Select all {sorted.length}
                </button>
              )}
              <div className="ml-auto flex gap-2">
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  <X />
                  Clear selection
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setBulkConfirm(true)}>
                  <Trash2 />
                  Delete selected
                </Button>
              </div>
            </>
          ) : (
            <>
              Showing {filtered.length} of {leads.length} leads.
              <button className="font-medium text-foreground hover:underline" onClick={clear}>
                Clear filters
              </button>
            </>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex gap-4 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="w-[272px] shrink-0 space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-24 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
          ))}
        </div>
      ) : !leads?.length ? (
        <EmptyState
          icon={Target}
          title="No leads yet"
          description={`Track every opportunity for ${organisation.name} from first contact to won or lost — add one, or import a spreadsheet.`}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="org" onClick={() => setDialog({})}>
                <Plus />
                Add the first lead
              </Button>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <FileUp />
                Import from Excel
              </Button>
            </div>
          }
        />
      ) : view === 'board' ? (
        <>
          {selected.size > 0 && <p className="text-xs text-muted-foreground">Selection is made in the Table view.</p>}
          <KanbanBoard
            tasks={filtered}
            onMove={handleMove}
            onOpen={(lead) => setDialog({ lead })}
            onAdd={(s) => setDialog({ status: s })}
            columns={LEAD_STATUSES}
            Card={SortableLeadCard}
            OverlayCard={LeadCardView}
            dot={(s) => <LeadStatusDot status={s} />}
            label={(s) => LEAD_STATUS_META[s]?.label || s}
            emptyText="Drop a lead here"
            widthClass="w-[272px]"
            footer={(s, items) => {
              const total = items.reduce((n, l) => n + (l.value || 0), 0);
              return total ? <p className="-mt-2 mb-2 px-1 text-xs tabular-nums text-muted-foreground">{formatMoney(total)}</p> : null;
            }}
          />
        </>
      ) : sorted.length ? (
        <LeadTable
          leads={sorted}
          owners={owners}
          sort={sort}
          onSort={onSort}
          onUpdate={save}
          onOpen={(lead) => setDialog({ lead })}
          selected={selected}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onConvert={startConvert}
          onDelete={setDeleting}
        />
      ) : (
        <EmptyState
          icon={Search}
          title="No leads match"
          description="Try another search or filter."
          action={
            <Button variant="outline" onClick={clear}>
              Clear filters
            </Button>
          }
        />
      )}

      <LeadDialog
        open={Boolean(dialog)}
        onOpenChange={(o) => !o && setDialog(null)}
        organisation={organisation}
        lead={dialog?.lead ? (leads || []).find((l) => l._id === dialog.lead._id) || dialog.lead : undefined}
        defaultStatus={dialog?.status}
        owners={owners}
        onConvert={startConvert}
        onDelete={(lead) => {
          setDialog(null);
          setDeleting(lead);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description="The lead and its history are removed permanently."
        confirmLabel="Delete lead"
        loading={deleteLead.isPending}
        onConfirm={() => deleteLead.mutateAsync(deleting._id)}
      />
      <ConfirmDialog
        open={bulkConfirm}
        onOpenChange={setBulkConfirm}
        title={`Delete ${selected.size} lead${selected.size === 1 ? '' : 's'}?`}
        description={`${selected.size === 1 ? 'This lead and its history are' : `These ${selected.size} leads and their history are`} removed permanently from ${organisation.name}. This can’t be undone.`}
        confirmLabel={`Delete ${selected.size} lead${selected.size === 1 ? '' : 's'}`}
        loading={bulkDelete.isPending}
        onConfirm={confirmBulkDelete}
      />
      <LeadImportDialog open={importOpen} onOpenChange={setImportOpen} organisation={organisation} />
      <ProjectFormDialog
        open={convertOpen}
        onOpenChange={setConvertOpen}
        lead={converting ? { ...converting, organisation: orgId } : undefined}
        defaultOrganisationId={orgId}
        onCreated={onConverted}
      />
    </div>
  );
}
