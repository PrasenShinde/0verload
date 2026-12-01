import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { FullPageLoader } from '@/components/common/Loaders';

/** Admins of any organisation land on the organisation dashboard; everyone else on their projects. */
export const homeFor = (user) => (user?.memberships?.some((m) => m.role === 'admin') ? '/admin' : '/projects');

/** Requires a session; optionally a specific role. Wrong role → that role's home. */
export function ProtectedRoute({ role, children }) {
  const { status, user, isAdmin } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <FullPageLoader />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location }} />;
  // UI routing only — the API checks the role in the relevant organisation on every request.
  if (role === 'admin' && !isAdmin) return <Navigate to={homeFor(user)} replace />;
  if (role === 'user' && isAdmin) return <Navigate to={homeFor(user)} replace />;

  return children ?? <Outlet />;
}

/** Login page: signed-in users are sent to their dashboard. */
export function PublicOnlyRoute({ children }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to={homeFor(user)} replace />;
  return children;
}

export function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  return <Navigate to={status === 'authenticated' ? homeFor(user) : '/login'} replace />;
}
