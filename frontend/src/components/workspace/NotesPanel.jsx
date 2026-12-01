import { useEffect, useMemo, useState } from 'react';
import { NotebookPen, Pin, PinOff, Plus, Search, Trash2 } from 'lucide-react';
import { useCreateNote, useDeleteNote, useNotes, useUpdateNote } from '@/hooks/useNotes';
import { cn, formatDate, relativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { UserAvatar } from '@/components/common/UserAvatar';

/** Editor for one note. Keeps a local draft; "Save" persists it. */
function NoteEditor({ note, scope, onDelete }) {
  const update = useUpdateNote(scope);
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content || '');

  useEffect(() => {
    setTitle(note.title);
    setContent(note.content || '');
  }, [note._id, note.title, note.content]);

  const dirty = title !== note.title || content !== (note.content || '');
  const save = () => {
    if (!title.trim()) return;
    update.mutate({ id: note._id, data: { title: title.trim(), content } });
  };

  return (
    <div className="flex h-full min-h-[460px] flex-col rounded-xl border bg-card shadow-soft">
      <div className="flex items-center gap-2 border-b px-4 py-2.5">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 's') {
              e.preventDefault();
              save();
            }
          }}
          aria-label="Note title"
          className="h-9 flex-1 border-transparent bg-transparent px-1 font-display text-lg font-semibold shadow-none focus-visible:border-input"
        />
        <Tooltip content={note.pinned ? 'Unpin' : 'Pin to top'}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
            onClick={() => update.mutate({ id: note._id, data: { pinned: !note.pinned }, silent: true })}
          >
            {note.pinned ? <PinOff /> : <Pin />}
          </Button>
        </Tooltip>
        <Tooltip content="Delete note">
          <Button variant="ghost" size="icon-sm" aria-label="Delete note" onClick={() => onDelete(note)}>
            <Trash2 />
          </Button>
        </Tooltip>
      </div>
      <Textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
            e.preventDefault();
            save();
          }
        }}
        placeholder="Write your note…"
        aria-label="Note content"
        className="min-h-[320px] flex-1 resize-none rounded-none border-0 px-5 py-4 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
      />
      <div className="flex flex-col gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <p>
            Created {formatDate(note.createdAt, 'd MMM yyyy, HH:mm')}
            {note.createdBy?.name && ` by ${note.createdBy.name}`}
          </p>
          <p>
            Last edited {relativeTime(note.updatedAt)}
            {note.updatedBy?.name && ` by ${note.updatedBy.name}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-status-pending">Unsaved changes</span>}
          <Button variant="org" size="sm" onClick={save} disabled={!dirty || !title.trim()} loading={update.isPending}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Notes for a project or an organisation workspace. `scope` comes from projectScope/organisationScope.
 */
export function NotesPanel({ scope }) {
  const { data: notes, isLoading } = useNotes(scope);
  const create = useCreateNote(scope);
  const remove = useDeleteNote(scope);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (notes || []).filter((n) => !q || n.title.toLowerCase().includes(q) || n.content?.toLowerCase().includes(q));
  }, [notes, search]);

  const selected = (notes || []).find((n) => n._id === selectedId) || filtered[0] || null;

  const newNote = async () => {
    try {
      const note = await create.mutateAsync({ title: 'Untitled note', content: '', silent: true });
      setSelectedId(note._id);
    } catch {
      /* toast shown */
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Skeleton className="h-[460px] rounded-xl" />
        <Skeleton className="h-[460px] rounded-xl" />
      </div>
    );
  }

  if (!notes?.length) {
    return (
      <EmptyState
        icon={NotebookPen}
        title="No notes yet"
        description={
          scope.kind === 'organisation'
            ? 'Keep organisation decisions, plans and references here. Only admins can see them.'
            : 'Capture decisions, meeting minutes and references for everyone on the project.'
        }
        action={
          <Button variant="org" onClick={newNote} loading={create.isPending}>
            <Plus />
            New note
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-soft">
        <div className="flex gap-2 border-b p-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes" aria-label="Search notes" className="h-9 pl-8" />
          </div>
          <Tooltip content="New note">
            <Button variant="org" size="icon" className="size-9" onClick={newNote} loading={create.isPending} aria-label="New note">
              {!create.isPending && <Plus />}
            </Button>
          </Tooltip>
        </div>
        <ul className="scrollbar-thin max-h-[520px] divide-y overflow-y-auto">
          {filtered.map((n) => (
            <li key={n._id}>
              <button
                onClick={() => setSelectedId(n._id)}
                aria-current={selected?._id === n._id ? 'true' : undefined}
                className={cn(
                  'focus-ring block w-full px-4 py-3 text-left transition-colors',
                  selected?._id === n._id ? 'bg-org/10' : 'hover:bg-muted/40'
                )}
              >
                <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
                  {n.pinned && <Pin className="size-3.5 shrink-0 text-org-ink" />}
                  <span className="truncate">{n.title}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.content || 'Empty note'}</p>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {n.updatedBy && <UserAvatar user={n.updatedBy} size="xs" className="size-4 text-[8px]" />}
                  {relativeTime(n.updatedAt)}
                </p>
              </button>
            </li>
          ))}
          {filtered.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No notes match.</li>}
        </ul>
      </aside>

      {selected ? (
        <NoteEditor key={selected._id} note={selected} scope={scope} onDelete={setDeleting} />
      ) : (
        <EmptyState icon={Search} title="No note selected" description="Pick a note from the list." />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this note?"
        description={`“${deleting?.title}” will be deleted for everyone. This can’t be undone.`}
        confirmLabel="Delete note"
        loading={remove.isPending}
        onConfirm={async () => {
          await remove.mutateAsync(deleting._id);
          setSelectedId(null);
        }}
      />
    </div>
  );
}
