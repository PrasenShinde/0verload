import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { getErrorMessage } from '@/lib/utils';
import { refreshScope, scopeKeyOf } from './scopeKey';

/**
 * Builds list/create/update/delete hooks for a scoped resource (notes, events, meetings…).
 * `api` must expose list(scopeKey), create(scopeKey, data), update(scopeKey, id, data), remove(scopeKey, id).
 */
export function makeScopedHooks(resource, api, messages) {
  const keyOf = (scope) => [resource, scopeKeyOf(scope)];

  function useList(scope) {
    const key = scopeKeyOf(scope);
    return useQuery({ queryKey: keyOf(scope), queryFn: () => api.list(key), enabled: Boolean(key) });
  }

  function useAction(scope, fn, { success, error }) {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (vars) => fn(scopeKeyOf(scope), vars),
      onSuccess: (_data, vars) => {
        refreshScope(qc, resource, scope);
        if (success && !vars?.silent) toast.success(success);
      },
      onError: (err) => toast.error(getErrorMessage(err, error)),
    });
  }

  return {
    keyOf,
    useList,
    useCreate: (scope) => useAction(scope, (key, data) => api.create(key, data), messages.create),
    useUpdate: (scope) => useAction(scope, (key, { id, data }) => api.update(key, id, data), messages.update),
    useDelete: (scope) => useAction(scope, (key, id) => api.remove(key, id), messages.remove),
  };
}
