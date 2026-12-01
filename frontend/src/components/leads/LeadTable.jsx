import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ArrowUpDown, FolderKanban, FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LEAD_STATUSES, LEAD_STATUS_META, TASK_PRIORITIES } from '@/lib/constants';
import { cn, formatDate, relativeTime } from '@/lib/utils';
import { inputClass } from '@/components/ui/input';
import { LeadStatusDot, PriorityDot } from './LeadCard';

const cell = 'h-8 rounded-md border border-transparent bg-transparent px-2 text-sm hover:border-input focus-visible:border-ring focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';

/** Inline <select> that saves on change. */
function InlineSelect({ value, onChange, label, children, className }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
      className={cn(cell, 'cursor-pointer appearance-none pr-2', className)}
    >
      {children}
    </select>
  );
}

/** Inline input that keeps a draft and saves on blur / Enter (Escape reverts). */
function InlineInput({ value, onCommit, label, type = 'text', className, placeholder }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const commit = () => {
    if (String(draft) !== String(value ?? '')) onCommit(draft);
  };
  return (
    <input
      type={type}
      value={draft}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(value ?? '');
          e.currentTarget.blur();
        }
      }}
      className={cn(cell, className)}
    />
  );
}

const toDateInput = (d) => (d ? format(new Date(d), 'yyyy-MM-dd') : '');
const fromDateInput = (v) => (v ? new Date(`${v}T12:00:00`).toISOString() : null);

function SortHeader({ field, sort, onSort, children, className }) {
  const active = sort.field === field;
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className={cn('px-3 py-3 font-medium', className)} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => onSort(field)} className="focus-ring inline-flex items-center gap-1 rounded-sm hover:text-foreground">
        {children}
        <Icon className={cn('size-3.5', !active && 'opacity-40')} />
      </button>
    </th>
  );
}

/**
 * Structured lead table. Status, owner, priority, next follow-up and value are edited in place;
 * each change is saved straight away (optimistically, through the same cache the pipeline uses).
 */
