import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { usersApi } from '@/api/users';
import { getErrorMessage } from '@/lib/utils';

export function useUsers({ enabled = true } = {}) {
  return useQuery({ queryKey: ['users'], queryFn: usersApi.list, enabled });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['users'] });
    qc.invalidateQueries({ queryKey: ['projects'] });
    qc.invalidateQueries({ queryKey: ['project'] });
  };
}

export function useCreateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: usersApi.create,
    onSuccess: (user) => {
      invalidate();
      toast.success(`Added ${user.name}`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not add the user')),
  });
}

export function useUpdateUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, data }) => usersApi.update(id, data),
    onSuccess: (user) => {
      invalidate();
      toast.success(`Saved ${user.name}`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not save the user')),
  });
}

export function useDeleteUser() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id) => usersApi.remove(id),
    onSuccess: (res) => {
      invalidate();
      toast.success(res?.deleted === false ? 'Removed from your organisations' : 'User deleted');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the user')),
  });
}
