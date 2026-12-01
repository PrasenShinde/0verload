import { eventsApi } from '@/api/events';
import { makeScopedHooks } from './crud';

const events = makeScopedHooks('events', eventsApi, {
  create: { success: 'Event added', error: 'Could not add the event' },
  update: { success: 'Event saved', error: 'Could not save the event' },
  remove: { success: 'Event deleted', error: 'Could not delete the event' },
});

export const useEvents = events.useList;
export const useCreateEvent = events.useCreate;
export const useUpdateEvent = events.useUpdate;
export const useDeleteEvent = events.useDelete;
