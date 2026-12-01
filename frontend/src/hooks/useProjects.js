import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { projectsApi } from '@/api/projects';
import { getErrorMessage } from '@/lib/utils';

const onError = (fallback) => (err) => toast.error(getErrorMessage(err, fallback));

export function useProjects(organisationId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['projects', { organisation: organisationId ?? 'all' }],
    queryFn: () => projectsApi.list(organisationId),
    enabled,
  });
}

export function useProject(id) {
  return useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id),
    enabled: Boolean(id),
  });
}

function useInvalidateProjects() {
  const qc = useQueryClient();
  return (projectId) => {
    qc.invalidateQueries({ queryKey: ['projects'] });
    qc.invalidateQueries({ queryKey: ['users'] });
    if (projectId) qc.invalidateQueries({ queryKey: ['project', projectId] });
  };
}

export function useCreateProject({ successToast = true } = {}) {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: projectsApi.create,
    onSuccess: (project) => {
      invalidate();
      if (successToast) toast.success(`Created “${project.name}”`);
    },
    onError: onError('Could not create the project'),
  });
}

export function useUpdateProject() {
  const invalidate = useInvalidateProjects();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => projectsApi.update(id, data),
    onSuccess: (project) => {
      qc.setQueryData(['project', project._id], (old) => (old ? { ...old, ...project } : old));
      invalidate(project._id);
      toast.success('Project saved');
    },
    onError: onError('Could not save the project'),
  });
}

export function useDeleteProject() {
  const qc = useQueryClient();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (id) => projectsApi.remove(id),
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: ['project', id] });
      invalidate();
      toast.success('Project deleted');
    },
    onError: onError('Could not delete the project'),
  });
}

export function useProjectCandidates(id, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['project-candidates', id],
    queryFn: () => projectsApi.candidates(id),
    enabled: Boolean(id) && enabled,
  });
}

export function useSetMemberRole() {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: ({ id, userId, role }) => projectsApi.setRole(id, userId, role),
    onSuccess: (project) => {
      invalidate(project._id);
      toast.success('Role updated');
    },
    onError: onError('Could not change the role'),
  });
}

export function useAssignUsers() {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: ({ id, userIds, role }) => projectsApi.assign(id, userIds, role),
    onSuccess: (project) => {
      invalidate(project._id);
      toast.success('Access granted');
    },
    onError: onError('Could not grant access'),
  });
}

export function useUnassignUser() {
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: ({ id, userId }) => projectsApi.unassign(id, userId),
    onSuccess: (project) => {
      invalidate(project._id);
      toast.success('Access removed');
    },
    onError: onError('Could not remove access'),
  });
}
