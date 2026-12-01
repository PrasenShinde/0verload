import { STATUS_META, TASK_STATUSES } from '@/lib/constants';
import { cn } from '@/lib/utils';

/** Segmented bar: one segment per task status, sized by count. */
export function TaskProgress({ stats, showLegend = false, className }) {
  const total = stats?.total || 0;
  const done = stats?.completed || 0;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="font-medium text-muted-foreground">
          {total ? `${done} of ${total} tasks done` : 'No tasks yet'}
        </span>
        {total > 0 && <span className="font-semibold tabular-nums">{pct}%</span>}
      </div>
      <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
        {TASK_STATUSES.map((s) => {
          const count = stats?.byStatus?.[s] || 0;
          if (!count) return null;
          return (
            <span
              key={s}
              className={cn('h-full first:rounded-l-full last:rounded-r-full', STATUS_META[s].dot)}
              style={{ width: `${(count / total) * 100}%` }}
              title={`${s}: ${count}`}
            />
          );
        })}
      </div>
      {showLegend && (
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
          {TASK_STATUSES.map((s) => (
            <li key={s} className="flex items-center gap-2 text-sm">
              <span className={cn('size-2 rounded-full', STATUS_META[s].dot)} />
              <span className="text-muted-foreground">{s}</span>
              <span className="ml-auto font-semibold tabular-nums sm:ml-0">{stats?.byStatus?.[s] || 0}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
