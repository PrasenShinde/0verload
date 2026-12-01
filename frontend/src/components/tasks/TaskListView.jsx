import { useMemo } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { STATUS_META, TASK_STATUSES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { DueDate, PriorityTag, SubtaskCount } from './TaskCard';

function StatusSelect({ task, onChange }) {
  const meta = STATUS_META[task.status];
  return (
    <div className="relative inline-flex">
      <span className={cn('pointer-events-none absolute left-2.5 top-1/2 size-2 -translate-y-1/2 rounded-full', meta.dot)} />
      <select
        value={task.status}
        onChange={(e) => onChange(task, e.target.value)}
        aria-label={`Status of ${task.title}`}
        className="focus-ring cursor-pointer appearance-none rounded-full border bg-card py-1 pl-6 pr-3 text-xs font-medium hover:bg-accent"
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </div>
  );
}

export function TaskListView({ tasks, onOpen, onDelete, onStatusChange }) {
  const sorted = useMemo(
    () =>
      [...tasks].sort(
        (a, b) => TASK_STATUSES.indexOf(a.status) - TASK_STATUSES.indexOf(b.status) || a.order - b.order
      ),
    [tasks]
  );

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-4 py-3 font-medium">Task</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Priority</th>
            <th className="px-4 py-3 font-medium">Assignee</th>
            <th className="px-4 py-3 font-medium">Due</th>
            <th className="w-24 px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {sorted.map((task) => (
            <tr key={task._id} className="group transition-colors hover:bg-muted/30">
              <td className="max-w-md px-4 py-3">
                <button onClick={() => onOpen(task)} className="focus-ring rounded-sm text-left">
                  <span className={cn('font-medium hover:underline', task.status === 'Completed' && 'text-muted-foreground line-through')}>
                    {task.title}
                  </span>
                  {task.description && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{task.description}</span>}
                </button>
              </td>
              <td className="px-4 py-3">
                <StatusSelect task={task} onChange={onStatusChange} />
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <PriorityTag priority={task.priority} />
                  <SubtaskCount subtasks={task.subtasks} />
                </div>
              </td>
              <td className="px-4 py-3">
                {task.assignee ? (
                  <span className="flex items-center gap-2">
                    <UserAvatar user={task.assignee} size="xs" />
                    <span className="truncate">{task.assignee.name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Unassigned</span>
                )}
              </td>
              <td className="px-4 py-3">
                {task.dueDate ? <DueDate date={task.dueDate} completed={task.status === 'Completed'} /> : <span className="text-muted-foreground">—</span>}
              </td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                  <Tooltip content="Edit">
                    <Button variant="ghost" size="icon-sm" onClick={() => onOpen(task)} aria-label={`Edit ${task.title}`}>
                      <Pencil />
                    </Button>
                  </Tooltip>
                  <Tooltip content="Delete">
                    <Button variant="ghost" size="icon-sm" onClick={() => onDelete(task)} aria-label={`Delete ${task.title}`}>
                      <Trash2 />
                    </Button>
                  </Tooltip>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y md:hidden">
        {sorted.map((task) => (
          <li key={task._id} className="flex items-start gap-3 p-4">
            <button onClick={() => onOpen(task)} className="min-w-0 flex-1 text-left">
              <p className={cn('font-medium', task.status === 'Completed' && 'text-muted-foreground line-through')}>{task.title}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <PriorityTag priority={task.priority} />
                <DueDate date={task.dueDate} completed={task.status === 'Completed'} />
                {task.assignee && <UserAvatar user={task.assignee} size="xs" />}
              </div>
            </button>
            <StatusSelect task={task} onChange={onStatusChange} />
          </li>
        ))}
      </ul>
    </div>
  );
}
