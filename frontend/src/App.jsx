import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { HomeRedirect, ProtectedRoute, PublicOnlyRoute } from '@/routes/guards';
import { AppShell } from '@/components/layout/AppShell';
import { FullPageLoader } from '@/components/common/Loaders';
import LoginPage from '@/pages/LoginPage';
import NotFoundPage from '@/pages/NotFoundPage';

const AdminDashboard = lazy(() => import('@/pages/AdminDashboard'));
const AdminUsersPage = lazy(() => import('@/pages/AdminUsersPage'));
const UserDashboard = lazy(() => import('@/pages/UserDashboard'));
const ProjectDetailPage = lazy(() => import('@/pages/ProjectDetailPage'));
const OrganisationWorkspacePage = lazy(() => import('@/pages/OrganisationWorkspacePage'));
const AcceptInvitePage = lazy(() => import('@/pages/AcceptInvitePage'));

export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      {/* Works signed in or out: the page decides between log in, register and accept. */}
      <Route
        path="/invite/:token"
        element={
          <Suspense fallback={<FullPageLoader label="Opening your invitation…" />}>
            <AcceptInvitePage />
          </Suspense>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route
          path="/admin"
          element={
            <ProtectedRoute role="admin">
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/users"
          element={
            <ProtectedRoute role="admin">
              <AdminUsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/projects"
          element={
            <ProtectedRoute role="user">
              <UserDashboard />
            </ProtectedRoute>
          }
        />
        <Route path="/projects/:id" element={<ProjectDetailPage />} />
        {/* Organisation workspace (notes, calendar, meetings, todo, leads). The page and the API both
            require the admin role in that organisation. */}
        <Route path="/organisations/:slug" element={<OrganisationWorkspacePage />} />
      </Route>

      <Route path="/" element={<HomeRedirect />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
