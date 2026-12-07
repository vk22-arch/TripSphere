'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, formatMoney } from '@/lib/api';

interface PropertyItem {
  id: string;
  name: string;
  city: string;
  country: string;
  star_rating: string;
  description: string;
  min_nightly_cents: number;
  total_room_units: number;
  image_url: string | null;
  amenities: string[];
}

export default function HomePage() {
  const [cityInput, setCityInput] = useState('');
  const [appliedCity, setAppliedCity] = useState('');
  const [checkIn, setCheckIn] = useState('2026-08-10');
  const [checkOut, setCheckOut] = useState('2026-08-13');
  const [guests, setGuests] = useState(2);

  const { data, isLoading, error } = useQuery({
    queryKey: ['properties', appliedCity, checkIn, checkOut],
    queryFn: () =>
      apiFetch<{
        data: PropertyItem[];
        destinationAnalytics: Record<string, { property_count: number; avg_nightly_cents: number }>;
      }>(
        `/properties?city=${encodeURIComponent(appliedCity)}&checkIn=${checkIn}&checkOut=${checkOut}`
      ),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedCity(cityInput);
  };

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-r from-brand-900 to-brand-700 p-6 text-white shadow-md sm:p-8">
        <h1 className="text-2xl font-bold sm:text-3xl">
          Find verified stays with real-time inventory holds
        </h1>
        <p className="mt-2 text-sm text-blue-100">
          Search destinations, compare refundable rate plans, and lock rooms safely with sandbox checkout.
        </p>

        <form
          onSubmit={handleSearch}
          className="mt-6 grid grid-cols-1 gap-3 rounded-xl bg-white p-3 text-slate-900 shadow sm:grid-cols-5"
        >
          <div className="sm:col-span-2">
            <label htmlFor="city" className="block text-xs font-semibold text-slate-500">
              Destination
            </label>
            <input
              id="city"
              type="text"
              placeholder="Kyoto, Lisbon, New York..."
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="checkIn" className="block text-xs font-semibold text-slate-500">
              Check-in
            </label>
            <input
              id="checkIn"
              type="date"
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="checkOut" className="block text-xs font-semibold text-slate-500">
              Check-out
            </label>
            <input
              id="checkOut"
              type="date"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
            />
          </div>
          <div className="flex flex-col justify-end">
            <button
              type="submit"
              className="h-10 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Search ({guests} guests)
            </button>
          </div>
        </form>
      </section>

      {isLoading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading available properties...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Could not load properties: {(error as Error).message}
        </div>
      )}

      {data && data.data.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No properties matched your search. Try clearing the destination filter.
        </div>
      )}

      <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {data?.data.map((prop) => (
          <article
            key={prop.id}
            className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
          >
            <div className="h-44 w-full bg-slate-200">
              {prop.image_url && (
                <img
                  src={prop.image_url}
                  alt={prop.name}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="flex flex-1 flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>
                    {prop.city}, {prop.country}
                  </span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">
                    ★ {prop.star_rating}
                  </span>
                </div>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{prop.name}</h2>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{prop.description}</p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <div>
                  <span className="text-xs text-slate-500">From </span>
                  <span className="text-base font-bold text-slate-900">
                    {formatMoney(Number(prop.min_nightly_cents))}
                  </span>
                  <span className="text-xs text-slate-500"> / night</span>
                </div>
                <Link
                  href={`/properties/${prop.id}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}`}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Select Room
                </Link>
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
