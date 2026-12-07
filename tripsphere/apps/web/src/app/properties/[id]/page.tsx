'use client';

import { useState } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, formatMoney, getAuthToken } from '@/lib/api';

interface RatePlan {
  id: string;
  name: string;
  cancellation_policy: string;
  free_cancel_hours_before: number;
  seasonal_multiplier: string;
  breakfast_included: boolean;
}

interface RoomType {
  id: string;
  name: string;
  max_guests: number;
  base_price_cents: number;
  currency: string;
  total_units: number;
  rate_plans: RatePlan[];
}

export default function PropertyDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || '2026-08-10');
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || '2026-08-13');
  const [guests, setGuests] = useState(Number(searchParams.get('guests') || 2));
  const [selectedRoom, setSelectedRoom] = useState<{ roomTypeId: string; ratePlanId: string } | null>(null);
  const [holdId, setHoldId] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('Aarav Mehta');
  const [guestEmail, setGuestEmail] = useState('traveler@tripsphere.dev');
  const [promoCode, setPromoCode] = useState('');
  const [cardToken, setCardToken] = useState('tok_visa_sandbox');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['property', params.id],
    queryFn: () =>
      apiFetch<{ property: any; roomTypes: RoomType[] }>(`/properties/${params.id}`),
  });

  const handleCreateHold = async (roomTypeId: string, ratePlanId: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!getAuthToken()) {
      router.push('/login');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ hold: { id: string; expires_at: string } }>('/holds', {
        method: 'POST',
        body: JSON.stringify({
          roomTypeId,
          ratePlanId,
          checkIn,
          checkOut,
          units: 1,
          guests,
          idempotencyKey: `hold-${roomTypeId}-${checkIn}-${checkOut}-${Date.now()}`,
        }),
      });
      setSelectedRoom({ roomTypeId, ratePlanId });
      setHoldId(res.hold.id);
      setStatusMsg(`Inventory locked! Hold expires at ${new Date(res.hold.expires_at).toLocaleTimeString()}.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdId) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ reservation: { booking_ref: string; total_cents: number } }>(
        '/reservations',
        {
          method: 'POST',
          body: JSON.stringify({
            holdId,
            cardToken,
            promoCode: promoCode.trim() || null,
            idempotencyKey: `res-${holdId}`,
            guests: [{ fullName: guestName, email: guestEmail, isPrimary: true }],
          }),
        }
      );
      setStatusMsg(
        `Booking Confirmed! Reference: ${res.reservation.booking_ref} (${formatMoney(res.reservation.total_cents)})`
      );
      setHoldId(null);
      setTimeout(() => router.push('/itinerary'), 1200);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <div className="p-8 text-sm text-slate-500">Loading property...</div>;
  if (!data) return <div className="p-8 text-sm text-red-600">Property not found.</div>;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">
              {data.property.city}, {data.property.country} · ★ {data.property.star_rating}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{data.property.name}</h1>
            <p className="mt-1 text-sm text-slate-600">{data.property.address}</p>
          </div>

          <div className="flex gap-2">
            <input
              type="date"
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
            <input
              type="date"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
            <input
              type="number"
              min={1}
              max={10}
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
              className="w-16 rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">Available Room Types & Rate Plans</h2>
        {data.roomTypes.map((rt) => (
          <div key={rt.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">{rt.name}</h3>
                <p className="text-xs text-slate-500">
                  Max {rt.max_guests} guests · {rt.total_units} total units
                </p>
              </div>
              <div className="text-right">
                <span className="text-lg font-bold text-slate-900">
                  {formatMoney(rt.base_price_cents, rt.currency)}
                </span>
                <span className="text-xs text-slate-500"> / base night</span>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(rt.rate_plans || []).map((rp) => (
                <div
                  key={rp.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{rp.name}</p>
                    <p className="text-xs text-slate-500">
                      Policy: {rp.cancellation_policy} ·{' '}
                      {rp.breakfast_included ? 'Breakfast included' : 'Room only'}
                    </p>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => handleCreateHold(rt.id, rp.id)}
                    className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                  >
                    Hold Room
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {holdId && selectedRoom && (
        <form
          onSubmit={handleConfirmBooking}
          className="space-y-4 rounded-xl border-2 border-brand-600 bg-white p-6 shadow-md"
        >
          <h2 className="text-lg font-bold text-slate-900">Complete Sandbox Checkout</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Primary Guest Name</label>
              <input
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Guest Email</label>
              <input
                required
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Promo Code (optional)</label>
              <input
                placeholder="WELCOME10"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Sandbox Card Token</label>
              <select
                value={cardToken}
                onChange={(e) => setCardToken(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="tok_visa_sandbox">Visa Sandbox (Succeeds)</option>
                <option value="tok_fail">Declined Card (Simulates Failure)</option>
              </select>
            </div>
          </div>
          <button
            disabled={busy}
            type="submit"
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? 'Processing...' : 'Confirm & Pay in Sandbox'}
          </button>
        </form>
      )}
    </div>
  );
}
