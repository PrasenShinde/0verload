import { useEffect, useMemo, useState } from 'react';
import { UserMinus } from 'lucide-react';
import { useAssignUsers, useProjectCandidates, useSetMemberRole, useUnassignUser } from '@/hooks/useProjects';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { MultiSelect } from '@/components/common/MultiSelect';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Tooltip } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';

/**
 * Project members and their project role. Candidates are members of the project's organisation;
 * people outside it need an invitation first (Team & access).
 */
export function ManageAccessDialog({ open, onOpenChange, project }) {
  const { data: candidates = [] } = useProjectCandidates(project?._id, { enabled: open });
  const assign = useAssignUsers();
  const unassign = useUnassignUser();
  const setRole = useSetMemberRole();
  const [toAdd, setToAdd] = useState([]);
  const [addRole, setAddRole] = useState('user');
  const [members, setMembers] = useState([]);
  const [managers, setManagers] = useState([]);

  useEffect(() => {
    if (open) {
      setToAdd([]);
      setAddRole('user');
      setMembers(project?.assignedUsers || []);
      setManagers(project?.managers || []);
    }
  }, [open, project]);

  const orgRoleOf = useMemo(() => Object.fromEntries(candidates.map((c) => [c._id, c.orgRole])), [candidates]);
  const memberIds = useMemo(() => new Set(members.map((m) => m._id)), [members]);
  const options = useMemo(
    () =>
      candidates
        .filter((u) => !memberIds.has(u._id))
        .map((u) => ({
          value: u._id,
          label: u.name,
          description: u.orgRole === 'admin' ? `${u.email} · org admin` : u.email,
          prefix: <UserAvatar user={u} size="xs" />,
        })),
    [candidates, memberIds]
  );

  if (!project) return null;

  const apply = (updated) => {
    setMembers(updated.assignedUsers);
    setManagers(updated.managers || []);
  };

  const handleAdd = async () => {
    try {
      apply(await assign.mutateAsync({ id: project._id, userIds: toAdd, role: addRole }));
      setToAdd([]);
    } catch {
      /* toast shown */
    }
  };

  const handleRemove = async (userId) => {
    try {
      apply(await unassign.mutateAsync({ id: project._id, userId }));
    } catch {
      /* toast shown */
    }
  };

  const handleRole = async (userId, role) => {
    try {
      apply(await setRole.mutateAsync({ id: project._id, userId, role }));
    } catch {
      /* toast shown */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Manage access</DialogTitle>
          <DialogDescription>
            Members can open <span className="font-medium text-foreground">{project.name}</span> and work on its todo,
            checklist, notes, calendar, meetings and files. Project admins can also manage members.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="min-w-0 flex-1">
            <MultiSelect
              options={options}
              value={toAdd}
              onChange={setToAdd}
              placeholder="Add people from this organisation"
              emptyText="Everyone in the organisation already has access."
            />
          </div>
          <Select value={addRole} onChange={(e) => setAddRole(e.target.value)} className="sm:w-36" aria-label="Role for new members">
            <option value="user">Member</option>
            <option value="admin">Project admin</option>
          </Select>
          <Button variant="org" onClick={handleAdd} disabled={!toAdd.length} loading={assign.isPending}>
            Give access
          </Button>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">
            Has access <span className="text-muted-foreground">({members.length})</span>
          </p>
          {members.length === 0 ? (
            <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              Only organisation admins can see this project right now.
            </p>
          ) : (
            <ul className="scrollbar-thin max-h-72 divide-y overflow-y-auto rounded-lg border">
              {members.map((m) => (
                <li key={m._id} className="flex items-center gap-3 px-3 py-2.5">
                  <UserAvatar user={m} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {m.name} {orgRoleOf[m._id] === 'admin' && <Badge className="ml-1">Org admin</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                  </div>
                  <Select
                    value={managers.includes(m._id) ? 'admin' : 'user'}
                    onChange={(e) => handleRole(m._id, e.target.value)}
                    disabled={setRole.isPending}
                    aria-label={`Project role of ${m.name}`}
                    className="h-8 w-[136px] text-xs"
                  >
                    <option value="user">Member</option>
                    <option value="admin">Project admin</option>
                  </Select>
                  <Tooltip content="Remove access">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${m.name}`}
                      disabled={unassign.isPending}
                      onClick={() => handleRemove(m._id)}
                    >
                      <UserMinus />
                    </Button>
                  </Tooltip>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
