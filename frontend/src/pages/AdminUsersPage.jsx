import { useMemo, useState } from 'react';
import { Eye, Mail, MailPlus, MailWarning, MoreHorizontal, Pencil, RefreshCw, Search, Trash2, UserMinus, UserPlus, Users, XCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useDeleteUser, useUsers } from '@/hooks/useUsers';
import { useInvitationsFor, useResendInvitation, useRevokeInvitation } from '@/hooks/useInvitations';
import { cn, formatDate, relativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/common/UserAvatar';
import { OrgDot } from '@/components/common/Brand';
import { EmptyState } from '@/components/common/EmptyState';
import { RowsSkeleton } from '@/components/common/Loaders';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { UserFormDialog } from '@/components/users/UserFormDialog';
import { InviteDialog, InviteLinkNotice } from '@/components/users/InviteDialog';

function Memberships({ user }) {
  if (!user.memberships?.length) return <span className="text-xs text-muted-foreground">None</span>;
  return (
    <div className="flex flex-col gap-1">
      {user.memberships.map((m) => (
        <span key={m.organisation._id} className="inline-flex items-center gap-1.5 text-xs">
          <OrgDot organisation={m.organisation} />
          <span className="truncate">{m.organisation.name}</span>
          <Badge variant={m.role === 'admin' ? 'admin' : 'default'} className="px-1.5 py-0 text-[10px]">
            {m.role === 'admin' ? 'Admin' : 'Member'}
          </Badge>
        </span>
      ))}
    </div>
  );
}

function ProjectAccess({ user }) {
  if (!user.projects.length) return <span className="text-sm text-muted-foreground">No projects</span>;
  const shown = user.projects.slice(0, 3);
  const rest = user.projects.slice(3);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((p) => (
        <span key={p._id} className="inline-flex max-w-[200px] items-center gap-1.5 rounded-md border bg-background px-2 py-0.5 text-xs font-medium">
          <OrgDot organisation={p.organisation} />
          <span className="truncate">{p.name}</span>
          {p.projectRole === 'admin' && <span className="text-[10px] text-muted-foreground">· admin</span>}
        </span>
      ))}
      {rest.length > 0 && (
        <Tooltip content={rest.map((p) => p.name).join(', ')}>
          <span className="cursor-default rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">+{rest.length} more</span>
        </Tooltip>
      )}
    </div>
  );
}

const STATUS_BADGE = {
  pending: { variant: 'org', label: 'Pending' },
  accepted: { variant: 'success', label: 'Accepted' },
  expired: { variant: 'outline', label: 'Expired' },
  revoked: { variant: 'destructive', label: 'Revoked' },
  delivery_failed: { variant: 'destructive', label: 'Delivery failed' },
};

const DELIVERY_LABEL = {
  pending: 'Not sent yet',
  sent: 'Email delivered to the mail server',
  failed: 'Email delivery failed',
  not_configured: 'Email delivery isn’t configured — link shared by hand',
};

