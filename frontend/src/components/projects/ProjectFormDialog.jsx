import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ListChecks, Plus, RotateCcw, Target, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { useAuth } from '@/context/AuthContext';
import { useOrganisationMembers, useOrganisations } from '@/hooks/useOrganisations';
import { useCreateProject, useUpdateProject } from '@/hooks/useProjects';
import { useChecklistTemplates } from '@/hooks/useChecklist';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field, Label } from '@/components/ui/field';
import { MultiSelect } from '@/components/common/MultiSelect';
import { UserAvatar } from '@/components/common/UserAvatar';

const schema = z.object({
  name: z.string().trim().min(1, 'Give the project a name').max(120),
  clientName: z.string().trim().min(1, 'Enter the client’s name').max(120),
  organisation: z.string().min(1, 'Choose an organisation'),
  description: z.string().max(5000, 'Keep the description under 5000 characters'),
  assignedUserIds: z.array(z.string()),
  projectType: z.string(),
  clientContact: z.string().trim().max(120),
  clientEmail: z.union([z.literal(''), z.string().trim().email('Enter a valid email address')]),
  clientPhone: z.string().trim().max(40),
  category: z.string().trim().max(160),
});

/** Picks the checklist template that best matches a lead's "interested service". */
function guessTemplate(templates, service = '') {
  const s = service.toLowerCase();
  if (!s) return null;
  return (
    templates.find((t) => s.includes(t.key.toLowerCase())) ||
    templates.find((t) => t.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && s.includes(w))) ||
    null
  );
}

/** Reviews / edits the checklist that the chosen project type pre-fills. */
function ChecklistEditor({ items, onChange, onReset, templateName }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    onChange([...items, title]);
    setDraft('');
  };
  const move = (i, dir) => {
    const next = [...items];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <Label className="flex items-center gap-1.5">
          <ListChecks className="size-4 text-org-ink" />
          Checklist <span className="font-normal text-muted-foreground">({items.length} items{templateName ? ` from ${templateName}` : ''})</span>
        </Label>
        {onReset && (
          <Button type="button" variant="ghost" size="sm" onClick={onReset}>
            <RotateCcw />
            Reset
          </Button>
        )}
      </div>
      <ol className="scrollbar-thin max-h-56 space-y-1 overflow-y-auto">
        {items.map((title, i) => (
          <li key={`${i}-${title}`} className="group flex items-center gap-1 rounded-md bg-card px-2 py-1 shadow-sm">
            <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
            <Input
              defaultValue={title}
              aria-label={`Checklist item ${i + 1}`}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== title) onChange(items.map((t, j) => (j === i ? v : t)));
              }}
              className="h-7 border-transparent bg-transparent px-1.5 text-sm shadow-none focus-visible:border-input"
            />
            <Button type="button" variant="ghost" size="icon-sm" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
              <ArrowUp />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-7"
              disabled={i === items.length - 1}
              onClick={() => move(i, 1)}
              aria-label="Move down"
            >
              <ArrowDown />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" className="size-7" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${title}`}>
              <X />
            </Button>
          </li>
        ))}
        {items.length === 0 && <li className="px-2 py-2 text-xs text-muted-foreground">No items — add some below.</li>}
      </ol>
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
          placeholder="Add an item"
          aria-label="New checklist item"
          className="h-9"
        />
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={add} disabled={!draft.trim()}>
          <Plus />
          Add
        </Button>
      </div>
    </div>
  );
}

/**
 * Create (organisation admins) or edit (project admins / members) a project.
 * Creating: pick a project type and its checklist template is loaded for review before saving.
 */
/**
 * `lead` (optional): converts a CRM lead. The form is prefilled from the lead and the project is
 * created through the same API, which links it to the lead and marks the lead as won.
 */
