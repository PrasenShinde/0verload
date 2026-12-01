import { useMemo, useState } from 'react';
import { Calendar, Views, dateFnsLocalizer } from 'react-big-calendar';
import { format, getDay, parse, startOfWeek } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { CalendarPlus, CalendarX2, Pencil, Video } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDeleteMeeting, useMeetings } from '@/hooks/useMeetings';
import { formatDate, friendlyDay } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarStack } from '@/components/common/UserAvatar';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MeetingFormDialog } from '@/components/meetings/MeetingFormDialog';

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (date) => startOfWeek(date, { weekStartsOn: 1 }),
  getDay,
  locales: { 'en-US': enUS },
});

function UpcomingItem({ meeting, onEdit, past = false }) {
  const start = new Date(meeting.startTime);
  const end = new Date(meeting.endTime);
  const live = start <= new Date() && end >= new Date();
  return (
    <li className="flex gap-3 p-4">
      <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border bg-background py-1.5">
        <span className="text-[10px] font-semibold uppercase text-org-ink">{format(start, 'MMM')}</span>
        <span className="font-display text-xl font-bold leading-none">{format(start, 'd')}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <button onClick={() => onEdit(meeting)} className="focus-ring min-w-0 flex-1 truncate rounded-sm text-left text-sm font-semibold hover:underline">
            {meeting.title}
          </button>
          {live && <span className="rounded-full bg-status-done/15 px-2 py-0.5 text-[10px] font-semibold text-status-done">Now</span>}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {friendlyDay(start)}, {format(start, 'HH:mm')}–{format(end, 'HH:mm')}
        </p>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <AvatarStack users={meeting.attendees} max={4} size="xs" />
          <div className="flex gap-1">
            <Button variant="ghost" size="icon-sm" onClick={() => onEdit(meeting)} aria-label={`Edit ${meeting.title}`}>
              <Pencil />
            </Button>
            {meeting.link && !past && (
              <Button variant="org" size="sm" asChild>
                <a href={meeting.link} target="_blank" rel="noopener noreferrer">
                  <Video />
                  Join
                </a>
              </Button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Meetings for a project or an organisation workspace. Older callers may still pass `project`. */
export function MeetingsTab({ scope: givenScope, project }) {
  const scope = givenScope || { kind: 'project', key: `projects/${project._id}`, members: project.assignedUsers };
  const { data: meetings, isLoading } = useMeetings(scope);
  const deleteMeeting = useDeleteMeeting(scope);
  const [list, setList] = useState('upcoming'); // upcoming | past
  const [view, setView] = useState(Views.MONTH);
  const [date, setDate] = useState(new Date());
  const [form, setForm] = useState(null); // { meeting?, slot? }
  const [deleting, setDeleting] = useState(null);

  const events = useMemo(
    () =>
      (meetings || []).map((m) => ({
        id: m._id,
        title: m.title,
        start: new Date(m.startTime),
        end: new Date(m.endTime),
        resource: m,
      })),
    [meetings]
  );

  const upcoming = useMemo(
    () => (meetings || []).filter((m) => new Date(m.endTime) >= new Date()).sort((a, b) => new Date(a.startTime) - new Date(b.startTime)),
    [meetings]
  );
  const past = useMemo(
    () => (meetings || []).filter((m) => new Date(m.endTime) < new Date()).sort((a, b) => new Date(b.startTime) - new Date(a.startTime)),
    [meetings]
  );
  const shown = list === 'upcoming' ? upcoming : past;

  const openEdit = (meeting) => setForm({ meeting });

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 rounded-xl border bg-card p-4 shadow-soft sm:p-5">
        {isLoading ? (
          <Skeleton className="h-[560px] rounded-lg" />
        ) : (
          <div className="h-[600px] min-w-0">
            <Calendar
              localizer={localizer}
              culture="en-US"
              events={events}
              view={view}
              onView={setView}
              date={date}
              onNavigate={setDate}
              views={[Views.MONTH, Views.WEEK, Views.DAY, Views.AGENDA]}
              selectable
              popup
              onSelectSlot={(slot) => setForm({ slot })}
              onSelectEvent={(event) => openEdit(event.resource)}
              formats={{ timeGutterFormat: 'HH:mm', eventTimeRangeFormat: ({ start, end }) => `${format(start, 'HH:mm')}–${format(end, 'HH:mm')}` }}
              scrollToTime={new Date(1970, 0, 1, 8)}
            />
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <Button variant="org" className="w-full" onClick={() => setForm({})}>
          <CalendarPlus />
          Schedule meeting
        </Button>

        <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
          <div className="flex items-center gap-1 border-b p-1.5" role="tablist" aria-label="Meetings list">
            {[
              { v: 'upcoming', label: 'Upcoming', n: upcoming.length },
              { v: 'past', label: 'Previous', n: past.length },
            ].map(({ v, label, n }) => (
              <button
                key={v}
                role="tab"
                aria-selected={list === v}
                onClick={() => setList(v)}
                className={cn(
                  'focus-ring flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  list === v ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {label} <span className="ml-0.5 text-xs tabular-nums opacity-70">{n}</span>
              </button>
            ))}
          </div>
          {isLoading ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : shown.length ? (
            <ul className="scrollbar-thin max-h-[520px] divide-y overflow-y-auto">
              {shown.map((m) => (
                <UpcomingItem key={m._id} meeting={m} onEdit={openEdit} past={list === 'past'} />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <CalendarX2 className="size-8 text-muted-foreground/60" />
              <p className="mt-3 text-sm font-medium">{list === 'upcoming' ? 'Nothing scheduled' : 'No previous meetings'}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {list === 'upcoming' ? 'Click a day in the calendar or use the button above.' : 'Meetings move here once they end.'}
              </p>
            </div>
          )}
        </div>
        {upcoming[0] && (
          <p className="px-1 text-xs text-muted-foreground">Next: {formatDate(upcoming[0].startTime, "EEEE d MMMM 'at' HH:mm")}</p>
        )}
      </aside>

      <MeetingFormDialog
        open={Boolean(form)}
        onOpenChange={(o) => !o && setForm(null)}
        meeting={form?.meeting}
        slot={form?.slot}
        members={scope.members || []}
        scope={scope}
        onDelete={(m) => {
          setForm(null);
          setDeleting(m);
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Cancel this meeting?"
        description={`“${deleting?.title}” will be removed from the calendar for everyone.`}
        confirmLabel="Cancel meeting"
        loading={deleteMeeting.isPending}
        onConfirm={() => deleteMeeting.mutateAsync(deleting._id)}
      />
    </div>
  );
}
