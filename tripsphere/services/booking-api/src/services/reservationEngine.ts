import crypto from 'crypto';
import { DbQueryClient } from '../db/pool';
import { AppError, metrics } from '../middleware/requestContext';
import { env } from '../config/env';
import { getCancellationFee, getPricingQuote } from './pricingClient';
import { processSandboxPayment, sendSandboxEmail } from './integrations';

export function generateBookingRef(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TRP-${year}-${suffix}`;
}

export async function createInventoryHold(
  db: DbQueryClient,
  params: {
    userId: string;
    roomTypeId: string;
    ratePlanId: string;
    checkIn: string;
    checkOut: string;
    units: number;
    guests: number;
    idempotencyKey?: string;
  }
) {
  if (params.checkOut <= params.checkIn) {
    throw new AppError(400, 'INVALID_DATES', 'checkOut must be strictly after checkIn');
  }

  // Idempotent replay check
  if (params.idempotencyKey) {
    const existing = await db.query(
      `SELECT * FROM inventory_holds WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );
    if (existing.rows.length > 0) {
      return existing.rows[0];
    }
  }

  // Validate room capacity & rate plan
  const rtRes = await db.query(
    `SELECT rt.id, rt.max_guests, rp.id AS rate_plan_id
     FROM room_types rt
     JOIN rate_plans rp ON rp.room_type_id = rt.id
     WHERE rt.id = $1 AND rp.id = $2 AND rp.is_active = TRUE`,
    [params.roomTypeId, params.ratePlanId]
  );
  if (rtRes.rows.length === 0) {
    throw new AppError(404, 'ROOM_OR_RATE_NOT_FOUND', 'Room type or rate plan not found');
  }
  const maxGuests = rtRes.rows[0].max_guests * params.units;
  if (params.guests > maxGuests) {
    throw new AppError(
      400,
      'CAPACITY_EXCEEDED',
      `Guests (${params.guests}) exceed room capacity (${maxGuests})`
    );
  }

  // Lock date-based inventory rows in deterministic ASC order to prevent deadlocks
  const invRes = await db.query(
    `SELECT id, inventory_date, total_units, held_units, booked_units
     FROM room_inventory
     WHERE room_type_id = $1
       AND inventory_date >= $2::date
       AND inventory_date < $3::date
     ORDER BY inventory_date ASC
     FOR UPDATE`,
    [params.roomTypeId, params.checkIn, params.checkOut]
  );

  const expectedNights = Math.round(
    (new Date(params.checkOut).getTime() - new Date(params.checkIn).getTime()) /
      (1000 * 60 * 60 * 24)
  );
  if (invRes.rows.length < expectedNights) {
    throw new AppError(
      409,
      'INVENTORY_NOT_INITIALIZED',
      'Inventory is not open for all selected dates'
    );
  }

  for (const row of invRes.rows) {
    const available = row.total_units - row.held_units - row.booked_units;
    if (available < params.units) {
      throw new AppError(
        409,
        'INSUFFICIENT_INVENTORY',
        `Only ${available} unit(s) remaining for ${row.inventory_date}`
      );
    }
  }

  await db.query(
    `UPDATE room_inventory
     SET held_units = held_units + $1, updated_at = NOW()
     WHERE room_type_id = $2
       AND inventory_date >= $3::date
       AND inventory_date < $4::date`,
    [params.units, params.roomTypeId, params.checkIn, params.checkOut]
  );

  const expiresAt = new Date(Date.now() + env.holdTtlMinutes * 60 * 1000).toISOString();
  const holdRes = await db.query(
    `INSERT INTO inventory_holds
       (user_id, room_type_id, rate_plan_id, check_in, check_out, units, guests, status, expires_at, idempotency_key)
     VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, 'active', $8::timestamptz, $9)
     RETURNING *`,
    [
      params.userId,
      params.roomTypeId,
      params.ratePlanId,
      params.checkIn,
      params.checkOut,
      params.units,
      params.guests,
      expiresAt,
      params.idempotencyKey || null,
    ]
  );

  metrics.holdsCreated += 1;
  return holdRes.rows[0];
}

export async function releaseExpiredHolds(db: DbQueryClient): Promise<number> {
  const expiredRes = await db.query(
    `SELECT id, room_type_id, check_in, check_out, units
     FROM inventory_holds
     WHERE status = 'active' AND expires_at < NOW()
     FOR UPDATE SKIP LOCKED`
  );

  for (const hold of expiredRes.rows) {
    await db.query(
      `UPDATE room_inventory
       SET held_units = GREATEST(0, held_units - $1), updated_at = NOW()
       WHERE room_type_id = $2
         AND inventory_date >= $3::date
         AND inventory_date < $4::date`,
      [hold.units, hold.room_type_id, hold.check_in, hold.check_out]
    );

    await db.query(`UPDATE inventory_holds SET status = 'expired' WHERE id = $1`, [
      hold.id,
    ]);
  }

  return expiredRes.rows.length;
}