export function ProjectFormDialog({ open, onOpenChange, project, defaultOrganisationId, onCreated, lead }) {
  const { isOrgAdmin, adminOrganisations } = useAuth();
  const isEdit = Boolean(project);
  const { data: orgsData } = useOrganisations();
  // Only organisations where you're an admin can receive new (or moved) projects.
  const orgs = (orgsData || []).filter((o) => o.myRole === 'admin');
  const firstOrgId = orgs[0]?._id;
  // Conversions show their own toast (with a link to the new project).
  const createProject = useCreateProject({ successToast: !lead });
  const updateProject = useUpdateProject();
  const { data: templates = [] } = useChecklistTemplates({ enabled: open && !isEdit });
  const [checklist, setChecklist] = useState([]);
  const [showClient, setShowClient] = useState(false);
  // Lead conversion: an existing project for this lead (from the lead itself or a 409 from the API).
  const [conflict, setConflict] = useState(null);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const isConversion = Boolean(lead) && !isEdit;

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!open) return;
    const leadOrg = lead?.organisation?._id || lead?.organisation;
    reset({
      name: project?.name ?? lead?.name ?? '',
      clientName: project?.clientName ?? (lead ? lead.companyName || lead.contactPerson || lead.name : ''),
      organisation: project?.organisation?._id ?? leadOrg ?? defaultOrganisationId ?? firstOrgId ?? '',
      description: project?.description ?? lead?.description ?? '',
      assignedUserIds: [],
      projectType: '',
      clientContact: project?.clientContact ?? lead?.contactPerson ?? '',
      clientEmail: project?.clientEmail ?? lead?.email ?? '',
      clientPhone: project?.clientPhone ?? lead?.phone ?? '',
      category: project?.category ?? lead?.interestedService ?? '',
    });
    setChecklist([]);
    setShowClient(Boolean(lead || project?.clientContact || project?.clientEmail || project?.clientPhone || project?.category));
    setConflict(lead?.project ? { _id: lead.project._id || lead.project, name: lead.project.name || 'a project' } : null);
    setConfirmDuplicate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project, defaultOrganisationId, firstOrgId, reset, lead?._id]);

  // Conversion: preselect the project type that matches the lead's interested service.
  useEffect(() => {
    if (!open || !isConversion || !templates.length) return;
    const t = guessTemplate(templates, lead.interestedService);
    if (t) {
      setValue('projectType', t.key);
      setChecklist(t.items);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isConversion, templates.length, lead?._id]);

  const organisation = watch('organisation');
  const projectType = watch('projectType');
  const template = templates.find((t) => t.key === projectType);
  const canMove = isEdit && isOrgAdmin(project?.organisation?._id) && adminOrganisations.length > 1;

  const { data: members = [] } = useOrganisationMembers(organisation, { enabled: open && !isEdit && isOrgAdmin(organisation) });

  const memberOptions = useMemo(
    () =>
      members.map((u) => ({
        value: u._id,
        label: u.name,
        description: u.orgRole === 'admin' ? `${u.email} · org admin` : u.email,
        prefix: <UserAvatar user={u} size="xs" />,
      })),
    [members]
  );

  const chooseType = (key) => {
    setValue('projectType', key);
    setChecklist(templates.find((t) => t.key === key)?.items ?? []);
  };

  const onSubmit = async (values) => {
    const client = {
      clientContact: values.clientContact,
      clientEmail: values.clientEmail,
      clientPhone: values.clientPhone,
      category: values.category,
    };
    try {
      if (isEdit) {
        const data = { name: values.name, clientName: values.clientName, description: values.description, ...client };
        if (canMove && values.organisation !== project.organisation?._id) data.organisation = values.organisation;
        await updateProject.mutateAsync({ id: project._id, data });
      } else {
        const { projectType: type, clientContact, clientEmail, clientPhone, category, ...rest } = values;
        const created = await createProject.mutateAsync({
          ...rest,
          ...client,
          ...(type ? { projectType: type, checklist } : checklist.length ? { checklist } : {}),
          ...(isConversion && { leadId: lead._id, allowDuplicateConversion: Boolean(conflict && confirmDuplicate) }),
        });
        onCreated?.(created);
      }
      onOpenChange(false);
    } catch (err) {
      // Someone converted the lead in the meantime: show the existing project and ask for confirmation.
      const details = err?.response?.data?.error?.details;
      if (isConversion && details?.code === 'LEAD_ALREADY_CONVERTED') {
        setConflict(details.existingProject || { _id: null, name: 'another project' });
        setConfirmDuplicate(false);
      }
    }
  };
  const blocked = isConversion && conflict && !confirmDuplicate;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isConversion && <Target className="size-5 text-org-ink" />}
            {isEdit ? 'Edit project' : isConversion ? 'Convert lead to project' : 'Create project'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Changes are visible to everyone on the project.'
              : isConversion
                ? `Prefilled from “${lead.name}”. Review the details, pick a project type and the team, then create. The lead is marked Won and linked to the project.`
                : 'Pick a project type to start from its checklist, then review it before creating.'}
          </DialogDescription>
        </DialogHeader>

        {isConversion && conflict && (
          <div className="flex gap-3 rounded-lg border border-status-pending/40 bg-status-pending/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-status-pending" />
            <div className="space-y-2">
              <p>
                This lead was already converted into{' '}
                {conflict._id ? (
                  <Link to={`/projects/${conflict._id}`} className="font-medium text-org-ink underline-offset-4 hover:underline" onClick={() => onOpenChange(false)}>
                    {conflict.name}
                  </Link>
                ) : (
                  <span className="font-medium">{conflict.name}</span>
                )}
                . Open that project, or confirm to create another one.
              </p>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox checked={confirmDuplicate} onCheckedChange={(v) => setConfirmDuplicate(Boolean(v))} />
                <span>Yes, create a second project for this lead</span>
              </label>
            </div>
          </div>
        )}

        <form id="project-form" onSubmit={handleSubmit(onSubmit)} noValidate className="scrollbar-thin max-h-[68dvh] space-y-4 overflow-y-auto px-0.5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Project name" htmlFor="p-name" error={errors.name?.message} required>
              <Input id="p-name" autoFocus aria-invalid={Boolean(errors.name)} {...register('name')} />
            </Field>
            <Field label="Client name" htmlFor="p-client" error={errors.clientName?.message} required>
              <Input id="p-client" aria-invalid={Boolean(errors.clientName)} {...register('clientName')} />
            </Field>
          </div>

          {(!isEdit || canMove) && (
            <Field label="Organisation" htmlFor="p-org" error={errors.organisation?.message} required hint={isConversion ? 'A lead becomes a project in its own organisation.' : undefined}>
              <Select id="p-org" {...register('organisation')}>
                {orgs.filter((o) => !isConversion || o._id === (lead.organisation?._id || lead.organisation)).map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label="Description" htmlFor="p-desc" error={errors.description?.message}>
            <Textarea
              id="p-desc"
              rows={3}
              placeholder="What is this project about? Goals, scope, key dates…"
              {...register('description')}
            />
          </Field>

          <div className="rounded-lg border">
            <button
              type="button"
              onClick={() => setShowClient((v) => !v)}
              aria-expanded={showClient}
              className="focus-ring flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium"
            >
              Client details <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
              <ChevronDown className={`ml-auto size-4 transition-transform ${showClient ? 'rotate-180' : ''}`} />
            </button>
            {showClient && (
              <div className="grid gap-4 border-t p-3 sm:grid-cols-2">
                <Field label="Client contact" htmlFor="p-contact">
                  <Input id="p-contact" {...register('clientContact')} />
                </Field>
                <Field label="Client email" htmlFor="p-cemail" error={errors.clientEmail?.message}>
                  <Input id="p-cemail" type="email" aria-invalid={Boolean(errors.clientEmail)} {...register('clientEmail')} />
                </Field>
                <Field label="Client phone" htmlFor="p-cphone">
                  <Input id="p-cphone" type="tel" {...register('clientPhone')} />
                </Field>
                <Field label="Project category" htmlFor="p-cat">
                  <Input id="p-cat" placeholder="e.g. Website, ERP" {...register('category')} />
                </Field>
              </div>
            )}
          </div>

          {!isEdit && (
            <>
              <Field label="Project type" htmlFor="p-type" hint="Loads a standard checklist you can edit below.">
                <Select id="p-type" value={projectType} onChange={(e) => chooseType(e.target.value)}>
                  <option value="">No type — start without a checklist</option>
                  {templates.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              </Field>

              {projectType && (
                <ChecklistEditor
                  items={checklist}
                  onChange={setChecklist}
                  onReset={() => setChecklist(template?.items ?? [])}
                  templateName={template?.name}
                />
              )}

              <Field
                label="Give access to"
                htmlFor="p-members"
                hint="Members of this organisation. Organisation admins can always open the project; add them here to make them assignable."
              >
                <Controller
                  control={control}
                  name="assignedUserIds"
                  render={({ field }) => (
                    <MultiSelect
                      id="p-members"
                      options={memberOptions}
                      value={field.value || []}
                      onChange={field.onChange}
                      placeholder="Choose people"
                      emptyText="No members yet — invite people from Team & access."
                    />
                  )}
                />
              </Field>
            </>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="project-form" variant="org" loading={isSubmitting} disabled={blocked}>
            {isEdit ? 'Save changes' : isConversion ? (conflict ? 'Create another project' : 'Convert to project') : 'Create project'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
