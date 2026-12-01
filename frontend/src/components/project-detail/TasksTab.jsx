import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { KanbanSquare, List, ListTodo, Plus, Search } from 'lucide-react';
import { tasksKey, useDeleteTask, useTasks, useUpdateTask } from '@/hooks/useTasks';
import { useAuth } from '@/context/AuthContext';
import { TASK_PRIORITIES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { KanbanBoard } from '@/components/tasks/KanbanBoard';
import { TaskListView } from '@/components/tasks/TaskListView';
import { TaskFormDialog } from '@/components/tasks/TaskFormDialog';

const VIEW_KEY = 'pm_task_view';

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'board';
  } catch {
    return 'board';
  }
}

/**
 * Todo board/list for a scope: a project (`projectScope`) or an organisation workspace
 * (`organisationScope`). `scope.members` are the people tasks can be assigned to.
 * Older callers may still pass `project`.
 */
export function TasksTab({ scope: givenScope, project }) {
  const scope = givenScope || { kind: 'project', key: `projects/${project._id}`, members: project.assignedUsers };
  const members = scope.members || [];
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: tasks, isLoading } = useTasks(scope);
  const updateTask = useUpdateTask(scope);
  const deleteTask = useDeleteTask(scope);

  const [view, setView] = useState(readView);
  const [search, setSearch] = useState('');
  const [assignee, setAssignee] = useState('all');
  const [priority, setPriority] = useState('all');
  const [mine, setMine] = useState('all'); // all | assigned | created
  const [formTask, setFormTask] = useState(undefined); // undefined closed, null new
  const [defaultStatus, setDefaultStatus] = useState('To Do');
  const [deleting, setDeleting] = useState(null);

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
    return (tasks || []).filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q)) &&
        (assignee === 'all' || (assignee === 'none' ? !t.assignee : t.assignee?._id === assignee)) &&
        (priority === 'all' || (t.priority || 'Medium') === priority) &&
        (mine === 'all' ||
          (mine === 'assigned' ? t.assignee?._id === user?._id : (t.createdBy?._id || t.createdBy) === user?._id))
    );
  }, [tasks, search, assignee, priority, mine, user?._id]);

  // Drag-and-drop: apply to the cache synchronously so the card never jumps back, then persist.
  const handleMove = (taskId, patch) => {
    const key = tasksKey(scope);
    const previous = qc.getQueryData(key);
    qc.setQueryData(key, (old = []) => old.map((t) => (t._id === taskId ? { ...t, ...patch } : t)));
    updateTask.mutate({ taskId, data: patch, silent: true, previous });
  };

  const handleStatusChange = (task, status) => {
    const column = (tasks || []).filter((t) => t.status === status);
    const order = column.length ? Math.max(...column.map((t) => t.order)) + 1 : 0;
    handleMove(task._id, { status, order });
  };

  const openNew = (status = 'To Do') => {
    setDefaultStatus(status);
    setFormTask(null);
  };

  const hasFilters = search || assignee !== 'all' || priority !== 'all' || mine !== 'all';
  const clearFilters = () => {
    setSearch('');
    setAssignee('all');
    setPriority('all');
    setMine('all');
  };

  const emptyDescription =
    scope.kind === 'organisation'
      ? 'Track organisation-wide work here. Only admins of this organisation can see it.'
      : 'Break the project into tasks and move them across the board as work progresses.';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="inline-flex w-fit rounded-lg border bg-card p-1 shadow-sm" role="tablist" aria-label="Task view">
          {[
            { v: 'board', label: 'Board', icon: KanbanSquare },
            { v: 'list', label: 'List', icon: List },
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

        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap xl:justify-end">
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tasks" className="pl-9" aria-label="Search tasks" />
          </div>
          <Select value={mine} onChange={(e) => setMine(e.target.value)} className="sm:w-44" aria-label="Show tasks">
            <option value="all">All tasks</option>
            <option value="assigned">Assigned to me</option>
            <option value="created">Created by me</option>
          </Select>
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="sm:w-44" aria-label="Filter by assignee">
            <option value="all">Everyone</option>
            <option value="none">Unassigned</option>
            {members.map((u) => (
              <option key={u._id} value={u._id}>
                {u.name}
              </option>
            ))}
          </Select>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="sm:w-36" aria-label="Filter by priority">
            <option value="all">Any priority</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
          <Button variant="org" onClick={() => openNew()}>
            <Plus />
            Add task
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex gap-4 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="w-[290px] shrink-0 space-y-2 xl:flex-1">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-24 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
          ))}
        </div>
      ) : !tasks?.length ? (
        <EmptyState
          icon={ListTodo}
          title="No tasks yet"
          description={emptyDescription}
          action={
            <Button variant="org" onClick={() => openNew()}>
              <Plus />
              Add the first task
            </Button>
          }
        />
      ) : view === 'board' ? (
        <>
          {hasFilters && (
            <p className="text-sm text-muted-foreground">
              Showing {filtered.length} of {tasks.length} tasks.{' '}
              <button className="font-medium text-foreground hover:underline" onClick={clearFilters}>
                Clear filters
              </button>
            </p>
          )}
          <KanbanBoard tasks={filtered} onMove={handleMove} onOpen={setFormTask} onDelete={setDeleting} onAdd={openNew} />
        </>
      ) : filtered.length ? (
        <TaskListView tasks={filtered} onOpen={setFormTask} onDelete={setDeleting} onStatusChange={handleStatusChange} />
      ) : (
        <EmptyState
          icon={Search}
          title="No tasks match"
          description="Try another search or filter."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      )}

      <TaskFormDialog
        open={formTask !== undefined}
        onOpenChange={(o) => !o && setFormTask(undefined)}
        task={formTask || undefined}
        defaultStatus={defaultStatus}
        members={members}
        scope={scope}
        onDelete={(t) => {
          setFormTask(undefined);
          setDeleting(t);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this task?"
        description={`“${deleting?.title}” will be removed from the board for everyone.`}
        confirmLabel="Delete task"
        loading={deleteTask.isPending}
        onConfirm={() => deleteTask.mutateAsync(deleting._id)}
      />
    </div>
  );
}
