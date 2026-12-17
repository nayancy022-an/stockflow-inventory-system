import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthContext';

export function PublicRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#e9e5d9] p-6">
        <p role="status" aria-busy="true" className="text-sm text-[#596653]">
          Checking your session...
        </p>
      </main>
    );
  }

  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}
