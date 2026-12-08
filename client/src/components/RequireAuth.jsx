// Route guard (FR-UM-06 on the client side; the server checks again).
// Not logged in -> /login (and back here after login). Wrong role -> own home.
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { HOME_BY_ROLE } from '../api/usersApi';

export function RequireAuth({ roles, children }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <p role="status">Checking your session…</p>;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={HOME_BY_ROLE[user.role] ?? '/'} replace />;
  }
  return children;
}
