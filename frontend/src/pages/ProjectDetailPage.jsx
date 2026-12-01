import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarRange,
  CheckSquare,
  FileText,
  LayoutDashboard,
  ListTodo,
  Lock,
  MessagesSquare,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  SearchX,
  Trash2,
  UserPlus,
  Video,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useProject } from '@/hooks/useProjects';
import { useOrgAccent } from '@/hooks/useOrgAccent';
import { formatDate } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { OrgGlyph } from '@/components/common/Brand';
import { AvatarStack } from '@/components/common/UserAvatar';
import { EmptyState } from '@/components/common/EmptyState';
import { useProjectActions } from '@/components/projects/useProjectActions';
import { OverviewTab } from '@/components/project-detail/OverviewTab';
import { TasksTab } from '@/components/project-detail/TasksTab';
import { FilesTab } from '@/components/project-detail/FilesTab';
import { MeetingsTab } from '@/components/project-detail/MeetingsTab';
import { ChecklistTab } from '@/components/project-detail/ChecklistTab';
import { NotesPanel } from '@/components/workspace/NotesPanel';
import { CalendarPanel } from '@/components/workspace/CalendarPanel';
import { Badge } from '@/components/ui/badge';
import { projectScope } from '@/api/scope';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { useChatUnread } from '@/hooks/useNotifications';

const TABS = ['overview', 'tasks', 'checklist', 'notes', 'calendar', 'meetings', 'files', 'chat'];

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-4 w-32" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-14 rounded-2xl" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-4 w-48" />
        </div>
      </div>
      <Skeleton className="h-10 w-full max-w-md" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-xl lg:col-span-2" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { isAdmin, isOrgAdmin } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';

  const { data: project, isLoading, error } = useProject(id);
  const { data: chatUnread } = useChatUnread();
  useOrgAccent(project?.organisation);

  const actions = useProjectActions({
    onDeleted: (p) => navigate(`/admin?org=${p.organisation?.slug || ''}`, { replace: true }),
  });

  const backTo = isAdmin ? `/admin?org=${project?.organisation?.slug || ''}` : '/projects';
  const backLabel = isAdmin ? project?.organisation?.name || 'Projects' : 'My projects';
  // Roles come from the API for this project: org admins and project managers are 'admin'.
  const projectAdmin = project?.myRole === 'admin';
  const orgAdmin = isOrgAdmin(project?.organisation?._id);
  const goTo = (t) => setParams({ tab: t }, { replace: true });

  if (isLoading) return <DetailSkeleton />;

  if (error || !project) {
    const status = error?.response?.status;
    return (
      <EmptyState
        className="mt-10"
        icon={status === 403 ? Lock : SearchX}
        title={status === 403 ? 'You don’t have access to this project' : 'Project not found'}
        description={
          status === 403
            ? 'Ask an admin to add you to the project.'
            : 'It may have been deleted, or the link is wrong.'
        }
        action={
          <Button asChild variant="outline">
            <Link to={isAdmin ? '/admin' : '/projects'}>Back to projects</Link>
          </Button>
        }
      />
    );
  }

  const counts = {
    tasks: project.taskStats?.total ?? 0,
    files: project.fileCount ?? 0,
    meetings: project.upcomingMeetings ?? 0,
    notes: project.noteCount ?? 0,
    checklist: project.checklistStats?.total ? `${project.checklistStats.done}/${project.checklistStats.total}` : 0,
  };
  const scope = projectScope(project);

  return (
    <div className="space-y-6">
      <Link to={backTo} className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        {backLabel}
      </Link>

      <header className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <OrgGlyph organisation={project.organisation} size="lg" className="hidden sm:inline-flex" />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 break-words text-3xl font-bold sm:text-4xl">
              {project.name}
              <Badge variant={projectAdmin ? 'org' : 'outline'} className="font-sans">
                {projectAdmin ? 'Project admin' : 'Member'}
              </Badge>
            </h1>
            <p className="mt-1.5 text-muted-foreground">
              For <span className="font-medium text-foreground">{project.clientName}</span> in{' '}
              <span className="font-medium text-org-ink">{project.organisation?.name}</span>, created {formatDate(project.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <AvatarStack users={project.assignedUsers} max={5} />
          <Button variant="outline" onClick={() => actions.onEdit(project)}>
            <Pencil />
            Edit
          </Button>
          {projectAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More project actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => actions.onManageAccess(project)}>
                  <UserPlus />
                  Manage access
                </DropdownMenuItem>
                {orgAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem destructive onSelect={() => actions.onDelete(project)}>
                      <Trash2 />
                      Delete project
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      <Tabs value={tab} onValueChange={goTo}>
        <TabsList>
          <TabsTrigger value="overview">
            <LayoutDashboard />
            Overview
          </TabsTrigger>
          <TabsTrigger value="tasks">
            <ListTodo />
            Todo
            <Count n={counts.tasks} />
          </TabsTrigger>
          <TabsTrigger value="checklist">
            <CheckSquare />
            Checklist
            <Count n={counts.checklist} />
          </TabsTrigger>
          <TabsTrigger value="notes">
            <NotebookPen />
            Notes
            <Count n={counts.notes} />
          </TabsTrigger>
          <TabsTrigger value="calendar">
            <CalendarRange />
            Calendar
          </TabsTrigger>
          <TabsTrigger value="meetings">
            <Video />
            Meetings
            <Count n={counts.meetings} />
          </TabsTrigger>
          <TabsTrigger value="files">
            <FileText />
            Files
            <Count n={counts.files} />
          </TabsTrigger>
          <TabsTrigger value="chat">
            <MessagesSquare />
            Chat
            {tab !== 'chat' && chatUnread?.[project._id] ? (
              <span className="rounded-full bg-org px-1.5 py-px text-[11px] font-semibold tabular-nums text-org-foreground" aria-label={`${chatUnread[project._id]} unread`}>
                {chatUnread[project._id]}
              </span>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <OverviewTab
            project={project}
            onEdit={() => actions.onEdit(project)}
            onManageAccess={projectAdmin ? () => actions.onManageAccess(project) : undefined}
            onGoTo={goTo}
          />
        </TabsContent>
        <TabsContent value="tasks">
          <TasksTab scope={scope} />
        </TabsContent>
        <TabsContent value="checklist">
          <ChecklistTab project={project} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesPanel scope={scope} />
        </TabsContent>
        <TabsContent value="calendar">
          <CalendarPanel scope={scope} />
        </TabsContent>
        <TabsContent value="meetings">
          <MeetingsTab scope={scope} />
        </TabsContent>
        <TabsContent value="files">
          <FilesTab project={project} />
        </TabsContent>
        <TabsContent value="chat">{tab === 'chat' && <ChatPanel project={project} />}</TabsContent>
      </Tabs>

      {actions.dialogs}
    </div>
  );
}

function Count({ n }) {
  if (!n) return null;
  return <span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-semibold tabular-nums text-muted-foreground">{n}</span>;
}
