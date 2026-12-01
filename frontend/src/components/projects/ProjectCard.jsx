import { Link } from 'react-router-dom';
import { MoreHorizontal, Pencil, Trash2, UserPlus } from 'lucide-react';
import { orgStyle } from '@/lib/constants';
import { relativeTime } from '@/lib/utils';
import { AvatarStack } from '@/components/common/UserAvatar';
import { TaskProgress } from './TaskProgress';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function ProjectCard({ project, onEdit, onManageAccess, onDelete }) {
  const hasActions = onEdit || onManageAccess || onDelete;

  return (
    <article
      style={orgStyle(project.organisation)}
      className="group relative flex flex-col rounded-xl border bg-card p-5 shadow-soft transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-org/40 hover:shadow-lift"
    >
      <span className="absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-org" aria-hidden="true" />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-muted-foreground">{project.clientName}</p>
          <h3 className="mt-1 truncate text-lg font-semibold">
            <Link
              to={`/projects/${project._id}`}
              className="focus-ring rounded-sm after:absolute after:inset-0 after:rounded-xl after:content-['']"
            >
              {project.name}
            </Link>
          </h3>
        </div>

        {hasActions && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="relative z-10 -mr-2 -mt-1" aria-label="Project actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {onEdit && (
                <DropdownMenuItem onSelect={() => onEdit(project)}>
                  <Pencil />
                  Edit details
                </DropdownMenuItem>
              )}
              {onManageAccess && (
                <DropdownMenuItem onSelect={() => onManageAccess(project)}>
                  <UserPlus />
                  Manage access
                </DropdownMenuItem>
              )}
              {onDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={() => onDelete(project)}>
                    <Trash2 />
                    Delete project
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">
        {project.description || 'No description yet.'}
      </p>

      <TaskProgress stats={project.taskStats} className="mt-5" />

      <div className="mt-5 flex items-center justify-between border-t pt-4">
        <div className="relative z-10">
          <AvatarStack users={project.assignedUsers} />
        </div>
        <span className="text-xs text-muted-foreground">Updated {relativeTime(project.updatedAt)}</span>
      </div>
    </article>
  );
}
