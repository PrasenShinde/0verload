import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarRange, FolderOpen, ListTodo, Lock, NotebookPen, SearchX, ShieldCheck, Target, Video } from 'lucide-react';
import { orgTheme } from '@/lib/constants';
import { FilesPanel } from '@/components/project-detail/FilesTab';
import { useAuth } from '@/context/AuthContext';
import { useOrganisationMembers, useOrganisations } from '@/hooks/useOrganisations';
import { useOrgAccent } from '@/hooks/useOrgAccent';
import { organisationScope } from '@/api/scope';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { OrgGlyph } from '@/components/common/Brand';
import { EmptyState } from '@/components/common/EmptyState';
import { NotesPanel } from '@/components/workspace/NotesPanel';
import { CalendarPanel } from '@/components/workspace/CalendarPanel';
import { MeetingsTab } from '@/components/project-detail/MeetingsTab';
import { TasksTab } from '@/components/project-detail/TasksTab';
import { LeadsPanel } from '@/components/leads/LeadsPanel';

const TABS = ['notes', 'calendar', 'meetings', 'tasks', 'files', 'leads'];

/**
 * Organisation-level workspace: notes, calendar, meetings, todo and the lead tracker.
 * Admins of the organisation only — the API enforces this on every request; this page just
 * explains it instead of showing empty errors.
 */
export default function OrganisationWorkspacePage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'notes';
  const { isAdmin } = useAuth();
  const { data: orgs, isLoading } = useOrganisations();
  const org = orgs?.find((o) => o.slug === slug);
  const orgAdmin = org?.myRole === 'admin';
  useOrgAccent(org);

  const { data: members = [] } = useOrganisationMembers(org?._id, { enabled: orgAdmin });
  const admins = members.filter((m) => m.orgRole === 'admin');

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-10 w-full max-w-lg" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (!org || !orgAdmin) {
    // Not a member: same "not found" as a missing organisation, so other organisations stay invisible.
    return (
      <EmptyState
        className="mt-10"
        icon={org ? Lock : SearchX}
        title={org ? 'Only admins can open this workspace' : 'Organisation not found'}
        description={
          org
            ? `You’re a member of ${org.name}. Its notes, calendar, meetings, todo, files and leads are for organisation admins.`
            : 'It doesn’t exist, or you’re not a member of it.'
        }
        action={
          <Button asChild variant="outline">
            <Link to={isAdmin ? '/admin' : '/projects'}>Back to projects</Link>
          </Button>
        }
      />
    );
  }

  const scope = organisationScope(org, admins);
  const goTo = (t) => setParams({ tab: t }, { replace: true });

  return (
    <div className="space-y-6">
      <Link to={`/admin?org=${org.slug}`} className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {org.name} projects
      </Link>

      <header className="flex items-center gap-4">
        <OrgGlyph organisation={org} size="lg" className="hidden sm:inline-flex" />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-bold sm:text-4xl">{org.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            Organisation workspace
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="size-3.5 text-org-ink" />
              Visible to {admins.length ? `the ${admins.length} admin${admins.length === 1 ? '' : 's'}` : 'admins'} only
            </span>
            {orgTheme(org).tagline && (
              <>
                <span aria-hidden>·</span>
                {orgTheme(org).tagline}
              </>
            )}
          </p>
        </div>
      </header>

      <Tabs value={tab} onValueChange={goTo}>
        <TabsList className="-mx-4 px-4 sm:mx-0 sm:px-0">
          <TabsTrigger value="notes">
            <NotebookPen />
            Notes
          </TabsTrigger>
          <TabsTrigger value="calendar">
            <CalendarRange />
            Calendar
          </TabsTrigger>
          <TabsTrigger value="meetings">
            <Video />
            Meetings
          </TabsTrigger>
          <TabsTrigger value="tasks">
            <ListTodo />
            Todo
          </TabsTrigger>
          <TabsTrigger value="files">
            <FolderOpen />
            Files
          </TabsTrigger>
          <TabsTrigger value="leads">
            <Target />
            Lead Tracker
          </TabsTrigger>
        </TabsList>

        <TabsContent value="notes">
          <NotesPanel scope={scope} />
        </TabsContent>
        <TabsContent value="calendar">
          <CalendarPanel scope={scope} />
        </TabsContent>
        <TabsContent value="meetings">
          <MeetingsTab scope={scope} />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab scope={scope} />
        </TabsContent>
        <TabsContent value="files">
          <FilesPanel
            scope={scope}
            label={org.name}
            emptyDescription={`Company documents, HR files, agreements and other internal documents for ${org.name}. Only its admins can see them — they don’t appear in any project.`}
          />
        </TabsContent>
        <TabsContent value="leads">
          <LeadsPanel organisation={org} owners={admins} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
