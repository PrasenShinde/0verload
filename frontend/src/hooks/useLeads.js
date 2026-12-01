import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { leadsApi } from '@/api/leads';
import { getErrorMessage } from '@/lib/utils';

// One cache entry per organisation feeds both the Kanban and the table, so an edit in one
// shows in the other immediately.
export const leadsKey = (orgId) => ['leads', orgId];

export function useLeads(orgId) {
  return useQuery({ queryKey: leadsKey(orgId), queryFn: () => leadsApi.list(orgId), enabled: Boolean(orgId) });
}

export function useLead(orgId, leadId) {
  return useQuery({
    queryKey: ['lead', orgId, leadId],
    queryFn: () => leadsApi.get(orgId, leadId),
    enabled: Boolean(orgId && leadId),
  });
}

export function useCreateLead(orgId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => leadsApi.create(orgId, data),
    onSuccess: (lead) => {
      qc.invalidateQueries({ queryKey: leadsKey(orgId) });
      toast.success(`Added “${lead.name}”`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not add the lead')),
  });
}

/**
 * Optimistic update used by inline table edits, Kanban drags and the detail form.
 * Variables: { leadId, data, silent?, label? } — `label` customises the success toast.
 */
export function useUpdateLead(orgId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, data }) => leadsApi.update(orgId, leadId, data),
    onMutate: async ({ leadId, data }) => {
      await qc.cancelQueries({ queryKey: leadsKey(orgId) });
      const previous = qc.getQueryData(leadsKey(orgId));
      qc.setQueryData(leadsKey(orgId), (old = []) =>
        old.map((l) => {
          if (l._id !== leadId) return l;
          // Owner arrives as an id; keep an object shape (the server returns the populated owner).
          const owner = data.owner === undefined ? l.owner : data.owner ? { ...(l.owner || {}), _id: data.owner } : null;
          return { ...l, ...data, owner };
        })
      );
      return { previous };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(leadsKey(orgId), ctx.previous);
      toast.error(getErrorMessage(err, 'Could not save the lead'));
    },
    onSuccess: (lead, { silent, label }) => {
      qc.setQueryData(leadsKey(orgId), (old = []) => old.map((l) => (l._id === lead._id ? lead : l)));
      qc.invalidateQueries({ queryKey: ['lead', orgId, lead._id] });
      if (!silent) toast.success(label || 'Lead saved');
    },
  });
}

export function useDeleteLead(orgId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leadId) => leadsApi.remove(orgId, leadId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadsKey(orgId) });
      toast.success('Lead deleted');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the lead')),
  });
}

export function useAddLeadNote(orgId, leadId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (message) => leadsApi.addNote(orgId, leadId, message),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lead', orgId, leadId] });
      qc.invalidateQueries({ queryKey: leadsKey(orgId) });
      toast.success('Note added');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not add the note')),
  });
}

export function useBulkDeleteLeads(orgId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids) => leadsApi.bulkDelete(orgId, ids),
    onSuccess: (res) => {
      // Table, pipeline and the stat cards all read this one cache entry.
      qc.invalidateQueries({ queryKey: leadsKey(orgId) });
      toast.success(res.message || 'Leads deleted');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the selected leads')),
  });
}

/** Validates (dryRun) or imports mapped spreadsheet rows. */
export function useImportLeads(orgId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars) => leadsApi.import(orgId, vars),
    onSuccess: (res) => {
      if (!res.dryRun) qc.invalidateQueries({ queryKey: leadsKey(orgId) });
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not process the file')),
  });
}