export function LeadTable({ leads, owners, sort, onSort, onUpdate, onOpen, selected, onToggle, onToggleAll, onConvert, onDelete }) {
  const update = (lead, data, label) => onUpdate(lead, data, label);
  const selectable = Boolean(selected && onToggle);
  const selectedHere = selectable ? leads.filter((l) => selected.has(l._id)).length : 0;
  const allState = selectedHere === 0 ? false : selectedHere === leads.length ? true : 'indeterminate';

  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
      <table className="w-full min-w-[1160px] text-sm">
        <thead className="sticky top-0 z-[1]">
          <tr className="border-b bg-muted/60 text-left text-xs text-muted-foreground backdrop-blur">
            {selectable && (
              <th className="w-10 py-3 pl-4 pr-1">
                <Checkbox
                  checked={allState}
                  onCheckedChange={() => onToggleAll(allState !== true)}
                  aria-label={allState === true ? 'Deselect all leads' : 'Select all leads'}
                />
              </th>
            )}
            <SortHeader field="name" sort={sort} onSort={onSort} className={selectable ? 'pl-2' : 'pl-4'}>
              Lead
            </SortHeader>
            <SortHeader field="status" sort={sort} onSort={onSort}>
              Status
            </SortHeader>
            <SortHeader field="owner" sort={sort} onSort={onSort}>
              Owner
            </SortHeader>
            <SortHeader field="priority" sort={sort} onSort={onSort}>
              Priority
            </SortHeader>
            <SortHeader field="value" sort={sort} onSort={onSort} className="text-right">
              Value
            </SortHeader>
            <SortHeader field="nextFollowUp" sort={sort} onSort={onSort}>
              Next follow-up
            </SortHeader>
            <SortHeader field="expectedCloseDate" sort={sort} onSort={onSort}>
              Expected close
            </SortHeader>
            <SortHeader field="updatedAt" sort={sort} onSort={onSort}>
              Updated
            </SortHeader>
            <th className="w-12 py-3 pr-4">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {leads.map((lead) => (
            <tr
              key={lead._id}
              className={cn('transition-colors hover:bg-muted/30', selectable && selected.has(lead._id) && 'bg-org/[0.06] hover:bg-org/10')}
              aria-selected={selectable ? selected.has(lead._id) : undefined}
            >
              {selectable && (
                <td className="py-2 pl-4 pr-1">
                  <Checkbox checked={selected.has(lead._id)} onCheckedChange={() => onToggle(lead._id)} aria-label={`Select ${lead.name}`} />
                </td>
              )}
              <td className={cn('max-w-[260px] py-2 pr-3', selectable ? 'pl-2' : 'pl-4')}>
                <button onClick={() => onOpen(lead)} className="focus-ring block max-w-full rounded-sm text-left">
                  <span className="block truncate font-medium hover:underline">{lead.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[lead.companyName, lead.contactPerson, lead.source].filter(Boolean).join(' · ') || '—'}
                  </span>
                </button>
                {lead.project?._id && (
                  <Link to={`/projects/${lead.project._id}`} className="focus-ring mt-0.5 inline-flex max-w-full items-center gap-1 rounded-sm text-xs font-medium text-org-ink hover:underline">
                    <FolderKanban className="size-3 shrink-0" />
                    <span className="truncate">{lead.project.name}</span>
                  </Link>
                )}
              </td>
              <td className="px-3 py-2">
                <div className="relative inline-flex items-center">
                  <LeadStatusDot status={lead.status} className="pointer-events-none absolute left-2.5 size-2" />
                  <InlineSelect
                    value={lead.status}
                    label={`Status of ${lead.name}`}
                    className="w-[168px] pl-6 font-medium"
                    onChange={(status) => update(lead, { status }, `Moved to ${LEAD_STATUS_META[status]?.label || status}`)}
                  >
                    {LEAD_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {LEAD_STATUS_META[s]?.label || s}
                      </option>
                    ))}
                  </InlineSelect>
                </div>
              </td>
              <td className="px-3 py-2">
                <InlineSelect
                  value={lead.owner?._id || ''}
                  label={`Owner of ${lead.name}`}
                  className="w-[150px]"
                  onChange={(owner) => update(lead, { owner: owner || null }, 'Owner updated')}
                >
                  <option value="">Unassigned</option>
                  {owners.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name}
                    </option>
                  ))}
                </InlineSelect>
              </td>
              <td className="px-3 py-2">
                <div className="relative inline-flex items-center">
                  <span className="pointer-events-none absolute left-2.5">
                    <PriorityDot priority={lead.priority} />
                  </span>
                  <InlineSelect
                    value={lead.priority || 'Medium'}
                    label={`Priority of ${lead.name}`}
                    className="w-[110px] pl-5"
                    onChange={(priority) => update(lead, { priority }, 'Priority updated')}
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </InlineSelect>
                </div>
              </td>
              <td className="px-3 py-2 text-right">
                <InlineInput
                  type="number"
                  value={lead.value ?? ''}
                  label={`Estimated value of ${lead.name}`}
                  placeholder="—"
                  className="w-[110px] text-right tabular-nums"
                  onCommit={(v) => update(lead, { value: v === '' ? null : Number(v) }, 'Value updated')}
                />
              </td>
              <td className="px-3 py-2">
                <InlineInput
                  type="date"
                  value={toDateInput(lead.nextFollowUp)}
                  label={`Next follow-up for ${lead.name}`}
                  className={cn(
                    'w-[150px]',
                    lead.nextFollowUp &&
                      !['Won', 'Lost'].includes(lead.status) &&
                      new Date(lead.nextFollowUp) < new Date(new Date().toDateString()) &&
                      'text-destructive'
                  )}
                  onCommit={(v) => update(lead, { nextFollowUp: fromDateInput(v) }, 'Follow-up updated')}
                />
              </td>
              <td className="px-3 py-2 text-muted-foreground">{lead.expectedCloseDate ? formatDate(lead.expectedCloseDate) : '—'}</td>
              <td className="px-3 py-2 text-xs text-muted-foreground">{relativeTime(lead.updatedAt)}</td>
              <td className="py-2 pr-4 text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${lead.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => onOpen(lead)}>
                      <Pencil />
                      Open lead
                    </DropdownMenuItem>
                    {onConvert && (
                      <DropdownMenuItem onSelect={() => onConvert(lead)}>
                        {lead.project?._id ? <FolderKanban /> : <FolderPlus />}
                        {lead.project?._id ? 'View / convert again…' : 'Convert to project'}
                      </DropdownMenuItem>
                    )}
                    {onDelete && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive onSelect={() => onDelete(lead)}>
                          <Trash2 />
                          Delete lead
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Exported for the filters bar so selects look like the rest of the app.
export const leadSelectClass = cn(inputClass, 'select-chevron cursor-pointer appearance-none pr-9');
