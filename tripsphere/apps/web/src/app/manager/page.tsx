'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function ManagerPortalPage() {
  const [propertyId, setPropertyId] = useState('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1');
  const [roomTypeId, setRoomTypeId] = useState('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');
  const [inventoryDate, setInventoryDate] = useState('2026-08-10');
  const [totalUnits, setTotalUnits] = useState(5);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setError(null);
    try {
      await apiFetch(`/properties/${propertyId}/inventory`, {
        method: 'PUT',
        body: JSON.stringify({
          roomTypeId,
          inventoryDate,
          totalUnits: Number(totalUnits),
        }),
      });
      setStatus(`Inventory updated: ${totalUnits} units on ${inventoryDate}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Property Manager Inventory Portal</h1>
        <p className="mt-1 text-xs text-slate-500">
          Update date-based room capacity. PostgreSQL enforces held + booked ≤ total units.
        </p>
      </div>

      {status && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {status}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleUpdate} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600">Property ID</label>
          <input
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600">Room Type ID</label>
          <input
            value={roomTypeId}
            onChange={(e) => setRoomTypeId(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600">Date</label>
            <input
              type="date"
              value={inventoryDate}
              onChange={(e) => setInventoryDate(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Total Units</label>
            <input
              type="number"
              min={0}
              max={500}
              value={totalUnits}
              onChange={(e) => setTotalUnits(Number(e.target.value))}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Update Room Inventory
        </button>
      </form>
    </div>
  );
}
