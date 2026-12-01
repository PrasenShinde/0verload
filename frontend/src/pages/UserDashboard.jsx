import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { FolderLock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useProjects } from '@/hooks/useProjects';
import { orgStyle } from '@/lib/constants';
import { greeting } from '@/lib/utils';
import { OrgGlyph } from '@/components/common/Brand';
import { EmptyState } from '@/components/common/EmptyState';
import { ProjectGridSkeleton } from '@/components/common/Loaders';
import { ProjectCard } from '@/components/projects/ProjectCard';
import { useProjectActions } from '@/components/projects/useProjectActions';

export default function UserDashboard() {
  const { user } = useAuth();
  const { hash } = useLocation();
  const { data: projects, isLoading } = useProjects();
  const actions = useProjectActions();

  const groups = useMemo(() => {
    const map = new Map();
    (projects || []).forEach((p) => {
      const org = p.organisation;
      if (!map.has(org._id)) map.set(org._id, { org, projects: [] });
      map.get(org._id).projects.push(p);
    });
    return [...map.values()].sort((a, b) => (a.org.order ?? 0) - (b.org.order ?? 0));
  }, [projects]);

  // Sidebar links jump to an organisation section via #slug.
  useEffect(() => {
    if (!hash || isLoading) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, isLoading]);

  const openTasks = (projects || []).reduce((n, p) => n + (p.taskStats.total - p.taskStats.completed), 0);
  const firstName = user?.name?.split(' ')[0];

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">
          {greeting()}, {firstName}
        </h1>
        <p className="mt-1.5 text-muted-foreground">
          {isLoading
            ? 'Loading your projects…'
            : projects?.length
              ? `You have ${projects.length} ${projects.length === 1 ? 'project' : 'projects'} with ${openTasks} open ${openTasks === 1 ? 'task' : 'tasks'}.`
              : 'Your projects will appear here.'}
        </p>
      </div>

      {isLoading ? (
        <ProjectGridSkeleton count={3} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={FolderLock}
          title="You don’t have any projects yet"
          description="An admin needs to give you access. Once they do, your projects show up here grouped by organisation."
        />
      ) : (
        groups.map(({ org, projects: list }) => (
          <section key={org._id} id={org.slug} style={orgStyle(org)} className="scroll-mt-24 space-y-4">
            <div className="flex items-center gap-3">
              <OrgGlyph organisation={org} />
              <div>
                <h2 className="text-xl font-bold">{org.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {list.length} {list.length === 1 ? 'project' : 'projects'}
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((p) => (
                <ProjectCard key={p._id} project={p} onEdit={actions.onEdit} />
              ))}
            </div>
          </section>
        ))
      )}
      {actions.dialogs}
    </div>
  );
}
