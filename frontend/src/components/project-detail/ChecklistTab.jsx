import { useState } from 'react';
import { ArrowDown, ArrowUp, CheckSquare, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  useChecklist,
  useChecklistTemplates,
  useCreateChecklistItem,
  useDeleteChecklistItem,
  useUpdateChecklistItem,
} from '@/hooks/useChecklist';
import { cn, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/common/EmptyState';
import { RowsSkeleton } from '@/components/common/Loaders';
import { UserAvatar } from '@/components/common/UserAvatar';

function ItemRow({ item, index, count, canEdit, onToggle, onRename, onMove, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);

  const commit = () => {
    setEditing(false);
    const next = title.trim();
    if (next && next !== item.title) onRename(next);
    else setTitle(item.title);
  };

  return (
    <li className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/30">
      <Checkbox
        checked={item.done}
        onCheckedChange={(v) => onToggle(Boolean(v))}
        aria-label={`Mark “${item.title}” ${item.done ? 'not done' : 'done'}`}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        {editing ? (
          <Input
            value={title}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') {
                setTitle(item.title);
                setEditing(false);
              }
            }}
            aria-label="Checklist item title"
            className="h-8"
          />
        ) : (
          <p className={cn('text-sm font-medium', item.done && 'text-muted-foreground line-through decoration-muted-foreground/50')}>
            {item.title}
          </p>
        )}
        {item.done && item.completedAt && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            {item.completedBy && <UserAvatar user={item.completedBy} size="xs" className="size-4 text-[8px]" />}
            Done by {item.completedBy?.name || 'someone'} · {formatDate(item.completedAt, 'd MMM yyyy, HH:mm')}
          </p>
        )}
      </div>
      {canEdit && !editing && (
        <div className="flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
          <Tooltip content="Move up">
            <Button variant="ghost" size="icon-sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up">
              <ArrowUp />
            </Button>
          </Tooltip>
          <Tooltip content="Move down">
            <Button variant="ghost" size="icon-sm" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="Move down">
              <ArrowDown />
            </Button>
          </Tooltip>
          <Tooltip content="Rename">
            <Button variant="ghost" size="icon-sm" onClick={() => setEditing(true)} aria-label={`Rename ${item.title}`}>
              <Pencil />
            </Button>
          </Tooltip>
          <Tooltip content="Delete">
            <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={`Delete ${item.title}`}>
              <Trash2 />
            </Button>
          </Tooltip>
        </div>
      )}
    </li>
  );
}

/** Project checklist: every member ticks items off; project admins add, rename, reorder and delete. */
export function ChecklistTab({ project }) {
  const canEdit = project.myRole === 'admin';
  const { data: items = [], isLoading } = useChecklist(project._id);
  const { data: templates = [] } = useChecklistTemplates();
  const create = useCreateChecklistItem(project._id);
  const update = useUpdateChecklistItem(project._id);
  const remove = useDeleteChecklistItem(project._id);
  const [draft, setDraft] = useState('');

  const template = templates.find((t) => t.key === project.projectType);
  const done = items.filter((i) => i.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  const add = async () => {
    const title = draft.trim();
    if (!title) return;
    try {
      await create.mutateAsync(title);
      setDraft('');
    } catch {
      /* toast shown */
    }
  };

  const sorted = [...items].sort((a, b) => a.order - b.order);

  const move = (index, dir) => {
    const target = sorted[index + dir];
    const item = sorted[index];
    if (!target) return;
    // Swap orders so a move needs only two small PATCHes.
    update.mutate({ itemId: item._id, data: { order: target.order } });
    update.mutate({ itemId: target._id, data: { order: item.order } });
  };

  if (isLoading) return <RowsSkeleton rows={6} />;

  const addForm = canEdit && (
    <div className="flex gap-2">
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        placeholder="Add a checklist item"
        aria-label="New checklist item"
      />
      <Button variant="org" onClick={add} disabled={!draft.trim()} loading={create.isPending}>
        <Plus />
        Add
      </Button>
    </div>
  );

  if (!items.length) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon={CheckSquare}
          title="No checklist yet"
          description={
            canEdit
              ? 'Add the steps this project must go through. New projects get one automatically from their project type.'
              : 'A project admin hasn’t set up a checklist for this project.'
          }
        />
        {addForm}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Progress</p>
            <p className="font-display text-2xl font-bold">
              {done} of {items.length} done
            </p>
          </div>
          <div className="flex items-center gap-2">
            {template && <Badge variant="org">{template.name}</Badge>}
            <span className="font-display text-2xl font-bold tabular-nums">{pct}%</span>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-org transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-soft">
        {sorted.map((item, i) => (
          <ItemRow
            key={item._id}
            item={item}
            index={i}
            count={sorted.length}
            canEdit={canEdit}
            onToggle={(v) => update.mutate({ itemId: item._id, data: { done: v } })}
            onRename={(title) => update.mutate({ itemId: item._id, data: { title } })}
            onMove={(dir) => move(i, dir)}
            onDelete={() => remove.mutate(item._id)}
          />
        ))}
      </ul>
      {addForm}
    </div>
  );
}
