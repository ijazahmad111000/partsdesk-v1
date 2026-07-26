# PartsDesk — Spare Parts POS + Credit/Loan Management System

A full-stack Point-of-Sale and credit/loan management system for a spare-parts
shop, covering the "Version 1" module set: POS, inventory (with stock
movement history), customers with credit accounts and ledgers, suppliers,
purchases, formal loans with installment schedules, expenses, and a
dashboard.

Stack: **React (Vite) + Tailwind** frontend, **Node.js / Express** backend,
**PostgreSQL** database.

## 1. Prerequisites

- Node.js 18+
- PostgreSQL 14+ (or use the included `docker-compose.yml`)

## 2. Start PostgreSQL

Option A — Docker:

```bash
docker compose up -d
```

Option B — use your own PostgreSQL instance; just update `DATABASE_URL` below.

## 3. Backend setup

```bash
cd backend
cp .env.example .env      # edit DATABASE_URL / JWT_SECRET as needed
npm install
npm run migrate           # creates all tables from schema.sql
node src/seed.js admin@shop.com yourpassword "Shop Admin"   # creates first admin user
npm run dev                # starts API on http://localhost:4000
```

## 4. Frontend setup

```bash
cd frontend
npm install
npm run dev                # starts on http://localhost:5173
```

The Vite dev server proxies `/api` requests to `http://localhost:4000`
(see `vite.config.js`), so no CORS setup is needed in development.

Open http://localhost:5173, log in with the admin account you seeded, and
you're in.

## 5. What's included (V1)

- **Auth** — JWT login, role-based (admin / manager / cashier / storekeeper)
- **POS** — part search, cart, cash / credit / partial payment, credit-limit
  enforcement, automatic stock deduction, invoice numbering
- **Inventory** — CRUD for parts, stock movement audit trail, low-stock
  detection, opening-stock handling
- **Customers** — profiles, vehicles, credit limits, full ledger (debit/credit
  running balance), payment recording that auto-applies to oldest invoices
  first (FIFO), aging report endpoint
- **Suppliers & Purchases** — receiving stock, supplier ledger, supplier
  payments applied FIFO to open purchase invoices
- **Formal Loans** — separate from ordinary credit sales: principal +
  interest, auto-generated installment schedule, per-installment payments,
  auto-closes when fully paid
- **Expenses** — categorized expense entries
- **Dashboard** — today's sales/profit, outstanding credit, low stock count,
  top-selling parts, sales trend

## 6. Project structure

```
backend/
  schema.sql              # full PostgreSQL schema
  src/
    db.js                 # pg pool + transaction helper
    migrate.js             # applies schema.sql
    seed.js                 # creates first admin user
    index.js                # express app entrypoint
    middleware/auth.js      # JWT auth + role guard
    routes/                 # auth, products, customers, sales, suppliers,
                             # purchases, expenses, loans, dashboard
frontend/
  src/
    api.js                 # axios client with auth interceptor
    App.jsx                # routes + auth guard
    components/Layout.jsx  # sidebar nav
    pages/                 # Login, Dashboard, POS, Products, Customers, Sales
```

## 7. Extending to V2

The schema already has the tables needed for most V2 features (barcode
field on `products`, `sales_returns`, multi-branch is not yet modeled).
Natural next additions:

- Barcode scanner input (the POS search box already accepts barcode text —
  just focus it and scan)
- Returns/exchanges UI (backend endpoint `POST /api/sales/:id/returns`
  already exists)
- Reports UI for the aging report (`GET /api/customers/reports/aging`)
  and stock valuation
- Cash register open/close UI (`cash_registers` / `cash_transactions`
  tables are in the schema; wire up matching routes)
- WhatsApp/SMS/email notifications for low stock and overdue accounts

## 8. Security notes before going to production

- Change `JWT_SECRET` to a long random value and keep it out of source control
- Put the API behind HTTPS
- Restrict `CORS_ORIGIN` to your real frontend domain
- Review role permissions in `middleware/auth.js` — routes currently only
  require *any* authenticated user; tighten with `authorize('admin', ...)`
  where needed (e.g. deleting products, changing prices)
- Add rate limiting on `/api/auth/login`

## 9. Deploying to production (Neon + Render + Vercel)

This repo is ready to deploy as: **Neon** (Postgres) + **Render** (backend
API) + **Vercel** (frontend). Total cost on free/starter tiers is $0 to
start.

### 9.1 Neon — database