export async function confirmReservation(
  db: DbQueryClient,
  params: {
    userId: string;
    userEmail: string;
    holdId: string;
    cardToken: string;
    promoCode?: string | null;
    guests: Array<{ fullName: string; email: string; phone?: string; isPrimary?: boolean }>;
    idempotencyKey: string;
    requestId?: string;
  }
) {
  // Idempotent reservation check
  const existingRes = await db.query(
    `SELECT * FROM reservations WHERE idempotency_key = $1`,
    [params.idempotencyKey]
  );
  if (existingRes.rows.length > 0) {
    return existingRes.rows[0];
  }

  const holdRes = await db.query(
    `SELECT h.*, rt.property_id, rt.base_price_cents, rt.currency, rt.max_guests,
            rp.seasonal_multiplier, p.name AS property_name
     FROM inventory_holds h
     JOIN room_types rt ON rt.id = h.room_type_id
     JOIN rate_plans rp ON rp.id = h.rate_plan_id
     JOIN properties p ON p.id = rt.property_id
     WHERE h.id = $1
     FOR UPDATE OF h`,
    [params.holdId]
  );

  if (holdRes.rows.length === 0) {
    throw new AppError(404, 'HOLD_NOT_FOUND', 'Inventory hold not found');
  }
  const hold = holdRes.rows[0];

  if (hold.user_id !== params.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this inventory hold');
  }
  if (hold.status !== 'active') {
    throw new AppError(409, 'HOLD_NOT_ACTIVE', `Hold is already ${hold.status}`);
  }
  if (new Date(hold.expires_at).getTime() < Date.now()) {
    // Release expired hold immediately
    await db.query(
      `UPDATE room_inventory
       SET held_units = GREATEST(0, held_units - $1), updated_at = NOW()
       WHERE room_type_id = $2 AND inventory_date >= $3::date AND inventory_date < $4::date`,
      [hold.units, hold.room_type_id, hold.check_in, hold.check_out]
    );
    await db.query(`UPDATE inventory_holds SET status = 'expired' WHERE id = $1`, [
      hold.id,
    ]);
    throw new AppError(409, 'HOLD_EXPIRED', 'Inventory hold has expired. Please re-select dates.');
  }

  // Authoritative server-side pricing quote
  const quote = await getPricingQuote({
    base_price_cents: Number(hold.base_price_cents),
    currency: hold.currency,
    check_in: String(hold.check_in).slice(0, 10),
    check_out: String(hold.check_out).slice(0, 10),
    units: Number(hold.units),
    guests: Number(hold.guests),
    max_guests_per_unit: Number(hold.max_guests),
    seasonal_multiplier: String(hold.seasonal_multiplier),
    promo_code: params.promoCode || null,
  });

  // Process sandbox payment
  const paymentResult = await processSandboxPayment({
    amountCents: quote.total_cents,
    currency: quote.currency,
    cardToken: params.cardToken,
    idempotencyKey: params.idempotencyKey,
  });

  if (paymentResult.status === 'failed') {
    // Payment failed: do NOT confirm reservation or book inventory!
    throw new AppError(
      402,
      'PAYMENT_FAILED',
      paymentResult.failureReason || 'Payment failed; reservation was not confirmed.'
    );
  }

  // Lock inventory & convert held_units -> booked_units
  await db.query(
    `SELECT id FROM room_inventory
     WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date
     ORDER BY inventory_date ASC
     FOR UPDATE`,
    [hold.room_type_id, hold.check_in, hold.check_out]
  );

  await db.query(
    `UPDATE room_inventory
     SET held_units = GREATEST(0, held_units - $1),
         booked_units = booked_units + $1,
         updated_at = NOW()
     WHERE room_type_id = $2 AND inventory_date >= $3::date AND inventory_date < $4::date`,
    [hold.units, hold.room_type_id, hold.check_in, hold.check_out]
  );

  await db.query(`UPDATE inventory_holds SET status = 'converted' WHERE id = $1`, [hold.id]);

  const bookingRef = generateBookingRef();
  const resInsert = await db.query(
    `INSERT INTO reservations
       (booking_ref, user_id, property_id, room_type_id, rate_plan_id, hold_id,
        check_in, check_out, units, guests_count, status,
        subtotal_cents, tax_cents, discount_cents, total_cents, currency,
        pricing_snapshot, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,'confirmed',$11,$12,$13,$14,$15,$16,$17)
     RETURNING *`,
    [
      bookingRef,
      params.userId,
      hold.property_id,
      hold.room_type_id,
      hold.rate_plan_id,
      hold.id,
      hold.check_in,
      hold.check_out,
      hold.units,
      hold.guests,
      quote.subtotal_cents,
      quote.tax_cents,
      quote.discount_cents,
      quote.total_cents,
      quote.currency,
      JSON.stringify(quote),
      params.idempotencyKey,
    ]
  );

  const reservation = resInsert.rows[0];

  for (const guest of params.guests) {
    await db.query(
      `INSERT INTO reservation_guests (reservation_id, full_name, email, phone, is_primary)
       VALUES ($1, $2, $3, $4, $5)`,
      [reservation.id, guest.fullName, guest.email, guest.phone || null, Boolean(guest.isPrimary)]
    );
  }

  await db.query(
    `INSERT INTO payments
       (reservation_id, provider, provider_payment_id, amount_cents, currency, status, idempotency_key, webhook_verified)
     VALUES ($1, 'sandbox', $2, $3, $4, 'succeeded', $5, TRUE)`,
    [
      reservation.id,
      paymentResult.providerPaymentId,
      quote.total_cents,
      quote.currency,
      params.idempotencyKey,
    ]
  );

  await db.query(
    `INSERT INTO audit_logs (actor_id, entity_type, entity_id, action, after_state, request_id)
     VALUES ($1, 'reservation', $2, 'CONFIRMED', $3, $4)`,
    [params.userId, reservation.id, JSON.stringify({ bookingRef, status: 'confirmed' }), params.requestId || null]
  );

  metrics.reservationsConfirmed += 1;

  await sendSandboxEmail({
    to: params.userEmail,
    subject: `TripSphere Booking Confirmed: ${bookingRef}`,
    template: 'booking_confirmation',
    data: { bookingRef, propertyName: hold.property_name, totalCents: quote.total_cents },
  });

  return reservation;
}

