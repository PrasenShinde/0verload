import { useMemo, useState } from 'react';
import { Calendar, Views } from 'react-big-calendar';
import { format, isAfter } from 'date-fns';
import { CalendarPlus, CalendarX2 } from 'lucide-react';
import { useDeleteEvent, useEvents } from '@/hooks/useEvents';
import { useMeetings } from '@/hooks/useMeetings';
import { useTasks } from '@/hooks/useTasks';
import { calendarFormats, localizer } from '@/lib/calendar';
import { friendlyDay } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { AvatarStack } from '@/components/common/UserAvatar';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MeetingFormDialog } from '@/components/meetings/MeetingFormDialog';
import { EventFormDialog } from './EventFormDialog';

const KIND_STYLE = {
  event: { className: 'rbc-kind-event' },
  meeting: { className: 'rbc-kind-meeting' },
  task: { className: 'rbc-kind-task' },
};

/**
 * Month / week / day calendar for a project or an organisation workspace. Shows calendar events
 * plus (optionally) the scope's meetings and todo due dates, so everything time-based is in one view.
 */
export function CalendarPanel({ scope }) {
  const { data: events, isLoading } = useEvents(scope);
  const { data: meetings } = useMeetings(scope);
  const { data: tasks } = useTasks(scope);
  const deleteEvent = useDeleteEvent(scope);

  const [view, setView] = useState(Views.MONTH);
  const [date, setDate] = useState(new Date());
  const [show, setShow] = useState({ meetings: true, tasks: true });
  const [form, setForm] = useState(null); // { event?, slot? }
  const [meetingForm, setMeetingForm] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const items = useMemo(() => {
    const list = (events || []).map((e) => ({
      id: e._id,
      title: e.title,
      start: new Date(e.start),
      end: new Date(e.end),
      allDay: e.allDay,
      kind: 'event',
      resource: e,
    }));
    if (show.meetings) {
      (meetings || []).forEach((m) =>
        list.push({ id: m._id, title: `● ${m.title}`, start: new Date(m.startTime), end: new Date(m.endTime), kind: 'meeting', resource: m })
      );
    }
    if (show.tasks) {
      (tasks || [])
        .filter((t) => t.dueDate)
        .forEach((t) =>
          list.push({
            id: t._id,
            title: `☐ ${t.title}`,
            start: new Date(t.dueDate),
            end: new Date(t.dueDate),
            allDay: true,
            kind: 'task',
            resource: t,
          })
        );
    }
    return list;
  }, [events, meetings, tasks, show]);

  const upcoming = useMemo(
    () =>
      (events || [])
        .filter((e) => isAfter(new Date(e.end), new Date()))
        .sort((a, b) => new Date(a.start) - new Date(b.start))
        .slice(0, 8),
    [events]
  );

  const onSelectEvent = (item) => {
    if (item.kind === 'event') setForm({ event: item.resource });
    else if (item.kind === 'meeting') setMeetingForm({ meeting: item.resource });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 rounded-xl border bg-card p-4 shadow-soft sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-4 text-sm">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-org" /> Events
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <Checkbox checked={show.meetings} onCheckedChange={(v) => setShow((s) => ({ ...s, meetings: Boolean(v) }))} />
            Meetings
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <Checkbox checked={show.tasks} onCheckedChange={(v) => setShow((s) => ({ ...s, tasks: Boolean(v) }))} />
            Todo due dates
          </label>
        </div>
        {isLoading ? (
          <Skeleton className="h-[560px] rounded-lg" />
        ) : (
          <div className="h-[620px] min-w-0">
            <Calendar
              localizer={localizer}
              culture="en-US"
              events={items}
              view={view}
              onView={setView}
              date={date}
              onNavigate={setDate}
              views={[Views.MONTH, Views.WEEK, Views.DAY, Views.AGENDA]}
              selectable
              popup
              onSelectSlot={(slot) => setForm({ slot })}
              onSelectEvent={onSelectEvent}
              eventPropGetter={(item) => KIND_STYLE[item.kind] || {}}
              formats={calendarFormats}
              scrollToTime={new Date(1970, 0, 1, 8)}
            />
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <Button variant="org" className="w-full" onClick={() => setForm({})}>
          <CalendarPlus />
          Add event
        </Button>
        <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
          <div className="border-b px-4 py-3">
            <h3 className="font-sans text-sm font-semibold">Coming up</h3>
          </div>
          {upcoming.length ? (
            <ul className="divide-y">
              {upcoming.map((e) => (
                <li key={e._id}>
                  <button onClick={() => setForm({ event: e })} className="focus-ring flex w-full gap-3 p-4 text-left hover:bg-muted/30">
                    <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border bg-background py-1.5">
                      <span className="text-[10px] font-semibold uppercase text-org-ink">{format(new Date(e.start), 'MMM')}</span>
                      <span className="font-display text-xl font-bold leading-none">{format(new Date(e.start), 'd')}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{e.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {friendlyDay(e.start)}
                        {!e.allDay && `, ${format(new Date(e.start), 'HH:mm')}–${format(new Date(e.end), 'HH:mm')}`}
                      </p>
                      {e.participants?.length > 0 && (
                        <div className="mt-2">
                          <AvatarStack users={e.participants} max={4} size="xs" />
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <CalendarX2 className="size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">No upcoming events</p>
              <p className="mt-1 text-xs text-muted-foreground">Click a day or drag across hours to add one.</p>
            </div>
          )}
        </div>
      </aside>

      <EventFormDialog
        open={Boolean(form)}
        onOpenChange={(o) => !o && setForm(null)}
        event={form?.event}
        slot={form?.slot}
        scope={scope}
        onDelete={(e) => {
          setForm(null);
          setDeleting(e);
        }}
      />
      <MeetingFormDialog
        open={Boolean(meetingForm)}
        onOpenChange={(o) => !o && setMeetingForm(null)}
        meeting={meetingForm?.meeting}
        members={scope.members || []}
        scope={scope}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this event?"
        description={`“${deleting?.title}” will be removed from the calendar for everyone.`}
        confirmLabel="Delete event"
        loading={deleteEvent.isPending}
        onConfirm={() => deleteEvent.mutateAsync(deleting._id)}
      />
    </div>
  );
}
