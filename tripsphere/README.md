# TripSphere — Travel Search, Hotel Inventory & Reservation Platform

TripSphere is a full-stack, multi-service travel search, hotel inventory, and reservation platform built with **Next.js (App Router, TypeScript, Tailwind CSS, TanStack Query)**, **Node.js/Express.js**, **Python/FastAPI**, **PostgreSQL 16**, and **Redis + BullMQ**.

---

## Architecture & Service Boundaries

| Service | Path | Responsibility | Data Ownership |
| :--- | :--- | :--- | :--- |
| **Next.js Frontend** | `apps/web` | Destination search, property details, room/rate selection, hold checkout, traveler itinerary, property manager portal | UI state only (no business authority) |
| **Express Booking API** | `services/booking-api` | Auth/RBAC, search proxy, inventory holds, reservations, sandbox payments, webhooks, cancellations, refunds | System-of-record coordinator over PostgreSQL |
| **BullMQ Worker** | `services/booking-api/src/workers` | Periodic expired-hold sweep (`hold-expiry`), dead-letter `failed_jobs` persistence | Redis queues + `inventory_holds` expiry |
| **FastAPI Pricing & Search** | `services/pricing-search` | Deterministic `Decimal` pricing quotes, seasonal/weekend/occupancy rules, cancellation fees, search ranking & analytics | Stateless computation (no DB duplication) |
| **PostgreSQL 16** | `database/` | Authoritative system of record with `SELECT ... FOR UPDATE`, `CHECK (held_units + booked_units <= total_units)`, and `UNIQUE` idempotency keys | All persistent entities |

---

## How to Run the Project

### Option 1: Run Everything with Docker Compose (Recommended)

**Prerequisites:** Docker Desktop (or Docker Engine + Docker Compose v2).

1. **Copy the environment template** (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*

2. **Start the entire stack** (PostgreSQL + auto-migrations & seed data, Redis, FastAPI Pricing/Search, Express Booking API, BullMQ Hold-Expiry Worker, and Next.js Web UI):
   ```bash
   docker compose up --build
   ```

3. **Access the applications:**
   - **Web Frontend (Traveler & Manager UI):** http://localhost:3000
   - **Express Booking API:** http://localhost:4000/health (and `/ready`, `/metrics`)
   - **FastAPI Pricing & Search Swagger Docs:** http://localhost:8000/docs

4. **Demo Accounts (pre-seeded in PostgreSQL):**
   - **Traveler:** `traveler@tripsphere.dev` / password: `password`
   - **Property Manager:** `manager@tripsphere.dev` / password: `password`
   - **Support Agent:** `support@tripsphere.dev` / password: `password`
   - **Admin:** `admin@tripsphere.dev` / password: `password`

5. **Stop the stack:**
   ```bash
   docker compose down
   ```
   *(Use `docker compose down -v` to also reset database volumes.)*

---

### Option 2: Run Services Locally (Without Docker for App Processes)

**Prerequisites:** Node.js 20+, Python 3.10+, PostgreSQL 16, Redis 7.

1. **Start PostgreSQL & Redis** (via Docker or local install) and apply schema + seeds:
   ```bash
   psql "$DATABASE_URL" -f database/migrations/001_initial_schema.sql
   psql "$DATABASE_URL" -f database/seeds/001_seed_data.sql
   ```

2. **Start FastAPI Pricing & Search Service (Port 8000):**
   ```bash
   cd services/pricing-search
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```

3. **Start Express Booking API & Worker (Port 4000):**
   ```bash
   cd services/booking-api
   npm install
   npm run dev
   # In a separate terminal for the BullMQ worker:
   npm run build && npm run worker
   ```

4. **Start Next.js Frontend (Port 3000):**
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```

---

## How to Run Tests & Benchmarks

### 1. FastAPI Pricing & Search Tests (`pytest` + stdlib `unittest` + benchmark)
```bash
cd services/pricing-search
pytest -v
python -m unittest tests/test_pricing_stdlib.py -v
python benchmark.py
```

### 2. Express Booking API Security & Concurrency Tests (`vitest` + `supertest`)
```bash
cd services/booking-api
npm test
npm run lint
```

### 3. Next.js Frontend Unit & Playwright E2E Tests
```bash
cd apps/web
npm test
# With the stack running on localhost:3000:
npx playwright test
```

---

## Assessment Coverage Map (Assessments 01–15)

- **01 – Travel Frontend:** `apps/web/src/app/*` (search, property details, hold checkout, itinerary, manager portal)
- **02 – Booking Backend APIs:** `services/booking-api/src/routes/*`
- **03 – Reservation Database:** `database/migrations/001_initial_schema.sql`, `database/seeds/001_seed_data.sql`, `database/README.md`
- **04 – Booking Security:** `services/booking-api/src/middleware/auth.ts`, `tests/reservation.security.test.ts`
- **05 & 06 – Python Pricing & Search/Recommendation:** `services/pricing-search/app/*`, `benchmark.py`
- **07 – Reservation Consistency Engine:** `services/booking-api/src/services/reservationEngine.ts`, `src/workers/holdExpiryWorker.ts`
- **08 – Travel Integrations:** `services/booking-api/src/services/integrations.ts` (sandbox payment, HMAC webhooks, geocoding, email)
- **09 – Docker Travel Stack:** `docker-compose.yml` + per-service `Dockerfile`s
- **10 – Git Collaboration:** Semantic commit history & release tag `v1.0.0`
- **11 – Travel CI/CD:** `.github/workflows/ci-cd.yml`
- **12 – Reservation Testing:** `services/booking-api/tests/*`, `services/pricing-search/tests/*`, `apps/web/tests/*`
- **13 – API Documentation:** `docs/openapi.yaml`, `docs/postman_collection.json`
- **14 – Production Deployment:** `infra/nginx/tripsphere.conf`, `database/backup_restore.sh`
- **15 – Incident Simulation & RCA:** `docs/INCIDENT_RUNBOOK_AND_RCA.md`
