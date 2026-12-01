import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderKanban, FolderPlus, MessageSquarePlus, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { useAddLeadNote, useCreateLead, useLead, useUpdateLead } from '@/hooks/useLeads';
import { LEAD_SOURCES, LEAD_STATUSES, LEAD_STATUS_META, TASK_PRIORITIES } from '@/lib/constants';
import { formatDate, relativeTime } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/common/UserAvatar';
import { LeadStatusDot } from './LeadCard';

const schema = z.object({
  name: z.string().trim().min(1, 'Give the lead a name').max(160),
  companyName: z.string().trim().max(160),
  contactPerson: z.string().trim().max(120),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address')]),
  phone: z.string().trim().max(40),
  source: z.string().trim().max(80),
  interestedService: z.string().trim().max(160),
  owner: z.string(),
  status: z.enum(LEAD_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  value: z.union([z.literal(''), z.coerce.number().min(0, 'Value can’t be negative')]),
  expectedCloseDate: z.string(),
  nextFollowUp: z.string(),
  description: z.string().max(5000),
});

const toInput = (d) => (d ? format(new Date(d), 'yyyy-MM-dd') : '');
const fromInput = (v) => (v ? new Date(`${v}T12:00:00`).toISOString() : null);

function defaults(lead, status) {
  return {
    name: lead?.name ?? '',
    companyName: lead?.companyName ?? '',
    contactPerson: lead?.contactPerson ?? '',
    email: lead?.email ?? '',
    phone: lead?.phone ?? '',
    source: lead?.source ?? '',
    interestedService: lead?.interestedService ?? '',
    owner: lead?.owner?._id ?? '',
    status: lead?.status ?? status ?? 'New',
    priority: lead?.priority ?? 'Medium',
    value: lead?.value ?? '',
    expectedCloseDate: toInput(lead?.expectedCloseDate),
    nextFollowUp: toInput(lead?.nextFollowUp),
    description: lead?.description ?? '',
  };
}

const FIELD_LABELS = {
  owner: 'Owner',
  priority: 'Priority',
  value: 'Estimated value',
  nextFollowUp: 'Next follow-up',
  expectedCloseDate: 'Expected close',
};

function describe(a, owners) {
  if (a.type === 'created' || a.type === 'imported' || a.type === 'converted') return a.message || 'Lead created';
  if (a.type === 'status')
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        Moved from <b>{LEAD_STATUS_META[a.from]?.label || a.from}</b> <ArrowRight className="size-3" />
        <b>{LEAD_STATUS_META[a.to]?.label || a.to}</b>
      </span>
    );
  if (a.type === 'update') {
    let to = a.to;
    if (a.field === 'owner') to = owners.find((o) => o._id === a.to)?.name || (a.to ? 'someone' : 'Unassigned');
    else if (a.field === 'nextFollowUp' || a.field === 'expectedCloseDate') to = a.to ? formatDate(a.to) : 'none';
    return (
      <span>
        {FIELD_LABELS[a.field] || a.field} set to <b>{to ?? 'none'}</b>
      </span>
    );
  }
  return null;
}

