import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { filesApi } from '@/api/files';
import { getErrorMessage } from '@/lib/utils';
import { projectIdOf, scopeKeyOf } from './scopeKey';

// Accepts a project id (older call sites), a scope key or a scope object.
const key = (scope) => ['files', scopeKeyOf(scope)];

function useRefresh(scope) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: key(scope) });
    const projectId = projectIdOf(scope);
    if (projectId) qc.invalidateQueries({ queryKey: ['project', projectId] });
  };
}

export function useFiles(scope) {
  const k = scopeKeyOf(scope);
  return useQuery({ queryKey: key(scope), queryFn: () => filesApi.list(k), enabled: Boolean(k) });
}

export function useUploadFiles(scope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: ({ files, onProgress }) => filesApi.upload(scopeKeyOf(scope), files, onProgress),
    onSuccess: (files) => {
      refresh();
      toast.success(files.length === 1 ? `Uploaded ${files[0].originalName}` : `Uploaded ${files.length} files`);
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Upload failed')),
  });
}

export function useDeleteFile(scope) {
  const refresh = useRefresh(scope);
  return useMutation({
    mutationFn: (fileId) => filesApi.remove(scopeKeyOf(scope), fileId),
    onSuccess: () => {
      refresh();
      toast.success('File deleted');
    },
    onError: (err) => toast.error(getErrorMessage(err, 'Could not delete the file')),
  });
}
