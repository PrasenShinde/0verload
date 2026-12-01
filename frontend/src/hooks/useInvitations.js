import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { invitationsApi } from '@/api/invitations';
import { getErrorMessage } from '@/lib/utils';

/** Invitations across several organisations (the ones the admin manages), newest first. */
export function useInvitationsFor(orgIds = []) {
  const results = useQueries({
    queries: orgIds.map((id) => ({ queryKey: ['invitations', id], queryFn: () => invitationsApi.list(id) })),
  });
  const data = results
    .flatMap((r) => r.data || [])
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return { data, isLoading: results.some((r) => r.isLoading) };
}

function useInvalidate() {
  const qc = useQueryClient();
  return (orgId) => qc.invalidateQueries({ queryKey: ['invitations', orgId] });
}

export function useCreateInvitation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ orgId, data }) => invitationsApi.create(orgId, data),
    onSuccess: (result, { orgId }) => {
      invalidate(orgId);
      if (result.emailSent) toast.success(`Invitation sent to ${result.invitation.email}`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not create the invitation')),
  });
}

export function useResendInvitation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ orgId, id }) => invitationsApi.resend(orgId, id),
    onSuccess: (result, { orgId }) => {
      invalidate(orgId);
      if (result.emailSent) toast.success(`Invitation re-sent to ${result.invitation.email}`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not resend the invitation')),
  });
}

export function useRevokeInvitation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ orgId, id }) => invitationsApi.revoke(orgId, id),
    onSuccess: (_r, { orgId }) => {
      invalidate(orgId);
      toast.success('Invitation revoked');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not revoke the invitation')),
  });
}