function Activity({ orgId, leadId, owners }) {
  const { data, isLoading } = useLead(orgId, leadId);
  const addNote = useAddLeadNote(orgId, leadId);
  const [note, setNote] = useState('');

  const submit = async () => {
    if (!note.trim()) return;
    try {
      await addNote.mutateAsync(note.trim());
      setNote('');
    } catch {
      /* toast shown */
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Log a call, a follow-up or any note…"
          aria-label="New note"
          className="min-h-[64px]"
        />
        <div className="flex justify-end">
          <Button size="sm" variant="org" onClick={submit} disabled={!note.trim()} loading={addNote.isPending}>
            <MessageSquarePlus />
            Add note
          </Button>
        </div>
      </div>
      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <ol className="space-y-3">
          {(data?.activity || []).map((a) => (
            <li key={a._id} className="flex gap-2.5 text-sm">
              {a.user ? <UserAvatar user={a.user} size="xs" /> : <Sparkles className="size-6 p-1 text-muted-foreground" />}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{a.user?.name || 'Someone'}</span> · {relativeTime(a.createdAt)}
                </p>
                {a.type === 'note' ? (
                  <p className="mt-1 whitespace-pre-wrap rounded-lg bg-muted/60 px-3 py-2">{a.message}</p>
                ) : (
                  <p className="mt-0.5 text-[13px]">{describe(a, owners)}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Create a lead, or view / edit one with its history and notes. */
export function LeadDialog({ open, onOpenChange, organisation, lead, defaultStatus, owners = [], onDelete, onConvert }) {
  const isEdit = Boolean(lead);
  const orgId = organisation._id;
  const create = useCreateLead(orgId);
  const update = useUpdateLead(orgId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) reset(defaults(lead, defaultStatus));
    // Only reset when opening or switching leads, not on every background refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead?._id, defaultStatus, reset]);

  const onSubmit = async (v) => {
    const data = {
      ...v,
      owner: v.owner || null,
      value: v.value === '' ? null : Number(v.value),
      expectedCloseDate: fromInput(v.expectedCloseDate),
      nextFollowUp: fromInput(v.nextFollowUp),
    };
    try {
      if (isEdit) await update.mutateAsync({ leadId: lead._id, data });
      else await create.mutateAsync(data);
      onOpenChange(false);
    } catch {
      /* toast shown */
    }
  };

  const form = (
    <form id="lead-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Lead name" htmlFor="l-name" error={errors.name?.message} required className="sm:col-span-2">
          <Input id="l-name" autoFocus={!isEdit} placeholder="e.g. E-commerce rebuild" aria-invalid={Boolean(errors.name)} {...register('name')} />
        </Field>
        <Field label="Company" htmlFor="l-company">
          <Input id="l-company" {...register('companyName')} />
        </Field>
        <Field label="Contact person" htmlFor="l-contact">
          <Input id="l-contact" {...register('contactPerson')} />
        </Field>
        <Field label="Email" htmlFor="l-email" error={errors.email?.message}>
          <Input id="l-email" type="email" aria-invalid={Boolean(errors.email)} {...register('email')} />
        </Field>
        <Field label="Phone" htmlFor="l-phone">
          <Input id="l-phone" type="tel" {...register('phone')} />
        </Field>
        <Field label="Source" htmlFor="l-source">
          <Input id="l-source" list="lead-sources" placeholder="Website, referral…" {...register('source')} />
          <datalist id="lead-sources">
            {LEAD_SOURCES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="Interested service" htmlFor="l-service">
          <Input id="l-service" placeholder="e.g. Website, ERP" {...register('interestedService')} />
        </Field>
        <Field label="Status" htmlFor="l-status">
          <Select id="l-status" {...register('status')}>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {LEAD_STATUS_META[s]?.label || s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Priority" htmlFor="l-priority">
          <Select id="l-priority" {...register('priority')}>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Lead owner" htmlFor="l-owner">
          <Select id="l-owner" {...register('owner')}>
            <option value="">Unassigned</option>
            {owners.map((o) => (
              <option key={o._id} value={o._id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estimated deal value" htmlFor="l-value" error={errors.value?.message}>
          <Input id="l-value" type="number" min="0" step="any" inputMode="decimal" aria-invalid={Boolean(errors.value)} {...register('value')} />
        </Field>
        <Field label="Next follow-up" htmlFor="l-follow">
          <Input id="l-follow" type="date" {...register('nextFollowUp')} />
        </Field>
        <Field label="Expected closing date" htmlFor="l-close">
          <Input id="l-close" type="date" {...register('expectedCloseDate')} />
        </Field>
        <Field label="Description" htmlFor="l-desc" className="sm:col-span-2">
          <Textarea id="l-desc" rows={3} placeholder="Needs, budget, decision makers…" {...register('description')} />
        </Field>
      </div>
    </form>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isEdit ? 'sm:max-w-2xl lg:max-w-4xl xl:max-w-5xl' : 'sm:max-w-2xl'}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit && <LeadStatusDot status={lead.status} />}
            {isEdit ? lead.name : 'New lead'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? `Created ${formatDate(lead.createdAt, 'd MMM yyyy')}${lead.createdBy?.name ? ` by ${lead.createdBy.name}` : ''} · updated ${relativeTime(lead.updatedAt)}${
                  lead.updatedBy?.name ? ` by ${lead.updatedBy.name}` : ''
                }`
              : `Adds a lead to the ${organisation.name} pipeline.`}
          </DialogDescription>
        </DialogHeader>

        {isEdit && lead.project?._id && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-org/5 px-3 py-2 text-sm">
            <FolderKanban className="size-4 text-org-ink" />
            Converted into
            <Link to={`/projects/${lead.project._id}`} className="font-medium text-org-ink underline-offset-4 hover:underline" onClick={() => onOpenChange(false)}>
              {lead.project.name}
            </Link>
            {lead.convertedAt && <span className="text-muted-foreground">· {formatDate(lead.convertedAt, 'd MMM yyyy')}</span>}
          </div>
        )}

        {isEdit ? (
          <div className="grid max-h-[70dvh] gap-6 overflow-hidden lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="scrollbar-thin overflow-y-auto px-0.5">{form}</div>
            <div className="scrollbar-thin overflow-y-auto border-t pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
              <h3 className="mb-3 flex items-center gap-1.5 font-sans text-sm font-semibold">
                <Pencil className="size-4" /> History &amp; notes
              </h3>
              <Activity orgId={orgId} leadId={lead._id} owners={owners} />
            </div>
          </div>
        ) : (
          <div className="scrollbar-thin max-h-[68dvh] overflow-y-auto px-0.5">{form}</div>
        )}

        <DialogFooter className="sm:justify-between">
          {isEdit && onDelete ? (
            <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => onDelete(lead)}>
              <Trash2 />
              Delete lead
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {isEdit ? 'Close' : 'Cancel'}
            </Button>
            {isEdit && onConvert && (
              <Button variant="outline" onClick={() => onConvert(lead)}>
                <FolderPlus />
                {lead.project?._id ? 'Convert again' : 'Convert to project'}
              </Button>
            )}
            <Button type="submit" form="lead-form" variant="org" loading={isSubmitting} disabled={isEdit && !isDirty}>
              {isEdit ? 'Save changes' : 'Add lead'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
