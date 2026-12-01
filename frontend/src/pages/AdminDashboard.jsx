import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, FolderKanban, FolderPlus, ListTodo, Plus, Search, Target, Users } from 'lucide-react';
import { useOrganisationMembers } from '@/hooks/useOrganisations';
import { useAuth } from '@/context/AuthContext';
import { useOrganisations } from '@/hooks/useOrganisations';
import { useProjects } from '@/hooks/useProjects';
import { useOrgAccent } from '@/hooks/useOrgAccent';
import { orgTheme } from '@/lib/constants';
import { OrgGlyph } from '@/components/common/Brand';
import { EmptyState } from '@/components/common/EmptyState';
import { ProjectGridSkeleton } from '@/components/common/Loaders';
import { ProjectCard } from '@/components/projects/ProjectCard';
import { ProjectFormDialog } from '@/components/projects/ProjectFormDialog';
import { useProjectActions } from '@/components/projects/useProjectActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3.5 shadow-soft">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-org/10 text-org-ink">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="font-display text-2xl font-bold tabular-nums leading-tight">{value ?? '—'}</p>
        {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const actions = useProjectActions();

  const { isOrgAdmin } = useAuth();
  const { data: orgs, isLoading: orgsLoading } = useOrganisations();
  const org = orgs?.find((o) => o.slug === params.get('org')) || orgs?.[0];
  const orgAdmin = isOrgAdmin(org?._id);
  useOrgAccent(org);
  // Switching organisation in the sidebar starts a fresh search.
  useEffect(() => setSearch(''), [org?.slug]);

  const { data: projects, isLoading } = useProjects(org?._id, { enabled: Boolean(org) });
  const { data: members } = useOrganisationMembers(org?._id, { enabled: Boolean(org) && orgAdmin });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects || [];
    return (projects || []).filter(
      (p) => p.name.toLowerCase().includes(q) || p.clientName.toLowerCase().includes(q)
    );
  }, [projects, search]);

  const summary = useMemo(() => {
    const list = projects || [];
    const openTasks = list.reduce((n, p) => n + (p.taskStats.total - p.taskStats.completed), 0);
    const people = new Set(list.flatMap((p) => p.assignedUsers.map((u) => u._id))).size;
    const total = list.reduce((n, p) => n + p.taskStats.total, 0);
    const done = list.reduce((n, p) => n + p.taskStats.completed, 0);
    return { openTasks, people, completion: total ? Math.round((done / total) * 100) : null, done, total };
  }, [projects]);

  // The organisation picked in the sidebar is the page's context; there's no second switcher here.
  if (orgsLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="space-y-2">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[74px] rounded-xl" />
          ))}
        </div>
        <ProjectGridSkeleton />
      </div>
    );
  }

  if (!org) {
    return <EmptyState className="mt-10" icon={FolderKanban} title="No organisations yet" description="You’ll see an organisation here once you’re added to one." />;
  }

  const teamCount = orgAdmin ? members?.length : summary.people;
  const tagline = orgTheme(org).tagline;

  return (
    <div className="space-y-8">
      {org && (
        <section aria-labelledby="org-heading" className="space-y-6">
          <header className="flex items-center gap-4">
            <OrgGlyph organisation={org} size="lg" />
            <div className="min-w-0">
              <h1 id="org-heading" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-bold sm:text-4xl">
                <span className="truncate">{org.name}</span>
                <Badge variant={orgAdmin ? 'org' : 'outline'} className="font-sans">
                  {orgAdmin ? 'Admin' : 'Member'}
                </Badge>
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {tagline ? `${tagline} · ` : ''}
                {orgAdmin ? 'You manage this organisation’s projects, people and leads.' : 'Projects you’ve been added to in this organisation.'}
              </p>
            </div>
          </header>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={FolderKanban} label="Total projects" value={projects?.length} />
            <StatCard icon={ListTodo} label="Open tasks" value={projects ? summary.openTasks : undefined} />
            <StatCard
              icon={Users}
              label="Team members"
              value={teamCount}
              hint={orgAdmin ? `${members?.filter((m) => m.orgRole === 'admin').length ?? '—'} admins` : 'On your projects'}
            />
            <StatCard
              icon={CheckCircle2}
              label="Tasks completed"
              value={summary.completion === null ? '—' : `${summary.completion}%`}
              hint={summary.total ? `${summary.done} of ${summary.total}` : 'No tasks yet'}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects or clients"
                className="pl-9"
                aria-label="Search projects"
              />
            </div>
            {orgAdmin && (
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                <Button variant="outline" asChild>
                  <Link to={`/organisations/${org.slug}?tab=notes`}>
                    <FolderKanban />
                    Workspace
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to={`/organisations/${org.slug}?tab=leads`}>
                    <Target />
                    Leads
                  </Link>
                </Button>
                <Button variant="org" onClick={() => setCreateOpen(true)}>
                  <Plus />
                  Create project
                </Button>
              </div>
            )}
          </div>

          {isLoading ? (
            <ProjectGridSkeleton />
          ) : filtered.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((project) => (
                <ProjectCard
                  key={project._id}
                  project={project}
                  onEdit={actions.onEdit}
                  onManageAccess={project.myRole === 'admin' ? actions.onManageAccess : undefined}
                  onDelete={orgAdmin ? actions.onDelete : undefined}
                />
              ))}
            </div>
          ) : search ? (
            <EmptyState
              icon={Search}
              title="No matching projects"
              description={`Nothing in ${org.name} matches “${search}”. Try a project or client name.`}
              action={
                <Button variant="outline" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={FolderPlus}
              title={orgAdmin ? `${org.name} has no projects yet` : `No projects for you in ${org.name} yet`}
              description={
                orgAdmin
                  ? 'Create the first one, then give your team access to it.'
                  : 'An admin of this organisation needs to add you to a project.'
              }
              action={
                orgAdmin && (
                  <Button variant="org" onClick={() => setCreateOpen(true)}>
                    <Plus />
                    Create project
                  </Button>
                )
              }
            />
          )}
        </section>
      )}

      {orgAdmin && <ProjectFormDialog open={createOpen} onOpenChange={setCreateOpen} defaultOrganisationId={org?._id} />}
      {actions.dialogs}
    </div>
  );
}
