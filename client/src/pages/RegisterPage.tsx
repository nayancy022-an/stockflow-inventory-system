import { FormEvent, useState } from 'react';
import { AxiosError } from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setError('Name must be between 2 and 80 characters.');
      return;
    }
    if (password.length < 8 || password.length > 100) {
      setError('Password must be between 8 and 100 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await register(trimmedName, trimmedEmail, password);
      navigate('/', {
        replace: true,
        state: { authNotice: 'Account created successfully. You are now signed in.' },
      });
    } catch (err) {
      const message = (err as AxiosError<{ message?: string }>).response?.data?.message;
      setError(message ?? 'Could not create your account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#e9e5d9] p-4 sm:p-6">
      <div className="w-full max-w-[430px]">
        <div className="mb-7 text-center sm:mb-8">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-[#244b38] shadow-[inset_2px_2px_5px_rgba(255,255,255,0.15),0_5px_10px_rgba(39,52,39,0.18)]">
            <span className="text-3xl font-serif font-bold text-[#f1ead9]">S</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[#263d30]">StockFlow</h1>
          <p className="mt-2 text-sm text-[#64695d]">Inventory &amp; Order Management</p>
        </div>

        <form
          onSubmit={submit}
          className="rounded-2xl border border-[#ded9ca] bg-[#f7f4eb] p-6 shadow-[0_8px_22px_rgba(65,61,45,0.12),inset_1px_1px_3px_white] sm:p-9"
        >
          <div className="mb-7">
            <h2 className="text-2xl font-bold tracking-tight text-[#2c4033]">Create your account</h2>
            <p className="mt-2 text-sm text-[#64695d]">
              Register for a StockFlow Staff account.
            </p>
          </div>

          {error && (
            <div role="alert" aria-live="polite" className="mb-5 rounded-xl border border-[#e5bcb1] bg-[#f8e5df] p-3 text-sm text-[#84342a]">
              {error}
            </div>
          )}

          <div className="mb-4">
            <label htmlFor="register-name" className="mb-2 block text-sm font-semibold text-[#39483b]">
              Name
            </label>
            <input
              id="register-name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              minLength={2}
              maxLength={80}
              className="sf-field w-full px-4 py-3"
              required
            />
          </div>

          <div className="mb-4">
            <label htmlFor="register-email" className="mb-2 block text-sm font-semibold text-[#39483b]">
              Email address
            </label>
            <input
              id="register-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              className="sf-field w-full px-4 py-3"
              required
            />
          </div>

          <div className="mb-4">
            <label htmlFor="register-password" className="mb-2 block text-sm font-semibold text-[#39483b]">
              Password
            </label>
            <input
              id="register-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={100}
              className="sf-field w-full px-4 py-3"
              required
            />
          </div>

          <div className="mb-6">
            <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-[#39483b]">
              Confirm password
            </label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={100}
              className="sf-field w-full px-4 py-3"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className="sf-button-primary w-full py-3.5 tracking-wide text-[#f8f4e9]"
          >
            {loading ? 'Creating account...' : 'Create Account'}
          </button>

          <p className="mt-5 text-center text-sm text-[#64695d]">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-[#315d43] underline-offset-4 hover:underline">
              Sign In
            </Link>
          </p>
        </form>

        <p className="mt-7 text-center text-xs text-[#64695d]">
          © 2026 StockFlow. All rights reserved.
        </p>
      </div>
    </main>
  );
}
