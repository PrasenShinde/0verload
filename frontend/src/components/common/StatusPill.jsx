import { STATUS_META } from '@/lib/constants';
import { cn } from '@/lib/utils';

export function StatusPill({ status, className }) {
  const meta = STATUS_META[status] || STATUS_META['To Do'];
  const Icon = meta.icon;
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', className)}
      style={{ background: `hsl(var(--${meta.token}) / 0.12)`, color: `hsl(var(--${meta.token}))` }}
    >
      <Icon className="size-3" strokeWidth={2.5} />
      {status}
    </span>
  );
}
