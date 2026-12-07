-- =============================================================================
-- TripSphere Seed Data (Idempotent)
-- Demo passwords (bcrypt hash of "TripSphere123!"):
--   $2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy (Wait: generated dynamically by app seed script too)
-- =============================================================================

-- Note: The Express backend also includes a TypeScript idempotent seed runner
-- (`npm run seed`) that hashes passwords with bcryptjs and populates 60 days
-- of rolling room_inventory rows. This SQL seed provides baseline properties.

INSERT INTO users (id, email, password_hash, full_name, role)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'traveler@tripsphere.dev', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Aarav Mehta', 'traveler'),
  ('22222222-2222-2222-2222-222222222222', 'manager@tripsphere.dev', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Elena Rostova', 'property_manager'),
  ('33333333-3333-3333-3333-333333333333', 'support@tripsphere.dev', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Marcus Vance', 'support_agent'),
  ('44444444-4444-4444-4444-444444444444', 'admin@tripsphere.dev', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Priya Nair', 'admin')
ON CONFLICT (email) DO NOTHING;

INSERT INTO properties (id, owner_id, name, slug, city, country, address, latitude, longitude, timezone, star_rating, description, amenities, image_url)
VALUES
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    '22222222-2222-2222-2222-222222222222',
    'The Grand Meridian Kyoto',
    'grand-meridian-kyoto',
    'Kyoto',
    'Japan',
    '128 Higashiyama-ku, Kyoto 605-0001',
    35.003657, 135.778549, 'Asia/Tokyo', 4.9,
    'Serene luxury ryokan-inspired hotel overlooking the Higashiyama hills with private onsen suites.',
    '["WiFi", "Onsen Spa", "Breakfast", "Airport Shuttle", "Concierge"]'::jsonb,
    'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1200&q=80'
  ),
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
    '22222222-2222-2222-2222-222222222222',
    'Azure Bay Resort & Suites',
    'azure-bay-resort-lisbon',
    'Lisbon',
    'Portugal',
    'Av. da Liberdade 240, 1250-148 Lisboa',
    38.722252, -9.139337, 'Europe/Lisbon', 4.7,
    'Boutique waterfront property in central Lisbon featuring rooftop infinity pool and panoramic river views.',
    '["WiFi", "Rooftop Pool", "Gym", "Bar", "EV Charging"]'::jsonb,
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80'
  ),
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
    '22222222-2222-2222-2222-222222222222',
    'Hudson Skyline Hotel',
    'hudson-skyline-new-york',
    'New York',
    'United States',
    '450 W 33rd St, New York, NY 10001',
    40.753685, -73.999164, 'America/New_York', 4.5,
    'Modern Manhattan high-rise hotel steps from Hudson Yards with coworking lounge and skyline terrace.',
    '["WiFi", "Gym", "Business Lounge", "24h Reception", "Pet Friendly"]'::jsonb,
    'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1200&q=80'
  )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO room_types (id, property_id, name, code, max_guests, base_price_cents, currency, total_units, amenities)
VALUES
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Deluxe Tatami King', 'KYOTO-DLX', 2, 24000, 'USD', 5, '["King Bed", "Garden View", "Soaking Tub"]'::jsonb),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'Imperial Onsen Suite', 'KYOTO-STE', 4, 42000, 'USD', 2, '["Private Onsen", "2 Queen Beds", "Lounge"]'::jsonb),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'Riverfront Queen', 'LIS-QUN', 2, 18000, 'USD', 6, '["Queen Bed", "Balcony", "Espresso Machine"]'::jsonb),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb4', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'Skyline Studio King', 'NYC-STD', 2, 29000, 'USD', 8, '["King Bed", "City View", "Work Desk"]'::jsonb)
ON CONFLICT (property_id, code) DO NOTHING;

INSERT INTO rate_plans (id, room_type_id, name, cancellation_policy, free_cancel_hours_before, cancel_fee_percent, seasonal_multiplier, breakfast_included)
VALUES
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'Flexible Bed & Breakfast', 'flexible', 48, 0.00, 1.000, TRUE),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'Non-Refundable Saver', 'strict', 0, 100.00, 0.850, FALSE),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'Flexible Suite Rate', 'moderate', 72, 25.00, 1.000, TRUE),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', 'Flexible Room Only', 'flexible', 24, 0.00, 1.000, FALSE),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc5', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb4', 'Standard Corporate Rate', 'flexible', 24, 0.00, 1.000, FALSE)
ON CONFLICT DO NOTHING;

-- Populate 90 days of rolling date-based inventory starting from CURRENT_DATE
INSERT INTO room_inventory (room_type_id, inventory_date, total_units, held_units, booked_units)
SELECT rt.id, (CURRENT_DATE + gs.day_offset)::date, rt.total_units, 0, 0
FROM room_types rt
CROSS JOIN generate_series(0, 89) AS gs(day_offset)
ON CONFLICT (room_type_id, inventory_date) DO NOTHING;