export async function cancelReservation(
  db: DbQueryClient,
  params: {
    reservationId: string;
    actorId: string;
    actorRole: string;
    reason: string;
    requestId?: string;
  }
) {
  const resQuery = await db.query(
    `SELECT r.*, rp.cancellation_policy, rp.free_cancel_hours_before, rp.cancel_fee_percent,
            p.timezone
     FROM reservations r
     JOIN rate_plans rp ON rp.id = r.rate_plan_id
     JOIN properties p ON p.id = r.property_id
     WHERE r.id = $1
     FOR UPDATE OF r`,
    [params.reservationId]
  );
  if (resQuery.rows.length === 0) {
    throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
  }
  const reservation = resQuery.rows[0];

  const isPrivileged = params.actorRole === 'support_agent' || params.actorRole === 'admin';
  if (reservation.user_id !== params.actorId && !isPrivileged) {
    throw new AppError(403, 'FORBIDDEN', 'You are not authorized to cancel this reservation');
  }
  if (reservation.status === 'cancelled' || reservation.status === 'refunded') {
    throw new AppError(409, 'ALREADY_CANCELLED', 'Reservation is already cancelled');
  }

  // Evaluate check-in at 15:00 local property time -> UTC
  const checkInLocalIso = `${String(reservation.check_in).slice(0, 10)}T15:00:00Z`;
  const feeInfo = await getCancellationFee({
    total_cents: Number(reservation.total_cents),
    currency: reservation.currency,
    policy: reservation.cancellation_policy,
    free_cancel_hours_before: Number(reservation.free_cancel_hours_before),
    cancel_fee_percent: String(reservation.cancel_fee_percent),
    check_in_utc: checkInLocalIso,
    cancelled_at_utc: new Date().toISOString(),
  });

  await db.query(
    `UPDATE room_inventory
     SET booked_units = GREATEST(0, booked_units - $1), updated_at = NOW()
     WHERE room_type_id = $2 AND inventory_date >= $3::date AND inventory_date < $4::date`,
    [reservation.units, reservation.room_type_id, reservation.check_in, reservation.check_out]
  );

  const nextStatus = feeInfo.refund_cents > 0 ? 'refunded' : 'cancelled';
  const updated = await db.query(
    `UPDATE reservations
     SET status = $1, cancelled_at = NOW(), cancellation_reason = $2, updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [nextStatus, params.reason, reservation.id]
  );

  const payRes = await db.query(
    `SELECT id FROM payments WHERE reservation_id = $1 AND status = 'succeeded' LIMIT 1`,
    [reservation.id]
  );
  if (payRes.rows.length > 0 && feeInfo.refund_cents > 0) {
    await db.query(
      `INSERT INTO refunds (payment_id, reservation_id, amount_cents, fee_cents, status, provider_refund_id)
       VALUES ($1, $2, $3, $4, 'succeeded', $5)`,
      [
        payRes.rows[0].id,
        reservation.id,
        feeInfo.refund_cents,
        feeInfo.fee_cents,
        `ref_sbx_${crypto.randomBytes(6).toString('hex')}`,
      ]
    );
    await db.query(`UPDATE payments SET status = 'refunded', updated_at = NOW() WHERE id = $1`, [
      payRes.rows[0].id,
    ]);
  }

  await db.query(
    `INSERT INTO audit_logs (actor_id, entity_type, entity_id, action, before_state, after_state, request_id)
     VALUES ($1, 'reservation', $2, 'CANCELLED', $3, $4, $5)`,
    [
      params.actorId,
      reservation.id,
      JSON.stringify({ status: reservation.status }),
      JSON.stringify({ status: nextStatus, refundCents: feeInfo.refund_cents, feeCents: feeInfo.fee_cents }),
      params.requestId || null,
    ]
  );

  metrics.reservationsCancelled += 1;

  return {
    reservation: updated.rows[0],
    cancellation: feeInfo,
  };
}
