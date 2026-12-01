import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Check, Copy, MailCheck, MailWarning } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useProjects } from '@/hooks/useProjects';
import { useCreateInvitation } from '@/hooks/useInvitations';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/field';
import { MultiSelect } from '@/components/common/MultiSelect';
import { OrgDot } from '@/components/common/Brand';

const schema = z.object({
  email: z.string().trim().min(1, 'Enter an email').email('Enter a valid email address'),
  organisation: z.string().min(1, 'Choose an organisation'),
  role: z.enum(['user', 'admin']),
  projectIds: z.array(z.string()),
  projectRole: z.enum(['user', 'admin']),
});

/** Shows the accept link when the email couldn't be sent (no provider configured, or delivery failed). */
export function InviteLinkNotice({ result, onDone }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.acceptUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copy failed — select the link and copy it manually.');
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex gap-3 rounded-lg border border-status-pending/40 bg-status-pending/10 p-3 text-sm">
        <MailWarning className="mt-0.5 size-5 shrink-0 text-status-pending" />
        <div>
          <p className="font-medium">The invitation was created, but the email wasn’t sent.</p>
          <p className="mt-0.5 text-muted-foreground">
            {(result.emailError || 'Email delivery isn’t set up on the server').replace(/\.?$/, '.')} Share this link with{' '}
            <span className="font-medium text-foreground">{result.invitation.email}</span> yourself. It works only for that
            email address.
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Input readOnly value={result.acceptUrl} onFocus={(e) => e.target.select()} aria-label="Invitation link" className="font-mono text-xs" />
        <Button variant="outline" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </div>
  );
}

export function InviteDialog({ open, onOpenChange, defaultOrganisationId }) {
  const { adminOrganisations } = useAuth();
  const { data: projects = [] } = useProjects(undefined, { enabled: open });
  const createInvitation = useCreateInvitation();
  const [result, setResult] = useState(null);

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
    setResult(null);
    reset({
      email: '',
      organisation: defaultOrganisationId || adminOrganisations[0]?._id || '',
      role: 'user',
      projectIds: [],
      projectRole: 'user',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset, defaultOrganisationId]);

  const organisation = watch('organisation');
  const selectedProjects = watch('projectIds') || [];
  const projectOptions = useMemo(
    () =>
      projects
        .filter((p) => p.organisation?._id === organisation)
        .map((p) => ({ value: p._id, label: p.name, description: p.clientName, prefix: <OrgDot organisation={p.organisation} /> })),
    [projects, organisation]
  );

  const onSubmit = async (values) => {
    try {
      const res = await createInvitation.mutateAsync({
        orgId: values.organisation,
        data: { email: values.email, role: values.role, projectIds: values.projectIds, projectRole: values.projectRole },
      });
      if (res.emailSent) onOpenChange(false);
      else setResult(res);
    } catch {
      /* toast shown */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MailCheck className="size-5 text-org-ink" />
            Invite by email
          </DialogTitle>
          <DialogDescription>
            They get an email with a link to accept. New people set their own password; people with an account just log in.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <InviteLinkNotice result={result} onDone={() => onOpenChange(false)} />
        ) : (
          <>
            <form id="invite-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <Field label="Email" htmlFor="i-email" error={errors.email?.message} required>
                <Input id="i-email" type="email" autoFocus autoComplete="off" placeholder="name@company.com" aria-invalid={Boolean(errors.email)} {...register('email')} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Organisation" htmlFor="i-org" error={errors.organisation?.message} required>
                  <Select
                    id="i-org"
                    {...register('organisation', {
                      onChange: () => setValue('projectIds', []),
                    })}
                  >
                    {adminOrganisations.map((o) => (
                      <option key={o._id} value={o._id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Organisation role" htmlFor="i-role">
                  <Select id="i-role" {...register('role')}>
                    <option value="user">Member</option>
                    <option value="admin">Admin</option>
                  </Select>
                </Field>
              </div>
              <Field label="Projects" htmlFor="i-projects" hint="Optional. They’ll get access when they accept.">
                <Controller
                  control={control}
                  name="projectIds"
                  render={({ field }) => (
                    <MultiSelect
                      id="i-projects"
                      options={projectOptions}
                      value={field.value || []}
                      onChange={field.onChange}
                      placeholder="Choose projects"
                      emptyText="This organisation has no projects yet."
                    />
                  )}
                />
              </Field>
              {selectedProjects.length > 0 && (
                <Field label="Project role" htmlFor="i-prole" hint="Applies to the projects above. Project admins can manage members and the checklist.">
                  <Select id="i-prole" {...register('projectRole')}>
                    <option value="user">Member</option>
                    <option value="admin">Project admin</option>
                  </Select>
                </Field>
              )}
              <p className="text-xs text-muted-foreground">
                The email comes from Overload &lt;sale@rubikswork.com&gt;. The link expires in 48 hours and works once; nothing is granted until they accept.
              </p>
            </form>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" form="invite-form" variant="org" loading={isSubmitting}>
                Send invitation
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
