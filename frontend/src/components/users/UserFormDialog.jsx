import { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '@/context/AuthContext';
import { useProjects } from '@/hooks/useProjects';
import { useCreateUser, useUpdateUser } from '@/hooks/useUsers';
import { orgVars } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Label } from '@/components/ui/field';
import { MultiSelect } from '@/components/common/MultiSelect';
import { OrgDot, OrgGlyph } from '@/components/common/Brand';

const makeSchema = (isEdit, canEditAccount) =>
  z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().min(1, 'Enter an email').email('Enter a valid email address'),
    password:
      isEdit || !canEditAccount
        ? z.union([z.literal(''), z.string().min(8, 'Password must be at least 8 characters')])
        : z.string().min(8, 'Password must be at least 8 characters'),
    // { [organisationId]: 'none' | 'user' | 'admin' } for the organisations you administer
    roles: z.record(z.enum(['none', 'user', 'admin'])),
    projectIds: z.array(z.string()),
  });

const ROLE_OPTIONS = [
  { value: 'none', label: 'No access' },
  { value: 'user', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];

/**
 * Add a user with a password, or edit someone's roles and project access.
 * Only organisations you administer are shown or changed; account details (name, email, password)
 * are locked when the person also belongs to organisations you don't manage.
 */
export function UserFormDialog({ open, onOpenChange, user }) {
  const isEdit = Boolean(user);
  const { adminOrganisations } = useAuth();
  const isSelf = isEdit && user.isSelf;
  const canEditAccount = !isEdit || user.manageable;
  const { data: projects = [] } = useProjects(undefined, { enabled: open });
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(makeSchema(isEdit, canEditAccount)) });

  useEffect(() => {
    if (!open) return;
    const current = Object.fromEntries((user?.memberships || []).map((m) => [m.organisation._id, m.role]));
    reset({
      name: user?.name ?? '',
      email: user?.email ?? '',
      password: '',
      roles: Object.fromEntries(adminOrganisations.map((o) => [o._id, current[o._id] || 'none'])),
      projectIds: user?.projects?.map((p) => p._id) ?? [],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user, reset]);

  const roles = watch('roles') || {};
  const adminOrgIds = new Set(adminOrganisations.map((o) => o._id));

  // Projects in organisations you administer where this person has (or will have) a role.
  const projectOptions = useMemo(
    () =>
      projects
        .filter((p) => adminOrgIds.has(p.organisation?._id) && roles[p.organisation._id] && roles[p.organisation._id] !== 'none')
        .sort((a, b) => (a.organisation?.order ?? 0) - (b.organisation?.order ?? 0) || a.name.localeCompare(b.name))
        .map((p) => ({
          value: p._id,
          label: p.name,
          description: p.clientName,
          group: p.organisation?.name,
          prefix: <OrgDot organisation={p.organisation} />,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, JSON.stringify(roles)]
  );

  const onSubmit = async (values) => {
    const memberships = Object.entries(values.roles)
      .filter(([, role]) => role !== 'none')
      .map(([organisation, role]) => ({ organisation, role }));
    const allowedProjects = new Set(projectOptions.map((o) => o.value));
    const data = { memberships, projectIds: values.projectIds.filter((id) => allowedProjects.has(id)) };
    if (canEditAccount) {
      data.name = values.name;
      data.email = values.email;
      if (values.password) data.password = values.password;
    }
    try {
      if (isEdit) await updateUser.mutateAsync({ id: user._id, data });
      else await createUser.mutateAsync(data);
      onOpenChange(false);
    } catch {
      /* toast shown */
    }
  };

  const noRole = Object.values(roles).every((r) => r === 'none');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${user.name}` : 'Add a user'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Roles are per organisation. You can only change organisations you administer.'
              : 'Creates the account with a password you share with them. To let them set their own, use “Invite by email”.'}
          </DialogDescription>
        </DialogHeader>

        <form id="user-form" onSubmit={handleSubmit(onSubmit)} noValidate className="scrollbar-thin max-h-[65dvh] space-y-4 overflow-y-auto px-0.5">
          {!canEditAccount && (
            <p className="rounded-lg border bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
              {user.name} also belongs to organisations you don’t manage, so only they can change their name, email or password.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="u-name" error={errors.name?.message} required>
              <Input id="u-name" autoFocus disabled={!canEditAccount} aria-invalid={Boolean(errors.name)} {...register('name')} />
            </Field>
            <Field label="Email" htmlFor="u-email" error={errors.email?.message} required>
              <Input
                id="u-email"
                type="email"
                autoComplete="off"
                disabled={!canEditAccount}
                aria-invalid={Boolean(errors.email)}
                {...register('email')}
              />
            </Field>
            {canEditAccount && (
              <Field
                label={isEdit ? 'New password' : 'Password'}
                htmlFor="u-pass"
                error={errors.password?.message}
                hint={isEdit ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}
                required={!isEdit}
                className="sm:col-span-2"
              >
                <Input id="u-pass" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...register('password')} />
              </Field>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Role in each organisation</Label>
            <Controller
              control={control}
              name="roles"
              render={({ field }) => (
                <div className="divide-y rounded-lg border">
                  {adminOrganisations.map((org) => {
                    const value = field.value?.[org._id] || 'none';
                    const lockedSelf = isSelf && value === 'admin';
                    return (
                      <div key={org._id} className="flex flex-wrap items-center gap-3 px-3 py-2.5" style={orgVars(org)}>
                        <OrgGlyph organisation={org} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{org.name}</span>
                        <div className="inline-flex rounded-lg border bg-card p-0.5" role="radiogroup" aria-label={`Role in ${org.name}`}>
                          {ROLE_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              role="radio"
                              aria-checked={value === opt.value}
                              disabled={lockedSelf && opt.value !== 'admin'}
                              onClick={() => field.onChange({ ...field.value, [org._id]: opt.value })}
                              className={cn(
                                'focus-ring rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                                value === opt.value ? 'bg-org text-org-foreground' : 'text-muted-foreground hover:text-foreground'
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            />
            <p className="text-xs text-muted-foreground">
              {isSelf ? 'You can’t remove your own admin role. ' : ''}Admins manage the organisation, its projects, workspace and leads.
            </p>
          </div>

          <Field label="Project access" htmlFor="u-projects" hint="Projects in organisations where they have a role.">
            <Controller
              control={control}
              name="projectIds"
              render={({ field }) => (
                <MultiSelect
                  id="u-projects"
                  options={projectOptions}
                  value={(field.value || []).filter((id) => projectOptions.some((o) => o.value === id))}
                  onChange={field.onChange}
                  placeholder="Choose projects"
                  emptyText="Give them a role in an organisation first."
                />
              )}
            />
          </Field>
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={isSubmitting} disabled={!isEdit && noRole}>
            {isEdit ? 'Save changes' : 'Add user'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
