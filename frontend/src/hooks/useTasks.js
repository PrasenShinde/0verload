import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { tasksApi } from '@/api/tasks';
import { getErrorMessage } from '@/lib/utils';
import { refreshScope, scopeKeyOf } from './scopeKey';

// `scope` = project id, scope key or scope object (project or organisation workspace).
export const tasksKey = (scope) => ['tasks', scopeKeyOf(scope)];

export function useTasks(scope) {
  const key = scopeKeyOf(scope);
  return useQuery({ queryKey: tasksKey(scope), queryFn: () => tasksApi.list(key), enabled: Boolean(key) });
}

function useRefresh(scope) {
  const qc = useQueryClient();
  return () => refreshScope(qc, 'tasks', scope);
}

export function useCreateTask(scope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: (data) => tasksApi.create(scopeKeyOf(scope), data),
    onSuccess: () => {
      refresh();
      toast.success('Task added');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not add the task')),
  });
}

/**
 * Optimistic: the board/list updates instantly and rolls back if the server rejects it.
 * Pass { silent: true } in variables to skip the success toast (used for drag-and-drop).
 */
export function useUpdateTask(scope) {
  const qc = useQueryClient();
  const refresh = useRefresh(scope);
  const key = tasksKey(scope);
  return useMutation({
    mutationFn: ({ taskId, data }) => tasksApi.update(scopeKeyOf(scope), taskId, data),
    // `previous` may be passed in when the caller already applied the change synchronously (drag-and-drop).
    onMutate: async ({ taskId, data, previous: given }) => {
      const previous = given ?? qc.getQueryData(key);
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, (old = []) =>
        // Keep the populated assignee object until the server returns the fresh task.
        old.map((t) => (t._id === taskId ? { ...t, ...data, assignee: t.assignee } : t))
      );
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(getErrorMessage(err, 'Could not update the task'));
    },
    onSuccess: (task, { silent }) => {
      qc.setQueryData(key, (old = []) => old.map((t) => (t._id === task._id ? task : t)));
      if (!silent) toast.success('Task saved');
    },
    onSettled: refresh,
  });
}

export function useDeleteTask(scope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: (taskId) => tasksApi.remove(scopeKeyOf(scope), taskId),
    onSuccess: () => {
      refresh();
      toast.success('Task deleted');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the task')),
  });
}
