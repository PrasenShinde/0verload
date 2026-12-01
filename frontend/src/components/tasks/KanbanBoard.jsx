import { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  defaultDropAnimationSideEffects,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import { STATUS_META, TASK_STATUSES } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { SortableTaskCard, TaskCardView } from './TaskCard';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

const byOrder = (a, b) => a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt);

function groupTasks(tasks, columns) {
  const cols = Object.fromEntries(columns.map((s) => [s, []]));
  tasks.forEach((t) => (cols[t.status] || cols[columns[0]]).push(t));
  columns.forEach((s) => cols[s].sort(byOrder));
  return cols;
}

const defaultDot = (status) => <span className={cn('size-2.5 rounded-full', STATUS_META[status]?.dot)} />;

/** Position between neighbours so a move needs one PATCH. */
function orderBetween(prev, next) {
  if (prev === undefined && next === undefined) return 0;
  if (prev === undefined) return next - 1;
  if (next === undefined) return prev + 1;
  return (prev + next) / 2;
}

function Column({ status, tasks, onOpen, onDelete, onAdd, isOver, Card, dot, label, emptyText, footer, widthClass }) {
  const { setNodeRef } = useDroppable({ id: status, data: { type: 'column' } });

  return (
    <section
      aria-label={`${status} column`}
      className={cn('flex shrink-0 snap-start flex-col', widthClass)}
    >
      <header className="mb-3 flex items-center gap-2 px-1">
        {dot(status)}
        <h3 className="truncate font-sans text-sm font-semibold">{label(status)}</h3>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
          {tasks.length}
        </span>
        {onAdd && (
          <Tooltip content={`Add to ${label(status)}`}>
            <Button variant="ghost" size="icon-sm" className="ml-auto size-7" onClick={() => onAdd(status)} aria-label={`Add to ${label(status)}`}>
              <Plus />
            </Button>
          </Tooltip>
        )}
      </header>
      {footer?.(status, tasks)}

      <div
        ref={setNodeRef}
        className={cn(
          'flex min-h-[180px] flex-1 flex-col gap-2 rounded-xl border border-transparent bg-muted/50 p-2 transition-colors',
          isOver && 'border-org/40 bg-org/5'
        )}
      >
        <SortableContext items={tasks.map((t) => t._id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <Card key={task._id} task={task} onOpen={onOpen} onDelete={onDelete} />
          ))}
        </SortableContext>
        {tasks.length === 0 && (
          <button
            type="button"
            onClick={() => onAdd?.(status)}
            className="focus-ring flex flex-1 items-center justify-center rounded-lg border border-dashed border-border px-3 py-8 text-xs text-muted-foreground transition-colors hover:border-org/40 hover:text-foreground"
          >
            {emptyText}
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Drag-and-drop board. Defaults render the task board; the lead pipeline passes its own
 * `columns`, `Card` (a sortable card), `OverlayCard`, `dot` and `label`. Items need
 * `_id`, `status`, `order` and `createdAt`.
 */
export function KanbanBoard({
  tasks,
  onMove,
  onOpen,
  onDelete,
  onAdd,
  columns: columnKeys = TASK_STATUSES,
  Card = SortableTaskCard,
  OverlayCard = TaskCardView,
  dot = defaultDot,
  label = (s) => s,
  emptyText = 'Drop a task here or add one',
  footer,
  widthClass = 'w-[290px] sm:w-[300px] xl:w-auto xl:min-w-0 xl:flex-1',
}) {
  const grouped = useMemo(() => groupTasks(tasks, columnKeys), [tasks, columnKeys]);
  const [columns, setColumns] = useState(grouped);
  const [activeId, setActiveId] = useState(null);
  const [overColumn, setOverColumn] = useState(null);

  // Follow server/cache data whenever nothing is being dragged.
  useEffect(() => {
    if (!activeId) setColumns(grouped);
  }, [grouped, activeId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const findColumn = (id) => {
    if (id in columns) return id;
    return columnKeys.find((s) => columns[s].some((t) => t._id === id));
  };

  const activeTask = activeId ? tasks.find((t) => t._id === activeId) : null;

  const handleDragOver = ({ active, over }) => {
    if (!over) return;
    const from = findColumn(active.id);
    const to = findColumn(over.id);
    setOverColumn(to || null);
    if (!from || !to || from === to) return;

    setColumns((prev) => {
      const fromItems = prev[from];
      const toItems = prev[to];
      const moving = fromItems.find((t) => t._id === active.id);
      if (!moving) return prev;
      const overIndex = toItems.findIndex((t) => t._id === over.id);
      const insertAt = over.id in prev || overIndex < 0 ? toItems.length : overIndex;
      return {
        ...prev,
        [from]: fromItems.filter((t) => t._id !== active.id),
        [to]: [...toItems.slice(0, insertAt), { ...moving, status: to }, ...toItems.slice(insertAt)],
      };
    });
  };

  const handleDragEnd = ({ active, over }) => {
    setOverColumn(null);
    const column = findColumn(active.id);
    if (!over || !column) {
      setActiveId(null);
      setColumns(grouped);
      return;
    }

    let items = columns[column];
    const oldIndex = items.findIndex((t) => t._id === active.id);
    const newIndex = over.id in columns ? items.length - 1 : items.findIndex((t) => t._id === over.id);
    if (newIndex >= 0 && oldIndex !== newIndex) items = arrayMove(items, oldIndex, newIndex);

    const index = items.findIndex((t) => t._id === active.id);
    const order = orderBetween(items[index - 1]?.order, items[index + 1]?.order);
    const original = tasks.find((t) => t._id === active.id);

    setColumns({
      ...columns,
      [column]: items.map((t) => (t._id === active.id ? { ...t, status: column, order } : t)),
    });
    setActiveId(null);

    if (original && (original.status !== column || original.order !== order)) {
      onMove(active.id, { status: column, order });
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => setActiveId(active.id)}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setOverColumn(null);
        setColumns(grouped);
      }}
    >
      <div className="scrollbar-thin -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
        {columnKeys.map((status) => (
          <Column
            key={status}
            status={status}
            tasks={columns[status] || []}
            onOpen={onOpen}
            onDelete={onDelete}
            onAdd={onAdd}
            isOver={activeId && overColumn === status}
            Card={Card}
            dot={dot}
            label={label}
            emptyText={emptyText}
            footer={footer}
            widthClass={widthClass}
          />
        ))}
      </div>

      <DragOverlay
        dropAnimation={{ sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.4' } } }) }}
      >
        {activeTask ? <OverlayCard task={activeTask} overlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}
