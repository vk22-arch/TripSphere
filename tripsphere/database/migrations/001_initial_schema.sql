-- =============================================================================
-- TripSphere Migration 001: Core Travel & Reservation Schema
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('traveler', 'property_manager', 'support_agent', 'admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

-- 2. Properties, Room Types & Rate Plans
CREATE TABLE IF NOT EXISTS properties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) NOT NULL UNIQUE,
    city VARCHAR(120) NOT NULL,
    country VARCHAR(120) NOT NULL,
    address TEXT NOT NULL,
    latitude NUMERIC(9, 6) NOT NULL,
    longitude NUMERIC(9, 6) NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    star_rating NUMERIC(2, 1) NOT NULL CHECK (star_rating >= 1.0 AND star_rating <= 5.0),
    description TEXT NOT NULL,
    amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
    image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_properties_city_country ON properties(LOWER(city), LOWER(country)) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_properties_owner ON properties(owner_id);

CREATE TABLE IF NOT EXISTS room_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    code VARCHAR(48) NOT NULL,
    max_guests INT NOT NULL CHECK (max_guests >= 1 AND max_guests <= 12),
    base_price_cents BIGINT NOT NULL CHECK (base_price_cents > 0),
    currency CHAR(3) NOT NULL DEFAULT 'USD',
    total_units INT NOT NULL CHECK (total_units >= 1),
    amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (property_id, code)
);

CREATE INDEX IF NOT EXISTS idx_room_types_property ON room_types(property_id);

CREATE TABLE IF NOT EXISTS rate_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    name VARCHAR(160) NOT NULL,
    cancellation_policy VARCHAR(32) NOT NULL CHECK (cancellation_policy IN ('flexible', 'moderate', 'strict')),
    free_cancel_hours_before INT NOT NULL DEFAULT 24 CHECK (free_cancel_hours_before >= 0),
    cancel_fee_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (cancel_fee_percent >= 0 AND cancel_fee_percent <= 100),
    seasonal_multiplier NUMERIC(5, 3) NOT NULL DEFAULT 1.000 CHECK (seasonal_multiplier > 0),
    breakfast_included BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_plans_room_type ON rate_plans(room_type_id) WHERE is_active = TRUE;

-- 3. Date-Based Inventory (System of Record for Concurrency Control)
CREATE TABLE IF NOT EXISTS room_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    inventory_date DATE NOT NULL,
    total_units INT NOT NULL CHECK (total_units >= 0),
    held_units INT NOT NULL DEFAULT 0 CHECK (held_units >= 0),
    booked_units INT NOT NULL DEFAULT 0 CHECK (booked_units >= 0),
    price_override_cents BIGINT CHECK (price_override_cents IS NULL OR price_override_cents > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (room_type_id, inventory_date),
    CONSTRAINT chk_inventory_capacity CHECK (held_units + booked_units <= total_units)
);

CREATE INDEX IF NOT EXISTS idx_room_inventory_lookup ON room_inventory(room_type_id, inventory_date);

-- 4. Inventory Holds (TTL-bounded Locks)
CREATE TABLE IF NOT EXISTS inventory_holds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
    rate_plan_id UUID NOT NULL REFERENCES rate_plans(id) ON DELETE RESTRICT,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    units INT NOT NULL CHECK (units >= 1),
    guests INT NOT NULL CHECK (guests >= 1),
    status VARCHAR(24) NOT NULL CHECK (status IN ('active', 'converted', 'expired', 'released')),
    expires_at TIMESTAMPTZ NOT NULL,
    idempotency_key VARCHAR(128) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_hold_dates CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_holds_expiry ON inventory_holds(status, expires_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_holds_user ON inventory_holds(user_id);

-- 5. Reservations & Guests
CREATE TABLE IF NOT EXISTS reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_ref VARCHAR(24) NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    property_id UUID NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
    room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE RESTRICT,
    rate_plan_id UUID NOT NULL REFERENCES rate_plans(id) ON DELETE RESTRICT,
    hold_id UUID UNIQUE REFERENCES inventory_holds(id) ON DELETE RESTRICT,
    check_in DATE NOT NULL,
    check_out DATE NOT NULL,
    units INT NOT NULL CHECK (units >= 1),
    guests_count INT NOT NULL CHECK (guests_count >= 1),
    status VARCHAR(32) NOT NULL CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'refunded', 'payment_failed')),
    subtotal_cents BIGINT NOT NULL CHECK (subtotal_cents >= 0),
    tax_cents BIGINT NOT NULL CHECK (tax_cents >= 0),
    discount_cents BIGINT NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
    total_cents BIGINT NOT NULL CHECK (total_cents >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'USD',
    pricing_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    idempotency_key VARCHAR(128) UNIQUE,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_reservation_dates CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_property ON reservations(property_id, check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_reservations_booking_ref ON reservations(booking_ref);

CREATE TABLE IF NOT EXISTS reservation_guests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(40),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_reservation_guests_res ON reservation_guests(reservation_id);

-- 6. Payments & Refunds
CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    provider VARCHAR(32) NOT NULL DEFAULT 'sandbox',
    provider_payment_id VARCHAR(128) UNIQUE,
    amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
    currency CHAR(3) NOT NULL DEFAULT 'USD',
    status VARCHAR(32) NOT NULL CHECK (status IN ('initiated', 'succeeded', 'failed', 'refunded', 'partially_refunded')),
    idempotency_key VARCHAR(128) UNIQUE,
    webhook_verified BOOLEAN NOT NULL DEFAULT FALSE,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_reservation ON payments(reservation_id);

CREATE TABLE IF NOT EXISTS refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
    amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
    fee_cents BIGINT NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
    status VARCHAR(24) NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
    provider_refund_id VARCHAR(128) UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refunds_reservation ON refunds(reservation_id);

-- 7. Audit Trail & Dead-Letter Failed Jobs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    entity_type VARCHAR(64) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    before_state JSONB,
    after_state JSONB,
    request_id VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS failed_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    queue_name VARCHAR(64) NOT NULL,
    job_id VARCHAR(128) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 1,
    status VARCHAR(24) NOT NULL DEFAULT 'failed' CHECK (status IN ('failed', 'requeued', 'resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
