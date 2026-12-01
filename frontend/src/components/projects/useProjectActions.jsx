import { useState } from 'react';
import { useDeleteProject } from '@/hooks/useProjects';
import { ProjectFormDialog } from './ProjectFormDialog';
import { ManageAccessDialog } from './ManageAccessDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

/**
 * Shared edit / manage-access / delete dialogs for project lists and the detail page.
 * Returns handlers to pass to cards plus the dialogs element to render once.
 */
export function useProjectActions({ onDeleted } = {}) {
  const [editing, setEditing] = useState(null);
  const [access, setAccess] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const deleteProject = useDeleteProject();

  const dialogs = (
    <>
      <ProjectFormDialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)} project={editing} />
      <ManageAccessDialog open={Boolean(access)} onOpenChange={(o) => !o && setAccess(null)} project={access} />
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description="This permanently deletes the project with all its tasks, PDFs and meetings. This can’t be undone."
        confirmLabel="Delete project"
        loading={deleteProject.isPending}
        onConfirm={async () => {
          await deleteProject.mutateAsync(deleting._id);
          onDeleted?.(deleting);
        }}
      />
    </>
  );

  return {
    onEdit: setEditing,
    onManageAccess: setAccess,
    onDelete: setDeleting,
    dialogs,
  };
}
