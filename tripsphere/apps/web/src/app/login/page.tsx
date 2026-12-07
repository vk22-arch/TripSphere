'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function LoginPage() {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('traveler@tripsphere.dev');
  const [password, setPassword] = useState('password');
  const [fullName, setFullName] = useState('Aarav Mehta');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const body = isRegister ? { email, password, fullName } : { email, password };
      const res = await apiFetch<{
        accessToken: string;
        user: { email: string; role: string };
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      localStorage.setItem('tripsphere_token', res.accessToken);
      localStorage.setItem('tripsphere_email', res.user.email);
      localStorage.setItem('tripsphere_role', res.user.role);
      window.location.href = '/';
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">
        {isRegister ? 'Create TripSphere Account' : 'Sign In to TripSphere'}
      </h1>
      <p className="mt-1 text-xs text-slate-500">
        Seeded demo accounts use password: <code className="rounded bg-slate-100 px-1">password</code>
      </p>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setEmail('traveler@tripsphere.dev');
            setPassword('password');
          }}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
        >
          Demo Traveler
        </button>
        <button
          type="button"
          onClick={() => {
            setEmail('manager@tripsphere.dev');
            setPassword('password');
          }}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
        >
          Demo Property Manager
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {isRegister && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-600">Email</label>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600">Password</label>
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          {isRegister ? 'Create Account' : 'Sign In'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setIsRegister(!isRegister)}
        className="mt-4 text-xs font-medium text-brand-600 hover:underline"
      >
        {isRegister ? 'Already have an account? Sign in' : 'Need an account? Register'}
      </button>
    </div>
  );
}
