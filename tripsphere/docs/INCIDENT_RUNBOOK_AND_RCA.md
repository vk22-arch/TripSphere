# TripSphere Incident Runbook & Root Cause Analysis (Assessment 15)

## 1. Double Booking Under Concurrent Requests
- **Symptom**: Two travelers attempt to reserve the last remaining room for overlapping dates simultaneously.
- **Root Cause (Prevented)**: Read-then-write without row locking allows race conditions.
- **Mitigation & Permanent Fix**:
  1. `createInventoryHold` executes inside a PostgreSQL transaction using `SELECT ... FROM room_inventory WHERE ... ORDER BY inventory_date ASC FOR UPDATE`.
  2. `room_inventory` enforces `CHECK (held_units + booked_units <= total_units)`.
- **Regression Test**: `services/booking-api/tests/reservation.concurrency.test.ts` ("prevents two users from holding the last remaining room").

## 2. Stale Inventory from Abandoned Checkouts
- **Symptom**: Holds remain active after traveler abandons checkout, reducing sellable rooms.
- **Mitigation & Permanent Fix**:
  1. `holdExpiryWorker.ts` runs every 60s via BullMQ (`FOR UPDATE SKIP LOCKED`) to release `held_units` and mark expired holds.
  2. `confirmReservation` also checks `expires_at < NOW()` inline and releases immediately if expired.

## 3. Payment Failure Leaving Confirmed Booking
- **Symptom**: Payment declines, yet reservation or `booked_units` is persisted.
- **Mitigation & Permanent Fix**:
  1. `confirmReservation` validates payment outcome **before** converting `held_units -> booked_units` or inserting `reservations`, and wraps everything in `withTransaction` so any error triggers `ROLLBACK`.
- **Regression Test**: `reservation.concurrency.test.ts` ("does NOT confirm reservation or book inventory when sandbox payment fails").

## 4. Duplicate Payment Webhooks & Provider Outages
- **Symptom**: Payment provider retries webhook delivery; or FastAPI pricing service times out.
- **Mitigation & Permanent Fix**:
  1. Webhooks verify HMAC-SHA256 (`verifyWebhookSignature` with `crypto.timingSafeEqual`) and update idempotently by `provider_payment_id`.
  2. `pricingClient.ts` uses `AbortSignal.timeout(3000)` + retry + deterministic fallback if `pricing-search` is unreachable.
