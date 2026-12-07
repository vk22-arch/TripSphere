# TripSphere Database Layer (Assessment 03)

## System of Record
PostgreSQL 16 is the authoritative system of record for all TripSphere entities:
- **Auth**: `users`, `refresh_tokens`
- **Catalog**: `properties`, `room_types`, `rate_plans`
- **Inventory & Concurrency**: `room_inventory`, `inventory_holds`
- **Booking & Billing**: `reservations`, `reservation_guests`, `payments`, `refunds`
- **Observability & Recovery**: `audit_logs`, `failed_jobs`

## Concurrency & Data-Integrity Guarantees
1. **Database-level capacity invariant**: `room_inventory` enforces `CHECK (held_units + booked_units <= total_units)`. Even if application code has a bug, PostgreSQL rejects any over-allocation.
2. **Row-level locking (`SELECT ... FOR UPDATE`)**: Inventory holds lock the target `room_inventory` rows in deterministic `inventory_date ASC` order to prevent deadlocks across concurrent requests.
3. **Idempotency constraints**: `inventory_holds.idempotency_key`, `reservations.idempotency_key`, and `payments.idempotency_key` are `UNIQUE`, preventing duplicate holds, bookings, or charges on network retries.
4. **Explicit integer cents**: Monetary values use `BIGINT` (`*_cents`) rather than floating-point types to avoid rounding drift.
5. **Timezone awareness**: `properties.timezone` stores the IANA timezone (e.g., `Asia/Tokyo`, `America/New_York`) so cancellation cutoff windows (`free_cancel_hours_before`) are evaluated accurately at property local check-in time.