1. Create a project at [neon.tech](https://neon.tech).
2. On the project dashboard, copy the **pooled connection string** (toggle
   "Pooled connection" — the host will contain `-pooler`). It looks like:
   ```
   postgresql://user:password@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require
   ```
3. You'll paste this into Render as `DATABASE_URL` in the next step. You
   don't need to run anything in Neon's SQL editor — the backend's migration
   script does that.

### 9.2 Render — backend API

1. Push this repo to GitHub/GitLab.
2. In Render: **New → Web Service**, point at the repo. If you commit
   `render.yaml`, Render will pick up the config automatically (Blueprint);
   otherwise set these manually:
   - **Root directory:** `backend`
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Health check path:** `/api/health`
3. Set environment variables (Render dashboard → Environment):
   | Key | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | the Neon pooled connection string from 9.1 |
   | `JWT_SECRET` | a long random string (Render can auto-generate this) |
   | `JWT_EXPIRES_IN` | `8h` |
   | `CORS_ORIGIN` | leave blank for now — you'll set this after step 9.3 |
4. Deploy. Once it's live, open a shell on the service (Render dashboard →
   Shell) and run once:
   ```bash
   npm run migrate
   node src/seed.js admin@yourshop.com yourpassword "Shop Admin"
   ```
5. Note your backend's public URL, e.g. `https://partsdesk-backend.onrender.com`.

   Render's free tier spins the service down after inactivity — the first
   request after idle can take 30–60s to wake it up (Neon's free tier does
   the same on the database side). Both auto-recover; the `db.js` connection
   timeout and pool error handling in this repo are already tuned for that.

### 9.3 Vercel — frontend

1. In Vercel: **Add New → Project**, import the same repo.
2. Set **Root Directory** to `frontend`. Vercel auto-detects the Vite
   framework preset (build command `vite build`, output `dist`).
3. Set environment variable:
   | Key | Value |
   |---|---|
   | `VITE_API_URL` | `https://partsdesk-backend.onrender.com/api` (your Render URL from 9.2, with `/api`) |
4. Deploy. `vercel.json` in this repo already rewrites all routes to
   `index.html`, so React Router's client-side routes (e.g. `/customers`)
   work on direct load/refresh, not just in-app navigation.
5. Note your frontend's URL, e.g. `https://myshop.vercel.app`.

### 9.4 Close the loop: CORS

Go back to Render → your backend service → Environment, and set:
```
CORS_ORIGIN=https://myshop.vercel.app
```
Use a comma-separated list if you also want to allow a preview deployment
URL, e.g. `https://myshop.vercel.app,https://myshop-git-main-you.vercel.app`.
Redeploy the backend (Render redeploys automatically on env var changes).

You're live. Log in at your Vercel URL with the admin account you seeded
in step 9.2.

### 9.5 What's already handled in the code for this

- `backend/src/db.js` auto-enables SSL for `neon.tech` (and other managed
  Postgres hosts), with a longer connection timeout and non-fatal pool-error
  handling to ride out Neon's autosuspend/cold-start behavior.
- `backend/src/index.js` reads `CORS_ORIGIN` as a comma-separated allowlist
  and sets `trust proxy` for Render's load balancer.
- `frontend/src/api.js` uses `VITE_API_URL` in production and falls back to
  Vite's `/api` dev proxy locally — no code change needed between environments.
- `frontend/vercel.json` handles SPA client-side routing.
- `render.yaml` is a ready-to-use Render Blueprint (backend service only —
  Neon is external, so the database block is intentionally omitted).



Beyond the V1 module set above, this build now covers the complete spec:

- **Cash Register** — open/close with expected-vs-actual cash reconciliation;
  cash sales, credit payments, expenses, supplier payments, and loan
  installments all auto-post to the open register.
- **Reports** — Sales (by period/customer/product/category/employee, cash vs
  credit), Inventory (valuation, low-stock, dead-stock, fast-moving, stock
  movement), Financial (revenue/COGS/gross & net profit, cash flow — admin/
  manager only), Credit (outstanding, aging buckets, overdue invoices, loan
  installments), Supplier (payables, purchases by supplier).
- **Notifications** — an in-app bell (polls every 60s) surfacing low stock,
  out-of-stock, overdue customers, overdue installments, and supplier dues.
  Wiring this to WhatsApp/SMS/email is a V2 item, per the original plan.
- **Vehicle compatibility** — Make → Model → Year → Part search and linking,
  managed from each part's detail drawer.
- **Staff & Roles** (admin only) — create/disable staff accounts, change
  roles. Role permissions: cashiers cannot change prices, delete products/
  sales, or view profit reports; storekeepers can adjust stock.
- **Audit Log** (admin/manager) — price changes, sale voids, settings and
  user changes are recorded with old/new values.
- **Settings** (admin only) — shop name/phone/address, currency, tax %,
  invoice prefix.
- **Barcode support** — the POS search box auto-adds an item on Enter when
  it's an exact barcode/SKU match, so a scanner "just works". Each product
  also has a printable barcode label.
- **Sale void** (admin/manager) — reverses stock and customer balance and is
  recorded in the audit log, alongside the existing partial returns flow.

Not implemented (flagged as V2 in the original plan, deliberately out of
scope for this build): WhatsApp/SMS/email delivery of notifications,
multi-branch/warehouse transfer, offline mobile app, and physical barcode
scanner hardware integration (any USB/Bluetooth scanner that types + Enter
already works with the POS search box above).
