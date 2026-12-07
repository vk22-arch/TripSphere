'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

export function Navbar() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    setUserEmail(localStorage.getItem('tripsphere_email'));
    setRole(localStorage.getItem('tripsphere_role'));
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('tripsphere_token');
    localStorage.removeItem('tripsphere_email');
    localStorage.removeItem('tripsphere_role');
    window.location.href = '/';
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold text-brand-700">
          <span>TripSphere</span>
        </Link>

        <nav className="flex items-center gap-5 text-sm font-medium text-slate-700" aria-label="Main navigation">
          <Link href="/" className="hover:text-brand-600">
            Search Stays
          </Link>
          <Link href="/itinerary" className="hover:text-brand-600">
            My Itinerary
          </Link>
          {(role === 'property_manager' || role === 'admin') && (
            <Link href="/manager" className="hover:text-brand-600">
              Property Portal
            </Link>
          )}
          {userEmail ? (
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-slate-500 sm:inline">{userEmail}</span>
              <button
                onClick={handleLogout}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-white hover:bg-brand-700"
            >
              Sign In
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
