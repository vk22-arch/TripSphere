import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import { authenticate, requireRole } from '../middleware/auth';
import { AppError } from '../middleware/requestContext';
import { env } from '../config/env';

export const propertiesRouter = Router();

propertiesRouter.get('/', async (req, res, next) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const checkIn = typeof req.query.checkIn === 'string' ? req.query.checkIn : '';
    const checkOut = typeof req.query.checkOut === 'string' ? req.query.checkOut : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    let where = `WHERE p.is_active = TRUE`;
    if (city) {
      params.push(`%${city}%`);
      where += ` AND (p.city ILIKE $${params.length} OR p.country ILIKE $${params.length} OR p.name ILIKE $${params.length})`;
    }

    const propRes = await pool.query(
      `SELECT p.*,
              COALESCE(MIN(rt.base_price_cents), 0) AS min_nightly_cents,
              COALESCE(SUM(rt.total_units), 0) AS total_room_units
       FROM properties p
       LEFT JOIN room_types rt ON rt.property_id = p.id
       ${where}
       GROUP BY p.id
       ORDER BY p.star_rating DESC, p.name ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    // Optional FastAPI ranking & destination analytics enrichment
    let analytics: Record<string, unknown> = {};
    try {
      const candidates = propRes.rows.map((p) => ({
        property_id: p.id,
        name: p.name,
        city: p.city,
        country: p.country,
        star_rating: Number(p.star_rating),
        min_nightly_cents: Number(p.min_nightly_cents) || 15000,
        available_units: Number(p.total_room_units) || 1,
        breakfast_included: true,
        flexible_cancellation: true,
        amenities: Array.isArray(p.amenities) ? p.amenities : [],
      }));

      if (candidates.length > 0) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (env.internalServiceToken) headers['x-internal-token'] = env.internalServiceToken;
        const rankResp = await fetch(`${env.pythonServiceUrl}/v1/search/rank`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ city: city || null, candidates, only_available: true }),
          signal: AbortSignal.timeout(2000),
        });
        if (rankResp.ok) {
          const rankJson = (await rankResp.json()) as { destination_analytics?: Record<string, unknown> };
          analytics = rankJson.destination_analytics || {};
        }
      }
    } catch {
      // Non-blocking enrichment
    }

    res.json({
      data: propRes.rows,
      pagination: { page, limit, count: propRes.rows.length },
      filters: { city, checkIn, checkOut },
      destinationAnalytics: analytics,
    });
  } catch (err) {
    next(err);
  }
});

propertiesRouter.get('/:id', async (req, res, next) => {
  try {
    const propRes = await pool.query(`SELECT * FROM properties WHERE id = $1 AND is_active = TRUE`, [
      req.params.id,
    ]);
    if (propRes.rows.length === 0) {
      throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Property not found');
    }

    const roomsRes = await pool.query(
      `SELECT rt.*,
              json_agg(rp.*) FILTER (WHERE rp.id IS NOT NULL) AS rate_plans
       FROM room_types rt
       LEFT JOIN rate_plans rp ON rp.room_type_id = rt.id AND rp.is_active = TRUE
       WHERE rt.property_id = $1
       GROUP BY rt.id
       ORDER BY rt.base_price_cents ASC`,
      [req.params.id]
    );

    res.json({
      property: propRes.rows[0],
      roomTypes: roomsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

const inventoryUpdateSchema = z.object({
  roomTypeId: z.string().uuid(),
  inventoryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalUnits: z.number().int().min(0).max(500),
  priceOverrideCents: z.number().int().positive().nullable().optional(),
});

propertiesRouter.put(
  '/:id/inventory',
  authenticate,
  requireRole('property_manager', 'admin'),
  async (req, res, next) => {
    try {
      const parsed = inventoryUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid inventory payload', parsed.error.flatten());
      }

      const propRes = await pool.query(`SELECT owner_id FROM properties WHERE id = $1`, [
        req.params.id,
      ]);
      if (propRes.rows.length === 0) {
        throw new AppError(404, 'PROPERTY_NOT_FOUND', 'Property not found');
      }
      if (
        req.user!.role !== 'admin' &&
        propRes.rows[0].owner_id !== req.user!.sub
      ) {
        throw new AppError(403, 'FORBIDDEN', 'You can only manage inventory for your own properties');
      }

      const { roomTypeId, inventoryDate, totalUnits, priceOverrideCents } = parsed.data;
      const updated = await pool.query(
        `INSERT INTO room_inventory (room_type_id, inventory_date, total_units, price_override_cents)
         VALUES ($1, $2::date, $3, $4)
         ON CONFLICT (room_type_id, inventory_date)
         DO UPDATE SET total_units = EXCLUDED.total_units,
                       price_override_cents = EXCLUDED.price_override_cents,
                       updated_at = NOW()
         WHERE room_inventory.held_units + room_inventory.booked_units <= EXCLUDED.total_units
         RETURNING *`,
        [roomTypeId, inventoryDate, totalUnits, priceOverrideCents ?? null]
      );

      if (updated.rows.length === 0) {
        throw new AppError(
          409,
          'CAPACITY_CONFLICT',
          'Cannot reduce totalUnits below currently held + booked units'
        );
      }

      res.json({ inventory: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);
