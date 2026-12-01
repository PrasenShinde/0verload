import { meetingsApi } from '@/api/meetings';
import { makeScopedHooks } from './crud';

const meetings = makeScopedHooks('meetings', meetingsApi, {
  create: { success: 'Meeting scheduled', error: 'Could not schedule the meeting' },
  update: { success: 'Meeting saved', error: 'Could not save the meeting' },
  remove: { success: 'Meeting cancelled', error: 'Could not cancel the meeting' },
});

// `scope` = project id, scope key or scope object.
export const useMeetings = meetings.useList;
export const useCreateMeeting = meetings.useCreate;
const useUpdate = meetings.useUpdate;
/** Variables: { meetingId, data } (kept from the original API). */
export function useUpdateMeeting(scope) {
  const m = useUpdate(scope);
  return {
    ...m,
    mutate: ({ meetingId, data }, opts) => m.mutate({ id: meetingId, data }, opts),
    mutateAsync: ({ meetingId, data }, opts) => m.mutateAsync({ id: meetingId, data }, opts),
  };
}
export const useDeleteMeeting = meetings.useDelete;
