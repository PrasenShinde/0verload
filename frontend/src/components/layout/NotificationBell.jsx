import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AtSign, Bell, CheckCheck, MessageSquare, Settings2 } from 'lucide-react';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationPreferences,
  useNotifications,
  useUpdateNotificationPreferences,
} from '@/hooks/useNotifications';
import { cn, relativeTime } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';

function Preferences() {
  const { data: prefs, isLoading } = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  if (isLoading || !prefs) return <Skeleton className="h-16" />;
  const row = (key, label, hint) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-accent/60">
      <Checkbox
        checked={Boolean(prefs[key])}
        onCheckedChange={(v) => update.mutate({ [key]: Boolean(v) })}
        className="mt-0.5"
        aria-label={label}
      />
      <span className="text-sm">
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-1 p-1">
      {row('chatMentions', 'When someone @mentions me', 'In any project chat you’re part of.')}
      {row('chatMessages', 'Every new chat message', 'Can be noisy — unread badges on the Chat tab show new messages anyway.')}
      <p className="px-2 pt-1 text-xs text-muted-foreground">Chat never sends email for each message.</p>
    </div>
  );
}

/** Bell in the top bar: @mentions (and opted-in chat messages), live over the socket. */
export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('list');
  const { data, isLoading } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const unread = data?.unread ?? 0;
  const items = data?.notifications ?? [];

  const openItem = (n) => {
    if (!n.readAt) markRead.mutate(n._id);
    setOpen(false);
    if (n.link?.startsWith('/')) navigate(n.link);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setView('list');
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-[18px] text-destructive-foreground">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <p className="text-sm font-semibold">{view === 'list' ? 'Notifications' : 'Notification settings'}</p>
          <div className="flex items-center gap-1">
            {view === 'list' && unread > 0 && (
              <Button variant="ghost" size="sm" onClick={() => markAll.mutate()} loading={markAll.isPending}>
                <CheckCheck />
                Mark all read
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={view === 'list' ? 'Notification settings' : 'Back to notifications'}
              onClick={() => setView((v) => (v === 'list' ? 'prefs' : 'list'))}
            >
              {view === 'list' ? <Settings2 /> : <Bell />}
            </Button>
          </div>
        </div>
        {view === 'prefs' ? (
          <Preferences />
        ) : isLoading ? (
          <div className="space-y-2 p-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : !items.length ? (
          <div className="px-4 py-10 text-center">
            <Bell className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">You’re all caught up</p>
            <p className="mt-1 text-xs text-muted-foreground">Mentions in project chats show up here.</p>
          </div>
        ) : (
          <ul className="scrollbar-thin max-h-[60vh] divide-y overflow-y-auto">
            {items.map((n) => {
              const Icon = n.type === 'chat_mention' ? AtSign : MessageSquare;
              return (
                <li key={n._id}>
                  <button
                    onClick={() => openItem(n)}
                    className={cn('focus-ring flex w-full gap-3 px-3 py-3 text-left transition-colors hover:bg-accent/60', !n.readAt && 'bg-org/5')}
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-org/10 text-org-ink">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-snug">{n.title}</span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                      <span className="mt-1 block text-[11px] text-muted-foreground">{relativeTime(n.createdAt)}</span>
                    </span>
                    {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-org" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
