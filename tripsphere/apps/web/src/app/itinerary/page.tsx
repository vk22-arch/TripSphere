'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, formatMoney, getAuthToken } from '@/lib/api';

interface ReservationItem {
  id: string;
  booking_ref: string;
  property_name: string;
  city: string;
  room_type_name: string;
  check_in: string;
  check_out: string;
  status: string;
  total_cents: number;
  currency: string;
}

export default function ItineraryPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const hasToken = typeof window !== 'undefined' && Boolean(getAuthToken());

  const { data, isLoading } = useQuery({
    queryKey: ['reservations'],
    queryFn: () => apiFetch<{ reservations: ReservationItem[] }>('/reservations'),
    enabled: hasToken,
  });

  const handleCancel = async (id: string) => {
    setErrorMsg(null);
    setMessage(null);
    try {
      const res = await apiFetch<{
        reservation: { booking_ref: string; status: string };
        cancellation: { refund_cents: number; fee_cents: number };
      }>(`/reservations/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Traveler requested cancellation via itinerary' }),
      });
      setMessage(
        `Reservation ${res.reservation.booking_ref} updated to ${res.reservation.status}. Refund: ${formatMoney(res.cancellation.refund_cents)}, Fee: ${formatMoney(res.cancellation.fee_cents)}.`
      );
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  if (!hasToken) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Sign in to view and manage your itinerary.</p>
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Itinerary & Reservations</h1>
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}
      {isLoading && <p className="text-sm text-slate-500">Loading reservations...</p>}
      <div className="space-y-4">
        {data?.reservations.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <p className="text-xs font-semibold text-brand-600">{r.booking_ref}</p>
              <h2 className="text-lg font-bold text-slate-900">
                {r.property_name} ({r.city})
              </h2>
              <p className="text-xs text-slate-600">
                {r.room_type_name} · {String(r.check_in).slice(0, 10)} → {String(r.check_out).slice(0, 10)}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-base font-bold text-slate-900">
                  {formatMoney(Number(r.total_cents), r.currency)}
                </p>
                <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
                  {r.status}
                </span>
              </div>
              {r.status === 'confirmed' && (
                <button
                  onClick={() => handleCancel(r.id)}
                  className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Cancel Booking
                </button>
              )}
            </div>
          </div>
        ))}
        {data && data.reservations.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No reservations yet. Search for a stay to make your first booking!
          </div>
        )}
      </div>
    </div>
  );
}
