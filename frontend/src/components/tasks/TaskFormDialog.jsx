import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { Plus, Trash2, X } from 'lucide-react';
import { TASK_PRIORITIES, TASK_STATUSES } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import { useCreateTask, useUpdateTask } from '@/hooks/useTasks';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field, Label } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/checkbox';

const schema = z.object({
  title: z.string().trim().min(1, 'Give the task a title').max(200),
  description: z.string().max(5000),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  assignee: z.string(),
  dueDate: z.string(),
});

/** Subtasks are edited locally and saved with the task. */
function SubtaskEditor({ value, onChange }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    onChange([...value, { title, done: false }]);
    setDraft('');
  };
  const done = value.filter((s) => s.done).length;
  return (
    <div className="space-y-1.5">
      <Label>
        Subtasks {value.length > 0 && <span className="font-normal text-muted-foreground">({done}/{value.length})</span>}
      </Label>
      {value.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {value.map((s, i) => (
            <li key={s._id || i} className="flex items-center gap-2.5 px-3 py-2">
              <Checkbox
                checked={s.done}
                aria-label={`Mark “${s.title}” done`}
                onCheckedChange={(v) => onChange(value.map((x, j) => (j === i ? { ...x, done: Boolean(v) } : x)))}
              />
              <Input
                value={s.title}
                aria-label="Subtask title"
                onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                className="h-8 border-transparent bg-transparent px-1 shadow-none focus-visible:border-input"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${s.title}`}
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Add a subtask and press Enter"
          aria-label="New subtask"
        />
        <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()}>
          <Plus />
          Add
        </Button>
      </div>
    </div>
  );
}

export function TaskFormDialog({ open, onOpenChange, task, defaultStatus = 'To Do', members = [], scope, projectId, onDelete }) {
  const isEdit = Boolean(task);
  const target = scope || projectId;
  const createTask = useCreateTask(target);
  const updateTask = useUpdateTask(target);
  const [subtasks, setSubtasks] = useState([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!open) return;
    reset({
      title: task?.title ?? '',
      description: task?.description ?? '',
      status: task?.status ?? defaultStatus,
      priority: task?.priority ?? 'Medium',
      assignee: task?.assignee?._id ?? '',
      dueDate: task?.dueDate ? format(new Date(task.dueDate), 'yyyy-MM-dd') : '',
    });
    setSubtasks(task?.subtasks?.map((s) => ({ _id: s._id, title: s.title, done: s.done })) ?? []);
  }, [open, task, defaultStatus, reset]);

  // Assignee may be someone who has since lost access — keep them selectable so the form doesn't silently change it.
  const options = task?.assignee && !members.some((m) => m._id === task.assignee._id) ? [...members, task.assignee] : members;

  const onSubmit = async (values) => {
    const data = {
      title: values.title,
      description: values.description,
      status: values.status,
      priority: values.priority,
      assignee: values.assignee || null,
      // Noon local time keeps the date stable across time zones.
      dueDate: values.dueDate ? new Date(`${values.dueDate}T12:00:00`).toISOString() : null,
      subtasks: subtasks.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() })),
    };
    try {
      if (isEdit) await updateTask.mutateAsync({ taskId: task._id, data });
      else await createTask.mutateAsync(data);
      onOpenChange(false);
    } catch {
      /* toast shown */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit task' : 'Add a task'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? `Created ${formatDate(task.createdAt, 'd MMM yyyy, HH:mm')}${task.createdBy?.name ? ` by ${task.createdBy.name}` : ''}${
                  task.completedAt ? ` · completed ${formatDate(task.completedAt, 'd MMM yyyy')}` : ''
                }`
              : 'It lands at the bottom of the chosen column.'}
          </DialogDescription>
        </DialogHeader>

        <form id="task-form" onSubmit={handleSubmit(onSubmit)} noValidate className="scrollbar-thin max-h-[65dvh] space-y-4 overflow-y-auto px-0.5">
          <Field label="Title" htmlFor="t-title" error={errors.title?.message} required>
            <Input id="t-title" autoFocus placeholder="e.g. Draft the kickoff deck" aria-invalid={Boolean(errors.title)} {...register('title')} />
          </Field>
          <Field label="Description" htmlFor="t-desc" error={errors.description?.message}>
            <Textarea id="t-desc" rows={3} placeholder="Details, links, acceptance criteria…" {...register('description')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status" htmlFor="t-status">
              <Select id="t-status" {...register('status')}>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority" htmlFor="t-priority">
              <Select id="t-priority" {...register('priority')}>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee" htmlFor="t-assignee">
              <Select id="t-assignee" {...register('assignee')}>
                <option value="">Unassigned</option>
                {options.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due date" htmlFor="t-due">
              <Input id="t-due" type="date" {...register('dueDate')} />
            </Field>
          </div>
          <SubtaskEditor value={subtasks} onChange={setSubtasks} />
        </form>

        <DialogFooter className="sm:justify-between">
          {isEdit && onDelete ? (
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(task)}>
              <Trash2 />
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="task-form" variant="org" loading={isSubmitting}>
              {isEdit ? 'Save task' : 'Add task'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
