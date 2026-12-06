import { Navigate, Outlet, useLocation } from 'react-router-dom';
import useAdminAuth from '../../hooks/useAdminAuth';

export default function AdminRouteGuard() {
  const { token } = useAdminAuth();
  const location = useLocation();
  if (!token) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
