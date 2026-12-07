import { describe, it, expect } from 'vitest';
import { createInventoryHold, confirmReservation } from '../src/services/reservationEngine';
import { DbQueryClient } from '../src/db/pool';

function createMockDb(initialTotalUnits = 1): {
  db: DbQueryClient;
  state: { heldUnits: number; bookedUnits: number; holds: any[]; reservations: any[] };
} {
  const state = {
    heldUnits: 0,
    bookedUnits: 0,
    holds: [] as any[],
    reservations: [] as any[],
  };

  const db: DbQueryClient = {
    async query(text: string, params: unknown[] = []) {
      if (text.includes('FROM inventory_holds WHERE idempotency_key')) {
        const match = state.holds.find((h) => h.idempotency_key === params[0]);
        return { rows: match ? [match] : [], rowCount: match ? 1 : 0 };
      }
      if (text.includes('FROM room_types rt')) {
        return { rows: [{ id: params[0], max_guests: 2, rate_plan_id: params[1] }], rowCount: 1 };
      }
      if (text.includes('FROM room_inventory') && text.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: 'inv-1',
              inventory_date: '2026-08-10',
              total_units: initialTotalUnits,
              held_units: state.heldUnits,
              booked_units: state.bookedUnits,
            },
          ],
          rowCount: 1,
        };
      }
      if (text.includes('UPDATE room_inventory') && text.includes('held_units = held_units +')) {
        state.heldUnits += Number(params[0]);
        return { rows: [], rowCount: 1 };
      }
      if (text.includes('INSERT INTO inventory_holds')) {
        const hold = {
          id: `hold-${state.holds.length + 1}`,
          user_id: params[0],
          room_type_id: params[1],
          rate_plan_id: params[2],
          check_in: params[3],
          check_out: params[4],
          units: params[5],
          guests: params[6],
          status: 'active',
          expires_at: params[7],
          idempotency_key: params[8],
        };
        state.holds.push(hold);
        return { rows: [hold], rowCount: 1 };
      }
      if (text.includes('FROM reservations WHERE idempotency_key')) {
        const match = state.reservations.find((r) => r.idempotency_key === params[0]);
        return { rows: match ? [match] : [], rowCount: match ? 1 : 0 };
      }
      if (text.includes('FROM inventory_holds h')) {
        const hold = state.holds.find((h) => h.id === params[0]);
        if (!hold) return { rows: [], rowCount: 0 };
        return {
          rows: [
            {
              ...hold,
              property_id: 'prop-1',
              base_price_cents: 20000,
              currency: 'USD',
              max_guests: 2,
              seasonal_multiplier: '1.000',
              property_name: 'Test Hotel',
            },
          ],
          rowCount: 1,
        };
      }
      if (text.includes('UPDATE room_inventory') && text.includes('booked_units = booked_units +')) {
        const u = Number(params[0]);
        state.heldUnits = Math.max(0, state.heldUnits - u);
        state.bookedUnits += u;
        return { rows: [], rowCount: 1 };
      }
      if (text.includes('UPDATE inventory_holds SET status')) {
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  return { db, state };
}

describe('Reservation Consistency Engine (Assessments 07, 12, 15)', () => {
  it('prevents two users from holding the last remaining room for overlapping dates', async () => {
    const { db, state } = createMockDb(1);

    const hold1 = await createInventoryHold(db, {
      userId: 'user-1',
      roomTypeId: 'rt-1',
      ratePlanId: 'rp-1',
      checkIn: '2026-08-10',
      checkOut: '2026-08-11',
      units: 1,
      guests: 2,
      idempotencyKey: 'idem-u1',
    });
    expect(hold1.status).toBe('active');
    expect(state.heldUnits).toBe(1);

    await expect(
      createInventoryHold(db, {
        userId: 'user-2',
        roomTypeId: 'rt-1',
        ratePlanId: 'rp-1',
        checkIn: '2026-08-10',
        checkOut: '2026-08-11',
        units: 1,
        guests: 2,
        idempotencyKey: 'idem-u2',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'INSUFFICIENT_INVENTORY' });
  });

  it('does NOT confirm reservation or book inventory when sandbox payment fails', async () => {
    const { db, state } = createMockDb(1);
    const hold = await createInventoryHold(db, {
      userId: 'user-1',
      roomTypeId: 'rt-1',
      ratePlanId: 'rp-1',
      checkIn: '2026-08-10',
      checkOut: '2026-08-11',
      units: 1,
      guests: 2,
    });

    await expect(
      confirmReservation(db, {
        userId: 'user-1',
        userEmail: 'u1@tripsphere.dev',
        holdId: hold.id,
        cardToken: 'tok_fail',
        guests: [{ fullName: 'Aarav Mehta', email: 'u1@tripsphere.dev', isPrimary: true }],
        idempotencyKey: 'confirm-fail-1',
      })
    ).rejects.toMatchObject({ statusCode: 402, code: 'PAYMENT_FAILED' });

    expect(state.bookedUnits).toBe(0);
    expect(state.reservations.length).toBe(0);
  });

  it('supports idempotent hold retries without double-holding inventory', async () => {
    const { db, state } = createMockDb(2);
    const h1 = await createInventoryHold(db, {
      userId: 'user-1',
      roomTypeId: 'rt-1',
      ratePlanId: 'rp-1',
      checkIn: '2026-08-10',
      checkOut: '2026-08-11',
      units: 1,
      guests: 1,
      idempotencyKey: 'retry-key-123',
    });
    const h2 = await createInventoryHold(db, {
      userId: 'user-1',
      roomTypeId: 'rt-1',
      ratePlanId: 'rp-1',
      checkIn: '2026-08-10',
      checkOut: '2026-08-11',
      units: 1,
      guests: 1,
      idempotencyKey: 'retry-key-123',
    });
    expect(h1.id).toBe(h2.id);
    expect(state.heldUnits).toBe(1);
  });
});
