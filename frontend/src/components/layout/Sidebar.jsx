import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, FolderKanban, FolderOpen, LayoutGrid, Target, Users } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useOrganisations } from '@/hooks/useOrganisations';
import { useProjects } from '@/hooks/useProjects';
import { orgVars } from '@/lib/constants';
import { Logo, OrgGlyph } from '@/components/common/Brand';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

function NavItem({ to, active, icon, children, count, className }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'focus-ring group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
        active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
        className
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count !== undefined && (
        <span className={cn('text-xs tabular-nums', active ? 'text-foreground' : 'text-muted-foreground')}>{count}</span>
      )}
    </Link>
  );
}

function SubItem({ to, active, icon: Icon, children }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'focus-ring relative flex items-center gap-2.5 rounded-md py-1.5 pl-3 pr-2 text-[13px] font-medium transition-colors',
        active ? 'bg-org/10 text-org-ink' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
      )}
    >
      <Icon className="size-4" />
      {children}
    </Link>
  );
}

function SectionLabel({ children }) {
  return <p className="px-2.5 pb-1.5 pt-6 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{children}</p>;
}

/** One organisation row: glyph, name, role and project count; admins can expand it to its modules. */
function OrgItem({ org, to, active, current, count, expandable, expanded, onToggle }) {
  return (
    <div
      className={cn(
        'group relative flex items-center rounded-lg transition-colors',
        active ? 'bg-org/10' : 'hover:bg-accent/60'
      )}
    >
      {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-org" aria-hidden />}
      <Link
        to={to}
        aria-current={current ? 'page' : undefined}
        className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 pl-2.5 pr-1"
      >
        <OrgGlyph organisation={org} size="sm" />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-sm font-medium', active ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground')}>
            {org.name}
          </span>
          <span className="block text-[11px] leading-tight text-muted-foreground">
            {org.myRole === 'admin' ? 'Admin' : 'Member'} · {count} {count === 1 ? 'project' : 'projects'}
          </span>
        </span>
      </Link>
      {expandable && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${org.name}`}
          className="focus-ring mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ChevronRight className={cn('size-4 transition-transform', expanded && 'rotate-90')} />
        </button>
      )}
    </div>
  );
}

export function SidebarContent() {
  const { user, isAdmin } = useAuth();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const { slug: routeSlug } = useParams();
  const { data: orgs, isLoading: orgsLoading } = useOrganisations();
  const { data: projects } = useProjects();

  const counts = useMemo(() => {
    const map = {};
    (projects || []).forEach((p) => {
      const id = p.organisation?._id;
      map[id] = (map[id] || 0) + 1;
    });
    return map;
  }, [projects]);

  const workspaceSlug = pathname.startsWith('/organisations/') ? pathname.split('/')[2] || routeSlug : null;
  const activeOrgSlug =
    pathname === '/admin' ? params.get('org') || orgs?.[0]?.slug : workspaceSlug || null;
  const workspaceTab = params.get('tab') || 'notes';
  // Which admin organisations are expanded (defaults to the active one).
  const [expanded, setExpanded] = useState({});
  useEffect(() => {
    if (activeOrgSlug) setExpanded((e) => (e[activeOrgSlug] === false ? { ...e, [activeOrgSlug]: true } : e));
  }, [activeOrgSlug]);
  // Users only see organisations where they have projects; admins see every organisation they belong to.
  const visibleOrgs = isAdmin ? orgs : orgs?.filter((o) => counts[o._id]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link to="/" className="focus-ring rounded-lg">
          <Logo />
        </Link>
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
        {!isAdmin && (
          <NavItem
            to="/projects"
            active={pathname === '/projects'}
            icon={<FolderKanban className="size-[18px]" />}
            count={projects?.length}
          >
            My projects
          </NavItem>
        )}

        <SectionLabel>Organisations</SectionLabel>
        <div className="space-y-0.5">
          {orgsLoading &&
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="mx-2.5 my-2 h-6 w-[85%]" />)}
          {visibleOrgs?.map((org) => {
            const active = activeOrgSlug === org.slug;
            const orgAdmin = org.myRole === 'admin';
            const open = orgAdmin && (expanded[org.slug] ?? active);
            return (
              <div key={org._id} style={orgVars(org)} className="space-y-0.5">
                <OrgItem
                  org={org}
                  to={isAdmin ? `/admin?org=${org.slug}` : `/projects#${org.slug}`}
                  active={active}
                  current={active && pathname === '/admin'}
                  count={counts[org._id] ?? 0}
                  expandable={orgAdmin}
                  expanded={open}
                  onToggle={() => setExpanded((e) => ({ ...e, [org.slug]: !open }))}
                />
                {/* Organisation workspace + lead tracker: only where the user is an admin. */}
                {open && (
                  <div className="mb-1.5 ml-[22px] space-y-0.5 border-l pl-2">
                    <SubItem to={`/admin?org=${org.slug}`} active={active && pathname === '/admin'} icon={LayoutGrid}>
                      Projects
                    </SubItem>
                    <SubItem
                      to={`/organisations/${org.slug}?tab=notes`}
                      active={workspaceSlug === org.slug && !['leads', 'files'].includes(workspaceTab)}
                      icon={FolderKanban}
                    >
                      Workspace
                    </SubItem>
                    <SubItem to={`/organisations/${org.slug}?tab=files`} active={workspaceSlug === org.slug && workspaceTab === 'files'} icon={FolderOpen}>
                      Files
                    </SubItem>
                    <SubItem to={`/organisations/${org.slug}?tab=leads`} active={workspaceSlug === org.slug && workspaceTab === 'leads'} icon={Target}>
                      Lead Tracker
                    </SubItem>
                  </div>
                )}
              </div>
            );
          })}
          {!isAdmin && visibleOrgs?.length === 0 && (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">You’ll see organisations here once you’re added to a project.</p>
          )}
        </div>

        {isAdmin && (
          <>
            <SectionLabel>Administration</SectionLabel>
            <NavLink
              to="/admin/users"
              className={({ isActive }) =>
                cn(
                  'focus-ring flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                )
              }
            >
              <Users className="size-[18px]" />
              Team &amp; access
            </NavLink>
          </>
        )}
      </nav>

      <div className="border-t p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
          <UserAvatar user={user} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