function InvitationDetails({ invitation, onClose }) {
  const inv = invitation;
  const row = (label, value) => (
    <div className="grid grid-cols-[130px_1fr] gap-3 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value || '—'}</dd>
    </div>
  );
  return (
    <Dialog open={Boolean(inv)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invitation details</DialogTitle>
          <DialogDescription>{inv?.email}</DialogDescription>
        </DialogHeader>
        {inv && (
          <dl className="divide-y">
            {row('Status', <Badge variant={(STATUS_BADGE[inv.effectiveStatus] || STATUS_BADGE.pending).variant}>{(STATUS_BADGE[inv.effectiveStatus] || STATUS_BADGE.pending).label}</Badge>)}
            {row('Organisation', inv.organisation?.name)}
            {row('Organisation role', inv.role === 'admin' ? 'Admin' : 'Member')}
            {row('Projects', inv.projects?.length ? inv.projects.map((p) => p.name).join(', ') : 'None')}
            {inv.projects?.length > 0 && row('Project role', inv.projectRole === 'admin' ? 'Project admin' : 'Member')}
            {row('Invited', `${formatDate(inv.createdAt, 'd MMM yyyy, HH:mm')}${inv.invitedBy?.name ? ` by ${inv.invitedBy.name}` : ''}`)}
            {row('Expires', formatDate(inv.expiresAt, 'd MMM yyyy, HH:mm'))}
            {row('Email', `${DELIVERY_LABEL[inv.deliveryStatus] || '—'}${inv.sendCount ? ` · sent ${inv.sendCount}×` : ''}`)}
            {inv.lastSentAt && row('Last sent', formatDate(inv.lastSentAt, 'd MMM yyyy, HH:mm'))}
            {inv.deliveryError && inv.deliveryStatus !== 'sent' && row('Delivery error', inv.deliveryError)}
            {inv.acceptedAt && row('Accepted', formatDate(inv.acceptedAt, 'd MMM yyyy, HH:mm'))}
            {inv.revokedAt && row('Revoked', formatDate(inv.revokedAt, 'd MMM yyyy, HH:mm'))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}

function InvitationsTable({ orgIds, orgFilter }) {
  const { data, isLoading } = useInvitationsFor(orgIds);
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const [revoking, setRevoking] = useState(null);
  const [linkResult, setLinkResult] = useState(null);
  const [details, setDetails] = useState(null);

  const rows = data.filter((i) => orgFilter === 'all' || i.organisation?._id === orgFilter);

  const doResend = async (inv) => {
    try {
      const res = await resend.mutateAsync({ orgId: inv.organisation._id, id: inv._id });
      if (!res.emailSent) setLinkResult(res);
    } catch {
      /* toast shown */
    }
  };

  if (isLoading) return <RowsSkeleton rows={4} />;
  if (!rows.length) {
    return <EmptyState icon={Mail} title="No invitations yet" description="Invite people by email — they choose their own password when they accept." />;
  }

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
        <ul className="divide-y">
          {rows.map((inv) => {
            const status =
              inv.effectiveStatus === 'delivery_failed' && inv.deliveryStatus === 'not_configured'
                ? { variant: 'outline', label: 'Not emailed' }
                : STATUS_BADGE[inv.effectiveStatus] || STATUS_BADGE.pending;
            const open = ['pending', 'expired', 'delivery_failed'].includes(inv.effectiveStatus);
            return (
              <li key={inv._id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {inv.email}
                    <Badge variant={status.variant}>
                      {inv.effectiveStatus === 'delivery_failed' && <MailWarning />}
                      {status.label}
                    </Badge>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <OrgDot organisation={inv.organisation} />
                      {inv.organisation?.name} · {inv.role === 'admin' ? 'Admin' : 'Member'}
                    </span>
                    {inv.projects?.length > 0 && (
                      <span>
                        {inv.projects.map((p) => p.name).join(', ')}
                        {inv.projectRole === 'admin' ? ' (project admin)' : ''}
                      </span>
                    )}
                    <span>
                      Invited {relativeTime(inv.createdAt)}
                      {inv.invitedBy?.name && ` by ${inv.invitedBy.name}`}
                    </span>
                    {['pending', 'delivery_failed'].includes(inv.effectiveStatus) && <span>Expires {formatDate(inv.expiresAt, 'd MMM, HH:mm')}</span>}
                    {inv.acceptedAt && <span>Accepted {formatDate(inv.acceptedAt, 'd MMM yyyy')}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setDetails(inv)}>
                    <Eye />
                    Details
                  </Button>
                  {open && (
                    <>
                    <Button variant="outline" size="sm" onClick={() => doResend(inv)} loading={resend.isPending && resend.variables?.id === inv._id}>
                      <RefreshCw />
                      Resend
                    </Button>
                    {['pending', 'delivery_failed'].includes(inv.effectiveStatus) && (
                      <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setRevoking(inv)}>
                        <XCircle />
                        Revoke
                      </Button>
                    )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`Revoke the invitation for ${revoking?.email}?`}
        description="The link in their email stops working immediately. You can invite them again later."
        confirmLabel="Revoke invitation"
        loading={revoke.isPending}
        onConfirm={() => revoke.mutateAsync({ orgId: revoking.organisation._id, id: revoking._id })}
      />
      <InvitationDetails invitation={details && (data.find((i) => i._id === details._id) || details)} onClose={() => setDetails(null)} />
      <Dialog open={Boolean(linkResult)} onOpenChange={(o) => !o && setLinkResult(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New invitation link</DialogTitle>
            <DialogDescription>The previous link no longer works.</DialogDescription>
          </DialogHeader>
          {linkResult && <InviteLinkNotice result={linkResult} onDone={() => setLinkResult(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function AdminUsersPage() {
  const { adminOrganisations } = useAuth();
  const { data: users, isLoading } = useUsers();
  const deleteUser = useDeleteUser();
  const [tab, setTab] = useState('people');
  const [search, setSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('all');
  const [formUser, setFormUser] = useState(undefined); // undefined = closed, null = create
  const [inviteOpen, setInviteOpen] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users || []).filter(
      (u) =>
        (orgFilter === 'all' || u.memberships.some((m) => m.organisation._id === orgFilter)) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    );
  }, [users, search, orgFilter]);

  const orgIds = adminOrganisations.map((o) => o._id);
  // Removing someone who's also in organisations you don't manage only takes them out of yours.
  const fullDelete = deleting?.manageable;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold sm:text-4xl">Team &amp; access</h1>
          <p className="mt-1.5 text-muted-foreground">
            People in the organisations you administer, their role in each, and which projects they can open.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setFormUser(null)}>
            <UserPlus />
            Add with password
          </Button>
          <Button onClick={() => setInviteOpen(true)}>
            <MailPlus />
            Invite by email
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-lg border bg-card p-1 shadow-sm" role="tablist" aria-label="Team sections">
          {[
            { v: 'people', label: 'People', n: users?.length ?? 0 },
            { v: 'invitations', label: 'Invitations' },
          ].map((t) => (
            <button
              key={t.v}
              role="tab"
              aria-selected={tab === t.v}
              onClick={() => setTab(t.v)}
              className={cn(
                'focus-ring rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                tab === t.v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t.label} {t.n !== undefined && <span className="ml-1 tabular-nums opacity-70">{t.n}</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {adminOrganisations.length > 1 && (
            <Select value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)} className="sm:w-52" aria-label="Filter by organisation">
              <option value="all">All my organisations</option>
              {adminOrganisations.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
          {tab === 'people' && (
            <div className="relative sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email" className="pl-9" aria-label="Search users" />
            </div>
          )}
        </div>
      </div>

      {tab === 'invitations' ? (
        <InvitationsTable orgIds={orgIds} orgFilter={orgFilter} />
      ) : isLoading ? (
        <RowsSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={search ? 'No one matches that search' : 'No one here yet'}
          description={search ? 'Try a different name or email.' : 'Invite your first teammate by email.'}
          action={
            !search && (
              <Button onClick={() => setInviteOpen(true)}>
                <MailPlus />
                Invite by email
              </Button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                <th className="px-5 py-3 font-medium">Person</th>
                <th className="px-5 py-3 font-medium">Organisations &amp; roles</th>
                <th className="px-5 py-3 font-medium">Project access</th>
                <th className="w-12 px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((u) => (
                <tr key={u._id} className="transition-colors hover:bg-muted/30">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <UserAvatar user={u} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {u.name}
                          {u.isSelf && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <Memberships user={u} />
                  </td>
                  <td className="px-5 py-3.5">
                    <ProjectAccess user={u} />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <RowMenu user={u} onEdit={setFormUser} onDelete={setDeleting} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y md:hidden">
            {filtered.map((u) => (
              <li key={u._id} className="space-y-3 p-4">
                <div className="flex items-center gap-3">
                  <UserAvatar user={u} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{u.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  <RowMenu user={u} onEdit={setFormUser} onDelete={setDeleting} />
                </div>
                <Memberships user={u} />
                <ProjectAccess user={u} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <UserFormDialog open={formUser !== undefined} onOpenChange={(o) => !o && setFormUser(undefined)} user={formUser || undefined} />
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} defaultOrganisationId={orgFilter !== 'all' ? orgFilter : undefined} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={fullDelete ? `Delete ${deleting?.name}?` : `Remove ${deleting?.name} from your organisations?`}
        description={
          fullDelete
            ? 'They’ll lose access to every project immediately and won’t be able to log in. Their tasks become unassigned.'
            : 'They also belong to organisations you don’t manage, so their account stays. They lose access to your organisations and their projects.'
        }
        confirmLabel={fullDelete ? 'Delete user' : 'Remove'}
        loading={deleteUser.isPending}
        onConfirm={() => deleteUser.mutateAsync(deleting._id)}
      />
    </div>
  );
}

function RowMenu({ user, onEdit, onDelete }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={() => onEdit(user)}>
          <Pencil />
          Edit roles and access
        </DropdownMenuItem>
        {!user.isSelf && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => onDelete(user)}>
              {user.manageable ? <Trash2 /> : <UserMinus />}
              {user.manageable ? 'Delete user' : 'Remove from my organisations'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
