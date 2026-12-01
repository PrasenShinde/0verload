import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { checklistApi } from '@/api/checklist';
import { getErrorMessage } from '@/lib/utils';

const key = (projectId) => ['checklist', projectId];

export function useChecklistTemplates({ enabled = true } = {}) {
  return useQuery({ queryKey: ['checklist-templates'], queryFn: checklistApi.templates, staleTime: Infinity, enabled });
}

export function useChecklist(projectId) {
  return useQuery({ queryKey: key(projectId), queryFn: () => checklistApi.list(projectId), enabled: Boolean(projectId) });
}

function useRefresh(projectId) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: key(projectId) });
    qc.invalidateQueries({ queryKey: ['project', projectId] });
    qc.invalidateQueries({ queryKey: ['projects'] });
  };
}

export function useCreateChecklistItem(projectId) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (title) => checklistApi.create(projectId, { title }),
    onSuccess: refresh,
    onError: (err) => toast.error(getErrorMessage(err, 'Could not add the item')),
  });
}

/** Optimistic toggle / rename / reorder. */
export function useUpdateChecklistItem(projectId) {
  const qc = useQueryClient();
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: ({ itemId, data }) => checklistApi.update(projectId, itemId, data),
    onMutate: async ({ itemId, data }) => {
      await qc.cancelQueries({ queryKey: key(projectId) });
      const previous = qc.getQueryData(key(projectId));
      qc.setQueryData(key(projectId), (old = []) => old.map((i) => (i._id === itemId ? { ...i, ...data } : i)));
      return { previous };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(key(projectId), ctx.previous);
      toast.error(getErrorMessage(err, 'Could not update the item'));
    },
    onSuccess: (item) => qc.setQueryData(key(projectId), (old = []) => old.map((i) => (i._id === item._id ? item : i))),
    onSettled: refresh,
  });
}

export function useDeleteChecklistItem(projectId) {
  const refresh = useRefresh(projectId);
  return useMutation({
    mutationFn: (itemId) => checklistApi.remove(projectId, itemId),
    onSuccess: refresh,
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the item')),
  });
}
