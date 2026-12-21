# StockPilot

Full-stack **Inventory and Order Management** web application with Indian Rupee (`₹` / `en-IN`) formatting, a **30-Day Restock Advisor**, a server-side **AI Product Copy Generator**, and an interactive **Home & 5-Step Process Guide**.

---

## Overview

StockPilot helps online store teams manage multi-variant products, monitor real-time stock movements, fulfill customer orders safely, analyze sales trends, draft AI-assisted product descriptions, and plan restocking with transparent velocity math.

---

## Key Features

- **Home Page, Showcase & Smooth Navigation**:
  - Sunlit storefront hero banner with instant demo launch buttons.
  - Full-width, edge-to-edge responsive layout across desktop and mobile.
  - Featured SKU horizontal carousel with animated left/right scroll buttons.
  - Interactive **5-Step Process Guide** walking through every workflow and edge-case check.
  - Animated scroll progress bar, right-edge section jump dots, bouncing hero explore button, and a floating scroll-to-top button with a live SVG progress ring.
- **Role-Based Authentication & Security**:
  - Salted `scrypt` password hashing with timing-safe verification (`crypto.timingSafeEqual`).
  - HMAC-SHA256 signed session tokens (`Authorization: Bearer` and `HttpOnly` / `SameSite` / `Secure` cookies).
  - Server-side `requireAuth` and `requireAdmin` middleware enforcing RBAC on every API route.
  - `helmet` security headers, explicit CORS origin checks, CSRF same-origin verification, and sliding-window rate limiting on login and AI endpoints.
  - Persistent `audit_logs` for staff and catalog changes.
- **Dashboard & Analytics**:
  - 6 live KPI cards: Total Products, Total Stock Units, Today's Sales (`₹`), Total Orders, Pending Orders, and Low Stock Products.
  - Daily (14d), Weekly (4w), and Monthly (6m) sales charts, Category Inventory Overview, Top-Selling Products, Low-Stock Alerts, Recent Orders, and Recent Stock Movements.
- **Product Catalog & Variants**:
  - Search, category/stock-level/price-range filters, sorting, and pagination.
  - Multi-variant inventory (SKU, label, price in `₹`, stock, low-stock threshold) with up to 5 MB image uploads verified by magic bytes.
  - Safe archival (`archived`) when a product has past orders.
- **Server-Side AI Copy Generator & Restock Insights**:
  - Generates structured JSON (`title`, `shortDescription`, `detailedDescription`, `tags`, `seoKeywords`) via `@google/genai` on the backend only.
  - Editable review before saving, with full manual editing fallback if AI is unavailable or slow.
- **Orders & Atomic Stock Integrity**:
  - `BEGIN IMMEDIATE` SQLite transactions prevent negative stock during concurrent orders for the last unit (`409 Conflict`).
  - Order lifecycle timeline: `placed → packed → shipped → delivered` / `cancelled`.
  - Double-cancellation and post-shipment cancellation guards (`400 Bad Request`).
- **30-Day Restock Advisor & CSV Exports**:
  - Computes `avgDailySales = sold30d / 30`, `daysLeft = currentStock / avgDailySales`, and `recommendedReorderQty = max(0, ceil(avgDailySales * coverageDays) - currentStock)` (toggleable `15` / `30` days), displaying `"Not enough sales data"` for 0-sale SKUs.
  - One-click CSV exports for Orders, Full Stock Inventory, and Low-Stock Watchlist (INR formatted).
- **Staff Management (Admin Only)**:
  - Search staff, create new admin/staff accounts, edit details/roles, reset passwords, and activate/deactivate users.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Backend**: Node.js, Express 4, Helmet, `@google/genai` (server-side only)
- **Database**: SQLite via `better-sqlite3` (WAL mode + atomic transactions)

---

## Folder Structure

```text
├── server/
│   ├── ai.ts           # Server-side Gemini API integration & JSON validation
│   ├── auth.ts         # Signed token & cookie sessions + RBAC middleware
│   ├── db.ts           # SQLite schema, scrypt hashing, audit logs
│   ├── rateLimit.ts    # Rate limiting for login & AI routes
│   ├── routes.ts       # REST API endpoints (auth, products, orders, stock, AI, CSV)
│   └── seed.ts         # Idempotent seed data (3 users, 32 products, 58 orders)
├── server.ts           # Express server + Vite dev / dist prod static serving
├── src/
│   ├── assets/images/  # Product & storefront imagery
│   ├── components/     # AppShell, ScrollMotion, SectionBanner, PaginationBar,
│   │                   # ProductThumb, StateViews, StockAdjustModal
│   ├── pages/          # HomePage, LoginPage, DashboardPage, ProductsPage,
│   │                   # ProductFormPage, OrdersPage, CreateOrderPage, OrderDetailPage,
│   │                   # StockHistoryPage, RestockAdvisorPage, StaffManagementPage
│   ├── api.ts          # Typed API client & en-IN INR formatters
│   ├── types.ts        # Shared TypeScript types
│   ├── index.css       # Tailwind v4 theme, edge-to-edge layout & animations
│   └── App.tsx         # Client routing & role guards
├── vercel.json         # Vercel SPA build & rewrite configuration
├── .env.example        # Environment variable template (no real secrets)
└── README.md
```

