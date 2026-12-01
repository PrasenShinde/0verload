import { format } from 'date-fns';
import { ArrowUpRight, CalendarDays, Pencil, UserPlus, Video } from 'lucide-react';
import { useMeetings } from '@/hooks/useMeetings';
import { formatDate, friendlyDay, relativeTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { OrgGlyph } from '@/components/common/Brand';
import { UserAvatar } from '@/components/common/UserAvatar';
import { TaskProgress } from '@/components/projects/TaskProgress';

function DetailRow({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

export function OverviewTab({ project, onEdit, onManageAccess, onGoTo }) {
  const { data: meetings } = useMeetings(project._id);
  const next = (meetings || [])
    .filter((m) => new Date(m.endTime) >= new Date())
    .sort((a, b) => new Date(a.startTime) - new Date(b.startTime))[0];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>About this project</CardTitle>
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil />
              Edit
            </Button>
          </CardHeader>
          <CardContent>
            {project.description ? (
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{project.description}</p>
            ) : (
              <button onClick={onEdit} className="w-full rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground hover:bg-accent/50">
                Add a description so everyone knows the goals and scope.
              </button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Task progress</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => onGoTo('tasks')}>
              Open board
              <ArrowUpRight />
            </Button>
          </CardHeader>
          <CardContent>
            <TaskProgress stats={project.taskStats} showLegend />
          </CardContent>
        </Card>

        {project.checklistStats?.total > 0 && (
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Checklist</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => onGoTo('checklist')}>
                Open checklist
                <ArrowUpRight />
              </Button>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">
                  {project.checklistStats.done} of {project.checklistStats.total} done
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {Math.round((project.checklistStats.done / project.checklistStats.total) * 100)}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-org transition-[width]"
                  style={{ width: `${(project.checklistStats.done / project.checklistStats.total) * 100}%` }}
                />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <DetailRow label="Client">{project.clientName}</DetailRow>
              {project.clientContact && <DetailRow label="Client contact">{project.clientContact}</DetailRow>}
              {project.clientEmail && (
                <DetailRow label="Client email">
                  <a href={`mailto:${project.clientEmail}`} className="break-all text-org-ink hover:underline">
                    {project.clientEmail}
                  </a>
                </DetailRow>
              )}
              {project.clientPhone && <DetailRow label="Client phone">{project.clientPhone}</DetailRow>}
              {project.category && <DetailRow label="Category">{project.category}</DetailRow>}
              {project.lead?.name && <DetailRow label="From lead">{project.lead.name}</DetailRow>}
              <DetailRow label="Organisation">
                <span className="inline-flex items-center gap-2">
                  <OrgGlyph organisation={project.organisation} size="sm" />
                  {project.organisation?.name}
                </span>
              </DetailRow>
              <DetailRow label="Created">{formatDate(project.createdAt)}</DetailRow>
              <DetailRow label="Created by">{project.createdBy?.name || '—'}</DetailRow>
              <DetailRow label="Last activity">{relativeTime(project.updatedAt)}</DetailRow>
              <DetailRow label="Files">{project.fileCount}</DetailRow>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>
              People <span className="font-sans text-sm font-normal text-muted-foreground">({project.assignedUsers.length})</span>
            </CardTitle>
            {onManageAccess && (
              <Button variant="ghost" size="sm" onClick={onManageAccess}>
                <UserPlus />
                Manage
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {project.assignedUsers.length ? (
              <ul className="space-y-3">
                {project.assignedUsers.map((u) => (
                  <li key={u._id} className="flex items-center gap-3">
                    <UserAvatar user={u} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{u.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                    {project.managers?.includes(u._id) && <Badge variant="org">Project admin</Badge>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Only organisation admins can see this project right now.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Next meeting</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => onGoTo('meetings')}>
              <CalendarDays />
              Calendar
            </Button>
          </CardHeader>
          <CardContent>
            {next ? (
              <div className="space-y-3">
                <div>
                  <p className="font-semibold">{next.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {friendlyDay(next.startTime)}, {format(new Date(next.startTime), 'HH:mm')}–{format(new Date(next.endTime), 'HH:mm')}
                  </p>
                </div>
                {next.link && (
                  <Button variant="org" size="sm" asChild>
                    <a href={next.link} target="_blank" rel="noopener noreferrer">
                      <Video />
                      Join meeting
                    </a>
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
