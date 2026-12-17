# StockFlow — Inventory & Order Management System

A production-style full-stack application for small retailers and warehouses to manage products, suppliers, stock, and sales/purchase orders — with role-based access, a KPI dashboard, low-stock alerts, and a full audit trail of every stock movement.

**Tech stack:** React + TypeScript + Tailwind (frontend) · Node.js + Express + TypeScript (backend) · PostgreSQL + Prisma (database) · JWT authentication with role-based authorization.

> Built as a real, defensible portfolio project — every feature is implemented, not mocked.

---

## Windows quick start
See [`SETUP_FOR_WINDOWS.md`](SETUP_FOR_WINDOWS.md) for exact PowerShell commands, local Docker/PostgreSQL setup, demo login and the concurrency smoke test. No paid cloud services are required.

## Table of contents
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Database setup](#database-setup)
- [API documentation](#api-documentation)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Future improvements](#future-improvements)

## Features
- **Authentication & authorization** — register/login, bcrypt password hashing, JWT access tokens + rotating refresh tokens (httpOnly cookie), three roles (Admin / Manager / Staff) with role-guarded routes.
- **Product management** — full CRUD with SKU uniqueness, categories, suppliers, search, filtering, sorting, and pagination.
- **Order management** — create SALE and PURCHASE orders inside database transactions; sales use conditional atomic stock decrements so concurrent requests cannot oversell; insufficient stock is rejected with `409`.
- **Retry-safe order creation** — optional `Idempotency-Key` header returns the original order on safe retries and rejects reuse of the same key with a different payload.
- **Collision-safe order IDs** — UUID-backed order numbers avoid the `COUNT(*) + 1` race when orders are created concurrently.
- **Status workflow** — orders move through `PENDING → CONFIRMED → FULFILLED / CANCELLED` with validated transitions; cancelling restores sale stock or reverses purchased stock when the received units are still available.
- **Order detail view** — inspect order items, quantities, unit prices, totals, supplier/customer and creator from the Orders screen. Admins and Managers can cancel eligible orders from the detail view after confirmation.
- **Inventory intelligence** — low-stock detection, automatic low-stock notifications, and an append-only stock-movement ledger for a complete audit trail.
- **Dashboard** — KPIs (stock value, low-stock count, sales revenue) and top-products, computed with raw SQL aggregates.
- **Production concerns** — centralized error handling, request validation, structured logging, rate limiting, secure headers, and CORS.

## Tech stack
| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Axios |
| Backend | Node.js, Express, TypeScript, Zod (validation), Pino (logging) |
| Database | PostgreSQL, Prisma ORM (+ raw SQL for reporting) |
| Auth | JWT (access + refresh), bcryptjs |
| Testing | Vitest, Supertest |
| Tooling | Docker Compose (local Postgres), ESLint-ready config |

## Architecture
```
React (TS) ──HTTPS/REST + JWT──▶ Express API ──Prisma──▶ PostgreSQL
  pages/components/hooks           routes→middleware→controllers
  AuthContext + ProtectedRoute       →services→data layer
```
Requests flow **route → middleware (auth, RBAC, validation) → controller → service (business logic + transactions) → Prisma → PostgreSQL**. Controllers never touch the database; services never touch `req`/`res`. See the design decisions in code comments.

## Project structure
```
stockflow/
├── docker-compose.yml         # local PostgreSQL
├── server/                    # Express + TypeScript API
│   ├── prisma/                # schema.prisma, migrations, seed
│   └── src/
│       ├── config/  middleware/  utils/
│       └── modules/           # auth, products, orders, dashboard, ...
└── client/                    # React + TypeScript + Tailwind
    └── src/                   # api, auth, components, features, pages
```

## Getting started

**Prerequisites:** Node.js 20+ for the full build/test toolchain, and either Docker (for local Postgres) or PostgreSQL.

```bash
# 1. Start PostgreSQL (Docker)
docker compose up -d

# 2. Backend
cd server
cp .env.example .env            # then edit secrets
npm install
npm run prisma:migrate          # creates tables
npm run seed                    # demo users + products
npm run dev                     # → http://localhost:4000

# 3. Frontend (new terminal)
cd client
cp .env.example .env
npm install
npm run dev                     # → http://localhost:5173
```

**Local demo logins** (from the development-only seed): `admin@stockflow.dev`, `manager@stockflow.dev`, `staff@stockflow.dev` — all with password `Password123!`. The seed command refuses to run when `NODE_ENV=production`.

For a non-demo deployment, apply committed migrations with `npm run prisma:deploy`, then create an initial administrator interactively with `npm run bootstrap:admin`. Public registration only creates Staff accounts; it never grants administrator privileges. Do not use the demo seed in a public or production environment.

## Environment variables
**server/.env**
| Key | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Token signing secrets (use `openssl rand -hex 32`) |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_TTL_DAYS` | Token lifetimes |
| `CLIENT_ORIGIN` | Allowed CORS origin(s) |
| `PORT` | API port (default 4000) |

**client/.env**: `VITE_API_URL` — base URL of the API (e.g. `http://localhost:4000/api/v1`).

## Database setup
Prisma manages the schema and the committed history in `server/prisma/migrations/`. On a fresh local database, run `npm run prisma:migrate`; to apply committed migrations in a deployment, run `npm run prisma:deploy`. The refresh-session migration is additive and must be applied before deploying the backend version that uses it. Existing stateless refresh cookies cannot be migrated into server-side sessions, so users will need to sign in again after deployment. For a throwaway local database only, `npx prisma db push` can sync the schema without creating migration history. Do not use `db push` as a production migration strategy.
Key design choices: money stored as `DECIMAL` (not float); migration-managed `CHECK` constraints enforce nonnegative stock/prices/totals, positive order-item quantities, consistent line totals, and valid stock-movement directions; `stock_movements` is an append-only ledger so stock history is auditable; indexes on `products(category_id)`, `products(quantity_in_stock)`, `orders(status)`, and `order_items(order_id)`.

## API documentation
Base URL: `/api/v1`. Protected routes require `Authorization: Bearer <accessToken>`.

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | Register a Staff account |
| POST | `/auth/login` | Public | Login → access token + refresh cookie |
| POST | `/auth/refresh` | Cookie | Rotate access token |
| POST | `/auth/logout` | — | Clear refresh cookie |
| GET | `/auth/me` | Auth | Current user |
| GET/POST/PATCH/DELETE | `/products` | Auth / MANAGER+ | Product CRUD |
| GET | `/products?search=&categoryId=&stockStatus=&sort=&order=&page=&limit=` | Auth | Search/filter/sort/paginate (`stockStatus=LOW_STOCK` or `IN_STOCK`) |
| GET | `/products/low-stock` | Auth | Items at/below reorder level |
| POST | `/orders` | Auth | Create order (atomic stock change; optional `Idempotency-Key` header) |
| GET | `/orders` | Auth | List with filters + pagination |
| GET | `/orders/:id` | Auth | Order detail + items |
| PATCH | `/orders/:id/status` | MANAGER+ | Advance/cancel (validated) |
| GET | `/dashboard/summary` | Auth | KPIs (raw SQL) |
| GET/POST | `/categories`, `/suppliers` | Auth / MANAGER+ | Reference data |
| GET/PATCH | `/users` | ADMIN | User & role management |
| GET | `/notifications` | Auth | Low-stock & system notifications |

**Example — create a sale**
```http
POST /api/v1/orders
Authorization: Bearer <token>
{ "type": "SALE", "customerName": "Acme", "items": [{ "productId": 1, "quantity": 3 }] }

201 → { "data": { "orderNumber": "SO-<uuid>", "status": "CONFIRMED", "totalAmount": "2397.00", ... } }
409 → { "error": "INSUFFICIENT_STOCK", "message": "Not enough stock for \"...\"", "details": { "available": 1, "requested": 3 } }
```

## Security
- **Passwords** hashed with bcrypt (cost 12) — never stored or logged in plaintext.
- **JWT** short-lived access token (15m) + rotating refresh token in an **httpOnly, Secure, SameSite cookie** so JavaScript can't read it (mitigates XSS token theft).
- **RBAC middleware** enforces Admin/Manager/Staff permissions per route.
- **Refresh sessions** are stored server-side and rotated once; logout and user role/status changes revoke active sessions. Access-token authorization uses the current database role and active status.
- **Input validation** with Zod on every request body/query.
- **SQL injection** prevented by Prisma parameterization (raw SQL uses tagged templates).
- **Helmet** for secure headers, **CORS** allow-list, and rate limits on authentication and API routes. The default limiter store is in-memory and applies per process; multi-instance deployments need shared Redis-compatible storage to coordinate limits.
- **Secrets** only via environment variables — none hardcoded; config fails fast if missing.
- **Generic auth errors** ("Invalid email or password") to avoid user enumeration.

## Testing
```bash
cd server && npm test
```
Vitest + Supertest cover the HTTP layer (routing, validation, auth guards) and the Zod schemas without needing a database. The optional inventory concurrency tests require a **disposable local PostgreSQL database** whose database name contains `test`; apply committed migrations to that database first, then set `RUN_DB_INTEGRATION_TESTS=1` and run `npm test` from `server`. The test guard rejects non-loopback hosts and database names without `test`. It exercises concurrent sales and adjustments, concurrent cancellation, purchase overflow, and cancellation rollback on overflow, and cleans up only rows created by the tests. These integration tests are skipped by the default test run.

The additive `20261217133000_inventory_integrity_checks` migration adds constraints as `NOT VALID` first, checks existing rows, then validates them; this rejects invalid new writes during the audit and aborts without changing business data if legacy quantities, monetary values, or stock-movement directions violate the rules. API validation also caps quantities at the PostgreSQL `INTEGER` maximum and rejects product prices with more than two decimal places. PostgreSQL numeric columns enforce storage precision; order totals are calculated with exact decimal arithmetic and rejected if they exceed `DECIMAL(14,2)`.

**Concurrency smoke test:** with the API running, set `API_URL`, `ACCESS_TOKEN`, `PRODUCT_ID` and optionally `REQUESTS` in your shell, then run `node scripts/concurrency-smoke.mjs` from `server/`. Use a disposable database/product: the script places concurrent one-unit sales and verifies that final stock never goes below zero.

**Idempotency:** send the same `Idempotency-Key` (8–128 characters) when retrying the same `POST /orders` payload. The server returns the existing order. Reusing that key with a different user or payload returns `409 IDEMPOTENCY_KEY_REUSED`.

## Deployment
### Vercel frontend

Set the Vercel project root directory to `client`. The checked-in `client/vercel.json` configures `npm ci --include=dev`, `npm run build`, and `dist` as the output directory. Its [SPA rewrite](https://vercel.com/docs/project-configuration/vercel-json#rewrites) serves `index.html` for client-side routes but excludes `/api` and `/api/*`; this frontend uses the absolute `VITE_API_URL` value for backend requests.

Set `VITE_API_URL` in Vercel's production environment to the HTTPS API base URL ending in `/api/v1`. Production builds fail when this value is missing, points to localhost, is not HTTPS, or has the wrong path. This `VITE_` variable is embedded in public frontend assets and must contain only the API URL, never credentials or secrets.

### Render backend

Create a Node web service with `server` as its root directory:

- Build command: `npm ci --include=dev && npx prisma generate && npm run build`
- Start command: `npm start`
- Health check path: `/health`
- Set `NODE_ENV` to `production` and configure `CLIENT_ORIGIN` to the exact HTTPS Vercel origin. `PORT` is supplied by Render.
- Configure the required database and JWT secrets in Render's environment settings. Do not put database migrations in the build command.

In production, startup rejects a missing/local/non-HTTPS `CLIENT_ORIGIN`, JWT signing secrets shorter than 32 bytes, or identical access and refresh secrets. Keep the two secret values separate and store them only in Render's secret environment settings.

If the Render plan supports a pre-deploy command, set it to `npm run prisma:deploy` with the service root directory set to `server`. Otherwise run that exact command from a controlled deployment runner with the production `DATABASE_URL` provided through the secure environment. Render describes pre-deploy commands in its [build pipeline documentation](https://render.com/docs/build-pipeline). Do not paste the connection string into a command, commit it, or run it from this checkout.

The API health check runs `SELECT 1`; a healthy response therefore verifies database connectivity as well as process startup. Authentication uses an `HttpOnly`, `Secure`, `SameSite=None` refresh cookie in production because the Vercel frontend and API are separate origins. Browser requests include credentials, so CORS must allow the exact Vercel origin and credentials; do not use `*`. CORS controls which browser origins may read responses, but is not by itself CSRF protection. Refresh and logout also require an exact `Origin` in the configured `CLIENT_ORIGIN` allow-list; requests with missing or untrusted origins are rejected. This protects cookie-authenticated POSTs from cross-site forms/fetches while allowing the configured frontend. Access tokens are bound to an active server-side refresh session, so rotation, logout, expiry, or revocation also invalidates the associated access token. The current rate limiter is in-memory and per-process, so multi-instance services do not share counters.

### Prisma migrations, backup, and rollback

The committed migrations are `20261215161556_init`, `20261217100000_refresh_sessions`, and `20261217133000_inventory_integrity_checks`. The refresh-session migration adds a table, index, and foreign key. The inventory-integrity migration adds constraints as `NOT VALID`, preflights existing data, and validates the constraints; it does not rewrite or delete rows, and aborts if existing data violates the new rules. Whether any migration is pending on a particular database cannot be known without querying that database.

Before a production migration:

1. Create a Neon restore branch from the latest production point-in-time and confirm it is available, following [Neon's backup and restore guidance](https://neon.com/docs/guides/backup-restore). If policy requires a logical backup as well, run `pg_dump --format=custom --file=stockflow-before-migration.dump "$DATABASE_URL"` from a secured deployment runner where `DATABASE_URL` is injected, not echoed or placed in shell history.
2. Review migration SQL and run `npx prisma migrate status` from `server` against the intended database using the secure deployment environment.
3. Apply only committed migrations with `npm run prisma:deploy` from `server`. This is the deployment command; do not use `prisma migrate dev`, `db push`, or `migrate reset` in production. See Prisma's [production migration guidance](https://www.prisma.io/docs/orm/prisma-client/deployment/deploy-database-changes-with-prisma-migrate).
4. Verify `/health`, authentication, and business workflows before routing production traffic to the new release.

There are no down migrations. For an application-only failure, roll the Render service back to the prior release and leave the additive table in place. For a database-level failure, restore the pre-migration Neon point-in-time to a separate branch, validate it, and then deliberately repoint the service; do not drop tables or restore over production without a reviewed recovery decision. Users may need to sign in again after deployment because stateless refresh cookies cannot be converted into persisted sessions.

### Production verification checklist

- [ ] Login with valid credentials; invalid credentials show a generic failure.
- [ ] Logout and verify the refresh session is revoked; reload a protected route while signed out.
- [ ] Dashboard loads and reports values from the API.
- [ ] Create, view, edit, search, filter, and paginate products; verify duplicate SKU rejection.
- [ ] Create and select a supplier in a purchase order; validate supplier input errors.
- [ ] Create a purchase order and verify stock increases once.
- [ ] Create a sale, verify stock decreases, and verify insufficient stock is rejected.
- [ ] Retry an order with the same idempotency key and payload; confirm it is not duplicated.
- [ ] Cancel an eligible order and verify the permitted role, status transition, and stock reversal.
- [ ] Verify refresh-token rotation and replay rejection over HTTPS.
- [ ] Verify unauthorized and insufficient-role API requests are rejected.
- [ ] Check the dashboard after product and order changes.
- [ ] Check desktop, tablet, and mobile layouts, including the mobile navigation.
- [ ] Open `/login`, `/products`, `/suppliers`, `/orders`, and an unknown frontend URL directly and after refresh; verify the routes render the SPA and unknown paths show the not-found page.

## Next engineering milestones (not implemented in this version)
- Multi-warehouse stock balances, transfers and warehouse-aware fulfilment.
- Time-limited stock reservations with automatic expiry/release.
- Redis + BullMQ for asynchronous notification and cleanup jobs.
- GitHub Actions CI with an ephemeral PostgreSQL service and repeatable integration tests.
- k6 load-test reports, database query profiling and performance baselines.
- CSV import/export, barcode intake and real-time notifications.

---

*Original upstream project credit: Vishali A. This working copy contains additional concurrency-safety and idempotency changes. It is a modified derivative, not a project authored from scratch; review the upstream repository license before redistribution and clearly describe your own contributions.*
