import { avatarHue, cn, initials } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

export function UserAvatar({ user, size = 'md', className, ring = false, withTooltip = false }) {
  const sizes = { xs: 'size-6 text-[10px]', sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-11 text-sm' };
  const hue = avatarHue(user?._id || user?.name || '');
  const avatar = (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold',
        sizes[size],
        ring && 'ring-2 ring-card',
        className
      )}
      style={{ background: `hsl(${hue} 70% 92%)`, color: `hsl(${hue} 55% 32%)` }}
      aria-label={user?.name}
    >
      {initials(user?.name)}
    </span>
  );
  return withTooltip ? <Tooltip content={user?.name}>{avatar}</Tooltip> : avatar;
}

export function AvatarStack({ users = [], max = 4, size = 'sm' }) {
  const shown = users.slice(0, max);
  const rest = users.length - shown.length;
  if (!users.length) return <span className="text-xs text-muted-foreground">No members yet</span>;
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((u) => (
        <UserAvatar key={u._id} user={u} size={size} ring withTooltip />
      ))}
      {rest > 0 && (
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground ring-2 ring-card">
          +{rest}
        </span>
      )}
    </div>
  );
}
