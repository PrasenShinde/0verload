import { useQuery } from '@tanstack/react-query';
import { organisationsApi } from '@/api/organisations';

/** Organisations the user belongs to (each with `myRole`). */
export function useOrganisations() {
  return useQuery({
    queryKey: ['organisations'],
    queryFn: organisationsApi.list,
    staleTime: 5 * 60_000,
  });
}

/** Active members of an organisation with their org role (admins only). */
export function useOrganisationMembers(orgId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['organisation-members', orgId],
    queryFn: () => organisationsApi.members(orgId),
    enabled: Boolean(orgId) && enabled,
  });
}
