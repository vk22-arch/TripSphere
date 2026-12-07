import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool';
import { authenticate, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/requestContext';
import {
  cancelReservation,
  confirmReservation,
  createInventoryHold,
} from '../services/reservationEngine';
import { verifyWebhookSignature } from '../services/integrations';

export const bookingsRouter = Router();

const holdSchema = z.object({
  roomTypeId: z.string().uuid(),
  ratePlanId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  units: z.number().int().min(1).max(10).default(1),
  guests: z.number().int().min(1).max(20).default(1),
  idempotencyKey: z.string().min(4).max(128).optional(),
});

bookingsRouter.post('/holds', authenticate, async (req, res, next) => {
  try {
    const parsed = holdSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid hold request', parsed.error.flatten());
    }
    const hold = await withTransaction((client) =>
      createInventoryHold(client, {
        userId: req.user!.sub,
        ...parsed.data,
      })
    );
    res.status(201).json({ hold });
  } catch (err) {
    next(err);
  }
});

const confirmSchema = z.object({
  holdId: z.string().uuid(),
  cardToken: z.string().min(3).max(64),
  promoCode: z.string().max(32).optional().nullable(),
  idempotencyKey: z.string().min(6).max(128),
  guests: z
    .array(
      z.object({
        fullName: z.string().min(2).max(120),
        email: z.string().email(),
        phone: z.string().max(32).optional(),
        isPrimary: z.boolean().optional(),
      })
    )
    .min(1),
});

bookingsRouter.post('/reservations', authenticate, async (req, res, next) => {
  try {
    const parsed = confirmSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid reservation payload', parsed.error.flatten());
    }

    const reservation = await withTransaction((client) =>
      confirmReservation(client, {
        userId: req.user!.sub,
        userEmail: req.user!.email,
        holdId: parsed.data.holdId,
        cardToken: parsed.data.cardToken,
        promoCode: parsed.data.promoCode,
        guests: parsed.data.guests,
        idempotencyKey: parsed.data.idempotencyKey,
        requestId: req.requestId,
      })
    );
    res.status(201).json({ reservation });
  } catch (err) {
    next(err);
  }
});

bookingsRouter.get('/reservations', authenticate, async (req, res, next) => {
  try {
    const isStaff = req.user!.role === 'support_agent' || req.user!.role === 'admin';
    const result = isStaff
      ? await pool.query(
          `SELECT r.*, p.name AS property_name, p.city, rt.name AS room_type_name
           FROM reservations r
           JOIN properties p ON p.id = r.property_id
           JOIN room_types rt ON rt.id = r.room_type_id
           ORDER BY r.created_at DESC
           LIMIT 100`
        )
      : await pool.query(
          `SELECT r.*, p.name AS property_name, p.city, rt.name AS room_type_name
           FROM reservations r
           JOIN properties p ON p.id = r.property_id
           JOIN room_types rt ON rt.id = r.room_type_id
           WHERE r.user_id = $1
           ORDER BY r.created_at DESC`,
          [req.user!.sub]
        );

    res.json({ reservations: result.rows });
  } catch (err) {
    next(err);
  }
});

bookingsRouter.get('/reservations/:bookingRef', authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.*, p.name AS property_name, p.city, p.country, p.address, p.timezone,
              rt.name AS room_type_name
       FROM reservations r
       JOIN properties p ON p.id = r.property_id
       JOIN room_types rt ON rt.id = r.room_type_id
       WHERE r.booking_ref = $1`,
      [req.params.bookingRef]
    );
    if (result.rows.length === 0) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }
    const row = result.rows[0];
    const isPrivileged = req.user!.role === 'support_agent' || req.user!.role === 'admin';
    if (row.user_id !== req.user!.sub && !isPrivileged) {
      // Safe access: return 404 or 403 without leaking existence of other travelers' data
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this booking reference');
    }

    const guests = await pool.query(
      `SELECT id, full_name, email, phone, is_primary FROM reservation_guests WHERE reservation_id = $1`,
      [row.id]
    );
    res.json({ reservation: row, guests: guests.rows });
  } catch (err) {
    next(err);
  }
});

bookingsRouter.post('/reservations/:id/cancel', authenticate, async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || 'Cancelled by traveler').slice(0, 500);
    const result = await withTransaction((client) =>
      cancelReservation(client, {
        reservationId: req.params.id,
        actorId: req.user!.sub,
        actorRole: req.user!.role,
        reason,
        requestId: req.requestId,
      })
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// HMAC-verified Payment Provider Webhook (idempotent reconciliation)
bookingsRouter.post('/payments/webhook', async (req, res, next) => {
  try {
    const rawBody = JSON.stringify(req.body);
    const signature = req.headers['x-webhook-signature'] as string | undefined;
    if (!verifyWebhookSignature(rawBody, signature)) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed');
    }

    const { providerPaymentId, status } = req.body as {
      providerPaymentId?: string;
      status?: string;
    };
    if (!providerPaymentId || !status) {
      throw new AppError(400, 'VALIDATION_ERROR', 'providerPaymentId and status are required');
    }

    const updated = await pool.query(
      `UPDATE payments
       SET webhook_verified = TRUE,
           status = CASE WHEN status = 'refunded' THEN status ELSE $2 END,
           updated_at = NOW()
       WHERE provider_payment_id = $1
       RETURNING id, status, webhook_verified`,
      [providerPaymentId, status]
    );

    res.json({ reconciled: updated.rows.length > 0, payment: updated.rows[0] || null });
  } catch (err) {
    next(err);
  }
});

// Staff-only operational endpoint to view dead-letter failed jobs
bookingsRouter.get(
  '/admin/failed-jobs',
  authenticate,
  requireRole('admin', 'support_agent'),
  async (_req, res, next) => {
    try {
      const jobs = await pool.query(
        `SELECT * FROM failed_jobs ORDER BY created_at DESC LIMIT 50`
      );
      res.json({ failedJobs: jobs.rows });
    } catch (err) {
      next(err);
    }
  }
);
