import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { notificationsApi } from '@/api/chat';
import { getErrorMessage } from '@/lib/utils';
import { useRealtimeStatus, useSocketEvent } from './useRealtime';

export const NOTIFICATIONS_KEY = ['notifications'];
export const CHAT_UNREAD_KEY = ['chat-unread'];

export function useNotifications() {
  const qc = useQueryClient();
  const connected = useRealtimeStatus();
  const query = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: notificationsApi.list,
    // Live updates come over the socket; poll slowly only while it is down.
    refetchInterval: connected ? false : 60_000,
  });
  const onNew = useCallback(
    (n) => {
      qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      qc.invalidateQueries({ queryKey: CHAT_UNREAD_KEY });
      if (n?.type === 'chat_mention') toast(n.title, { icon: '💬', id: `n-${n._id}` });
    },
    [qc]
  );
  useSocketEvent('notification:new', onNew);
  return query;
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => notificationsApi.markRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (projectId) => notificationsApi.markAllRead(projectId),
    onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

export function useNotificationPreferences({ enabled = true } = {}) {
  return useQuery({ queryKey: ['notification-prefs'], queryFn: notificationsApi.preferences, enabled });
}

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: notificationsApi.updatePreferences,
    onSuccess: (prefs) => {
      qc.setQueryData(['notification-prefs'], prefs);
      toast.success('Notification settings saved');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not save notification settings')),
  });
}

export function useChatUnread() {
  const connected = useRealtimeStatus();
  return useQuery({
    queryKey: CHAT_UNREAD_KEY,
    queryFn: notificationsApi.chatUnread,
    refetchInterval: connected ? 120_000 : 30_000,
  });
}
