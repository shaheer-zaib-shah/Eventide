// Routes of the app. Each page sits inside its own ErrorBoundary so one broken
// page never blanks the whole app. Pages after login share AppLayout and are
// guarded by role (the server checks every call again).
import { Navigate, Route, Routes } from 'react-router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RequireAuth } from './components/RequireAuth';
import { AppLayout } from './components/AppLayout';
import { useAuth } from './context/AuthContext';
import { HOME_BY_ROLE } from './api/usersApi';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminSettingsPage } from './pages/AdminSettingsPage';
import { StatusPage } from './pages/StatusPage';
import { NotFoundPage } from './pages/NotFoundPage';

function page(element) {
  return <ErrorBoundary>{element}</ErrorBoundary>;
}

function only(roles, element) {
  return page(<RequireAuth roles={roles}>{element}</RequireAuth>);
}

// "/" sends a logged-in user to their home, everyone else to the login page.
function StartRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <p role="status">Checking your session…</p>;
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/login'} replace />;
}

// Unknown address: inside the app frame when logged in, plain otherwise.
function CatchAll() {
  const { status, user } = useAuth();
  if (status === 'loading') return <p role="status">Checking your session…</p>;
  if (!user) return <NotFoundPage />;
  return (
    <AppLayout>
      <NotFoundPage loggedIn />
    </AppLayout>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<StartRedirect />} />
      <Route path="/login" element={page(<LoginPage />)} />
      <Route path="/signup" element={page(<SignupPage />)} />
      <Route path="/status" element={page(<StatusPage />)} />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {Object.entries(HOME_BY_ROLE).map(([role, path]) => (
          <Route key={role} path={path} element={only([role], <HomePage />)} />
        ))}
        <Route path="/profile" element={page(<ProfilePage />)} />
        <Route path="/admin/users" element={only(['admin'], <AdminUsersPage />)} />
        <Route path="/admin/settings" element={only(['admin'], <AdminSettingsPage />)} />
      </Route>

      <Route path="*" element={<CatchAll />} />
    </Routes>
  );
}
