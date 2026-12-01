import { useEffect } from 'react';
import { orgVars } from '@/lib/constants';

/**
 * Re-tints the whole UI (buttons, focus rings, active tabs, badges, calendar) to an organisation's
 * brand colour while you work inside it. Pass the organisation object (uses its stored theme) or a slug.
 */
export function useOrgAccent(orgOrSlug) {
  const vars = orgOrSlug ? orgVars(orgOrSlug) : null;
  const signature = vars ? Object.values(vars).join('|') : '';
  useEffect(() => {
    if (!vars) return undefined;
    const root = document.documentElement;
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    return () => Object.keys(vars).forEach((k) => root.style.removeProperty(k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
}
