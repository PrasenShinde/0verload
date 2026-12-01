import { forwardRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { isPast, isToday } from 'date-fns';
import { BellRing, Building2 } from 'lucide-react';
import { LEAD_STATUS_META, PRIORITY_META } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';
import { UserAvatar } from '@/components/common/UserAvatar';

export const formatMoney = (value) =>
  value === null || value === undefined || value === ''
    ? ''
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value));

export function LeadStatusDot({ status, className }) {
  const hue = LEAD_STATUS_META[status]?.hue ?? 222;
  return <span className={cn('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: `hsl(${hue} 70% 50%)` }} />;
}

export function PriorityDot({ priority = 'Medium', withLabel = false }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.Medium;
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium', meta.text)}>
      <span className={cn('size-1.5 rounded-full', meta.dot)} />
      {withLabel && priority}
    </span>
  );
}

/** Follow-up date that turns amber today and red when overdue (unless the lead is closed). */
export function FollowUp({ date, closed, compact = false }) {
  if (!date) return null;
  const d = new Date(date);
  const overdue = !closed && isPast(d) && !isToday(d);
  const today = !closed && isToday(d);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
        overdue ? 'bg-destructive/10 text-destructive' : today ? 'bg-status-pending/15 text-status-pending' : 'bg-muted text-muted-foreground'
      )}
    >
      <BellRing className="size-3" />
      {today ? 'Today' : formatDate(d, compact ? 'd MMM' : 'd MMM yyyy')}
    </span>
  );
}

export const LeadCardView = forwardRef(function LeadCardView({ task: lead, onOpen, dragging, overlay, className, ...props }, ref) {
  const closed = lead.status === 'Won' || lead.status === 'Lost';
  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      className={cn(
        'group relative cursor-grab touch-none rounded-lg border bg-card p-3 text-left shadow-sm transition-shadow hover:border-org/40 hover:shadow-soft active:cursor-grabbing',
        dragging && 'opacity-40',
        overlay && 'rotate-[1.5deg] cursor-grabbing border-org/50 shadow-lift',
        className
      )}
      onClick={() => onOpen?.(lead)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen?.(lead);
      }}
      {...props}
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">{lead.name}</p>
        <PriorityDot priority={lead.priority} />
      </div>
      {lead.companyName && (
        <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Building2 className="size-3 shrink-0" />
          <span className="truncate">{lead.companyName}</span>
        </p>
      )}
      <div className="mt-3 flex items-center gap-1.5">
        {lead.value !== null && lead.value !== undefined && (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">{formatMoney(lead.value)}</span>
        )}
        <FollowUp date={lead.nextFollowUp} closed={closed} compact />
        {lead.owner?.name && <UserAvatar user={lead.owner} size="xs" withTooltip className="ml-auto" />}
      </div>
    </div>
  );
});

export function SortableLeadCard({ task: lead, onOpen }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lead._id,
    data: { type: 'lead', status: lead.status },
  });
  return (
    <LeadCardView
      ref={setNodeRef}
      task={lead}
      onOpen={onOpen}
      dragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
    />
  );
}