---

## Seeded Demo Logins

On first boot, StockPilot seeds 32 products, 58 historical orders over the last 30 days, stock movements, and these accounts:

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@stockpilot.demo` | `AdminPass123!` |
| **Staff** | `staff@stockpilot.demo` | `StaffPass123!` |
| **Staff 2** | `maya@stockpilot.demo` | `StaffPass123!` |

> **Security Tip:** Before going live publicly, override default passwords via `DEMO_ADMIN_PASSWORD` / `DEMO_STAFF_PASSWORD`, set a strong 32+ character `SESSION_SECRET`, and remove the one-click demo buttons on `LoginPage` and `HomePage`.

---

## Local Setup Steps

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your keys:
   ```bash
   cp .env.example .env
   ```
3. Start the development server (Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```
4. Build and run for production:
   ```bash
   npm run build
   npm start
   ```

---

## Environment Variables

| Variable | Description | Required |
| --- | --- | --- |
| `GEMINI_API_KEY` | Backend-only Gemini API key for AI copy & restock insights | For AI features |
| `SESSION_SECRET` | Strong random secret (32+ chars) for signing session tokens | Recommended in prod |
| `PORT` | Server port (defaults to `3000`) | Optional |
| `APP_URL` | Hosted application URL | Optional |
| `FRONTEND_URL` | Explicit allowed CORS origin for separate frontend hosts | Optional |
| `DATABASE_PATH` | SQLite file path (defaults to `./data/stockpilot.db`) | Optional |

---

## Push to GitHub

### Option A: From AI Studio (Fastest)
Use the **GitHub** button in the chat/toolbar to connect your repository and push all project files directly.

### Option B: Using Git CLI (Local)
```bash
git init
git add .
git commit -m "Initial commit: StockPilot full-stack inventory app"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo-name>.git
git push -u origin main
```

> Make sure `.env` and `data/` remain in `.gitignore` so secrets and local database files are never committed.

---

## Deploy to Vercel

Because **StockPilot** is a full-stack app using **Express + persistent SQLite (`better-sqlite3`)**, deploy the frontend and backend like this:

1. **Deploy the Backend (Express + SQLite)** to a persistent Node.js host such as **Render**, **Railway**, or **Fly.io** (serverless functions cannot persist a local writable SQLite file across requests):
   - Start command: `npm start`
   - Build command: `npm run build`
   - Add env vars: `GEMINI_API_KEY`, `SESSION_SECRET`, `FRONTEND_URL=https://<your-app>.vercel.app`, and `DATABASE_PATH=/data/stockpilot.db` (attach a persistent disk/volume if available).
2. **Deploy the Frontend to Vercel**:
   - Push this repository to GitHub.
   - Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
   - Vercel automatically uses `vercel.json` (`npm run build` → `dist/`).
   - To route `/api/*` requests from your Vercel domain to your deployed backend with zero CORS issues, add a rewrite at the top of `vercel.json` before deploying:
     ```json
     {
       "source": "/api/:path*",
       "destination": "https://<your-backend-url>/api/:path*"
     }
     ```
   - Click **Deploy**.

> **Alternative (Single Service):** You can also run the entire app (both frontend `dist/` and Express API) as one service directly on Render/Railway/Fly.io using `npm run build` and `npm start`.

---

## API Overview

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/dashboard/summary`
- `GET /api/products`, `GET /api/products/:id`, `POST /api/products`, `PUT /api/products/:id`, `PATCH /api/products/:id/archive`, `DELETE /api/products/:id`
- `POST /api/upload` (image upload up to 5 MB with magic-byte validation)
- `POST /api/inventory/stock-in`, `POST /api/inventory/adjust`, `GET /api/inventory/history`, `GET /api/inventory/restock-advisor`
- `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders`, `PATCH /api/orders/:id/status`, `POST /api/orders/:id/cancel`
- `GET /api/staff`, `POST /api/staff`, `PUT /api/staff/:id`, `PATCH /api/staff/:id/status` (Admin only)
- `POST /api/ai/generate-description`, `POST /api/ai/restock-insights`
- `GET /api/reports/orders/export`, `GET /api/reports/stock/export`, `GET /api/reports/low-stock/export`

---

## Verification

```bash
npm run lint
npm run build
```

Manually verify: Admin vs Staff access (`403` for Staff on `/api/staff`), over-stock order lock (`409`), double-cancel & shipped-cancel guards (`400`), product archive-on-delete, Restock Advisor (`coverageDays=15` and `30`), and INR CSV exports.
