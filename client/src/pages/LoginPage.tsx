
import { FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AxiosError } from 'axios';
import { useAuth } from '../auth/AuthContext';

type UserRole = 'ADMIN' | 'MANAGER' | 'STAFF';

export default function LoginPage() {
  const { login, logout } = useAuth();

  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('STAFF');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const authNotice = (location.state as { message?: string } | null)?.message;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
      const authenticatedUser = await login(email, password);

      // Compare selected role with the actual backend role.
      if (authenticatedUser.role !== selectedRole) {
        await logout();

        setError(
          `This account does not have the ${selectedRole} role. Please select your correct role.`,
        );

        return;
      }

      navigate('/');
    } catch (err) {
      if (err instanceof Error && !(err instanceof AxiosError)) {
        setError(err.message);
      } else {
        const axiosError = err as AxiosError<{ message?: string }>;

        setError(
          axiosError.response?.data?.message ||
            'Login failed. Please check your credentials and try again.',
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4 py-10"
      style={{ backgroundColor: '#e9e5d9' }}
    >
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1
            className="text-3xl font-bold tracking-wide"
            style={{ color: '#244b38' }}
          >
            StockFlow
          </h1>

          <p className="mt-2 text-sm" style={{ color: '#647467' }}>
            Inventory Management System
          </p>
        </div>

        <div
          className="rounded-2xl p-8"
          style={{
            backgroundColor: '#f5f2e9',
            boxShadow:
              '8px 8px 18px #c9c5ba, -8px -8px 18px #ffffff',
          }}
        >
          <div className="mb-7">
            <h2
              className="text-2xl font-bold"
              style={{ color: '#244b38' }}
            >
              Welcome Back
            </h2>

            <p className="mt-1 text-sm text-gray-500">
              Sign in to continue to your workspace.
            </p>
          </div>

          {authNotice && (
            <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
              {authNotice}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={submit} className="space-y-5">
            <div>
              <label
                htmlFor="role"
                className="mb-2 block text-sm font-semibold"
                style={{ color: '#344b3c' }}
              >
                Login as
              </label>

              <select
                id="role"
                value={selectedRole}
                onChange={(e) =>
                  setSelectedRole(e.target.value as UserRole)
                }
                className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:ring-2"
                style={{
                  backgroundColor: '#fffdf7',
                  color: '#244b38',
                }}
              >
                <option value="ADMIN">Admin</option>
                <option value="MANAGER">Manager</option>
                <option value="STAFF">Staff</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold"
                style={{ color: '#344b3c' }}
              >
                Email Address
              </label>

              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                autoComplete="username"
                required
                className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:ring-2"
                style={{ backgroundColor: '#fffdf7' }}
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-semibold"
                style={{ color: '#344b3c' }}
              >
                Password
              </label>

              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 pr-20 outline-none focus:ring-2"
                  style={{ backgroundColor: '#fffdf7' }}
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold"
                  style={{ color: '#244b38' }}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg py-3 font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                backgroundColor: '#244b38',
                boxShadow: '0 4px 0 #183326',
              }}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-gray-600">
            Don't have an account?{' '}
            <Link
              to="/register"
              className="font-bold"
              style={{ color: '#244b38' }}
            >
              Create Account
            </Link>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-gray-500">
          Secure Inventory Management
        </p>
      </div>
    </div>
  );
}
