import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { addHours, format, setHours, setMinutes, startOfHour } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { useCreateMeeting, useUpdateMeeting } from '@/hooks/useMeetings';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Field, Label } from '@/components/ui/field';
import { Checkbox } from '@/components/ui/checkbox';
import { UserAvatar } from '@/components/common/UserAvatar';

const schema = z
  .object({
    title: z.string().trim().min(1, 'Give the meeting a title').max(200),
    date: z.string().min(1, 'Pick a date'),
    start: z.string().min(1, 'Pick a start time'),
    end: z.string().min(1, 'Pick an end time'),
    link: z.union([z.literal(''), z.string().trim().url('Enter a full link, starting with https://')]),
    attendees: z.array(z.string()),
    description: z.string().max(5000),
  })
  .refine((v) => v.end > v.start, { message: 'End time must be after the start time', path: ['end'] });

function defaultsFor(meeting, slot) {
  if (meeting) {
    const s = new Date(meeting.startTime);
    const e = new Date(meeting.endTime);
    return {
      title: meeting.title,
      date: format(s, 'yyyy-MM-dd'),
      start: format(s, 'HH:mm'),
      end: format(e, 'HH:mm'),
      link: meeting.link || '',
      attendees: meeting.attendees.map((a) => a._id),
      description: meeting.description || '',
    };
  }
  // New: use the selected calendar slot, else the next full hour.
  let start = slot?.start ? new Date(slot.start) : addHours(startOfHour(new Date()), 1);
  let end = slot?.end ? new Date(slot.end) : addHours(start, 1);
  if (start.getHours() === 0 && start.getMinutes() === 0) {
    // Whole-day click in month view → default to 10:00–11:00 that day.
    start = setMinutes(setHours(start, 10), 0);
    end = addHours(start, 1);
  }
  return {
    title: '',
    date: format(start, 'yyyy-MM-dd'),
    start: format(start, 'HH:mm'),
    end: format(end, 'HH:mm'),
    link: '',
    attendees: [],
    description: '',
  };
}

export function MeetingFormDialog({ open, onOpenChange, meeting, slot, members = [], scope, projectId, onDelete }) {
  const isEdit = Boolean(meeting);
  const target = scope || projectId;
  const createMeeting = useCreateMeeting(target);
  const updateMeeting = useUpdateMeeting(target);
  const isOrg = scope?.kind === 'organisation';

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) reset(defaultsFor(meeting, slot));
  }, [open, meeting, slot, reset]);

  const onSubmit = async (v) => {
    const data = {
      title: v.title,
      description: v.description,
      link: v.link,
      attendees: v.attendees,
      startTime: new Date(`${v.date}T${v.start}`).toISOString(),
      endTime: new Date(`${v.date}T${v.end}`).toISOString(),
    };
    try {
      if (isEdit) await updateMeeting.mutateAsync({ meetingId: meeting._id, data });
      else await createMeeting.mutateAsync(data);
      onOpenChange(false);
    } catch {
      /* toast shown */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit meeting' : 'Schedule a meeting'}</DialogTitle>
          <DialogDescription>
            {isOrg ? 'Visible to the admins of this organisation.' : 'Everyone on the project can see it in the calendar.'}
          </DialogDescription>
        </DialogHeader>

        <form id="meeting-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Field label="Title" htmlFor="m-title" error={errors.title?.message} required>
            <Input id="m-title" autoFocus placeholder="e.g. Weekly sync with client" aria-invalid={Boolean(errors.title)} {...register('title')} />
          </Field>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-[1.4fr_1fr_1fr]">
            <Field label="Date" htmlFor="m-date" error={errors.date?.message} className="col-span-2 sm:col-span-1" required>
              <Input id="m-date" type="date" {...register('date')} />
            </Field>
            <Field label="Starts" htmlFor="m-start" error={errors.start?.message} required>
              <Input id="m-start" type="time" {...register('start')} />
            </Field>
            <Field label="Ends" htmlFor="m-end" error={errors.end?.message} required>
              <Input id="m-end" type="time" aria-invalid={Boolean(errors.end)} {...register('end')} />
            </Field>
          </div>
          <Field label="Meeting link" htmlFor="m-link" error={errors.link?.message} hint="Zoom, Meet or Teams link. Optional.">
            <Input id="m-link" type="url" placeholder="https://meet.google.com/…" aria-invalid={Boolean(errors.link)} {...register('link')} />
          </Field>

          <div className="space-y-1.5">
            <Label>Attendees</Label>
            {members.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
                {isOrg ? 'No other admins in this organisation yet.' : 'No one has been given access to this project yet.'}
              </p>
            ) : (
              <Controller
                control={control}
                name="attendees"
                render={({ field }) => (
                  <div className="scrollbar-thin grid max-h-44 gap-1 overflow-y-auto rounded-lg border p-1.5 sm:grid-cols-2">
                    {members.map((m) => {
                      const checked = field.value?.includes(m._id);
                      return (
                        <label key={m._id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() =>
                              field.onChange(checked ? field.value.filter((id) => id !== m._id) : [...(field.value || []), m._id])
                            }
                          />
                          <UserAvatar user={m} size="xs" />
                          <span className="truncate">{m.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              />
            )}
          </div>

          <Field label="Agenda" htmlFor="m-desc" error={errors.description?.message}>
            <Textarea id="m-desc" rows={3} placeholder="What will you cover?" {...register('description')} />
          </Field>
        </form>

        <DialogFooter className="sm:justify-between">
          {isEdit && onDelete ? (
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(meeting)}>
              <Trash2 />
              Cancel meeting
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" form="meeting-form" variant="org" loading={isSubmitting}>
              {isEdit ? 'Save meeting' : 'Schedule'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
