# TransitOps — Smart Transport Operations Platform

TransitOps is a full-stack MERN (MongoDB Atlas, Express.js, React.js, Node.js) fleet management and transport operations platform. It unifies vehicle registry management, driver licence compliance, OSRM-powered route planning, atomic trip dispatching, odometer synchronization, maintenance work orders, fuel & expense accounting, operational dashboards, financial ROI analytics, and CSV report exports behind centralized JWT + RBAC security.

---

## 1. Project Overview

Commercial fleet operators often manage vehicles, drivers, dispatches, maintenance logs, and fuel/expense ledgers in disconnected spreadsheets. TransitOps replaces fragmented workflows with a single transactional platform that enforces operational safety rules (e.g., preventing dispatch of vehicles `In Shop` or drivers with expired licences) and financial consistency rules (e.g., preventing double-counting of maintenance expenses) at the database and API layers.

## 2. Problem Statement

Manual fleet coordination leads to:

- Double-booking of vehicles or drivers across concurrent dispatches.
- Dispatching vehicles undergoing maintenance or drivers with expired licences.
- Inaccurate fuel efficiency and operating cost calculations caused by mixing purchased fuel with consumed fuel or duplicating maintenance expenses.
- Lack of real-time operational visibility into fleet utilization, alerts, and vehicle-level ROI.

## 3. Key Features

- **Authentication & Centralized RBAC:** JWT-based authentication (`bcryptjs` password hashing) with 4 standardized roles (`fleet_manager`, `dispatcher`, `safety_officer`, `financial_analyst`) and granular permission enforcement.
- **Vehicle Registry:** Full CRUD, search, filtering, sorting, pagination, payload capacity tracking, odometer tracking, and lifecycle states (`Available`, `On Trip`, `In Shop`, `Retired`).
- **Driver Management & Licence Compliance:** Driver onboarding, licence category tracking, automatic expiry status (`Valid`, `Expiring Soon`, `Expired`), safety scores, and dispatch eligibility checks.
- **Interactive Route Planning:** Geocoding via OpenStreetMap Nominatim and road distance/duration/geometry calculation via OSRM, rendered on interactive Leaflet maps.
- **Atomic Dispatch & Trip Lifecycle:** State-driven workflow (`Draft` → `Dispatched` → `Completed` / `Cancelled`) using MongoDB transactions to atomically lock/release vehicles and drivers and synchronize odometer readings.
- **Maintenance Management & Expense Sync:** Work order lifecycle (`Scheduled` → `In Progress` → `Completed` / `Cancelled`) that automatically syncs vehicle `In Shop` status and creates linked `Expense` records (`sourceType: 'Maintenance'`) without duplication.
- **Fuel & Operational Expense Tracking:** Independent `FuelLog` ledger (with `Idempotency-Key` support) and `Expense` ledger (`Toll`, `Insurance`, `Permit`, `Parking`, `Fine`, `Other`) with source ownership rules.
- **Live Operational Dashboard:** Real-time KPIs, fleet filters, custom SVG charts (Fleet Status, Utilization, Vehicle Types, Trip Activity), actionable alerts, and recent activity feed.
- **Financial Analytics & CSV Export:** Weighted fuel efficiency (`km/L`), operating cost breakdown, cost per kilometre, project-defined ROI, historical reconciliation checks, and formula-injection-safe UTF-8 CSV exports.

## 4. Technology Stack

| Layer                       | Technologies                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| **Frontend**          | React 18, Vite 6, React Router 7, Tailwind CSS 3, Axios, Lucide React, Leaflet & React-Leaflet |
| **Backend**           | Node.js, Express.js 4, Mongoose 8                                                              |
| **Database**          | MongoDB Atlas (with replica-set multi-document transactions)                                   |
| **Auth & Security**   | JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, centralized RBAC middleware                  |
| **External APIs**     | OpenStreetMap Nominatim (geocoding), OSRM (road routing)                                       |
| **Testing & Tooling** | Postman collections, ESLint, Git & GitHub                                                      |

## 5. User Roles and Permissions

| Role                        | Identifier            | Primary Scope                                                                                                         |
| --------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Fleet Manager**     | `fleet_manager`     | Full access across dashboard, vehicles, drivers, dispatches, maintenance, fuel, expenses, analytics, and CSV exports. |
| **Dispatcher**        | `dispatcher`        | Dashboard, read-only vehicles/drivers, and full trip planning, dispatch, completion, and cancellation.                |
| **Safety Officer**    | `safety_officer`    | Dashboard, read-only vehicles, and driver safety/licence compliance monitoring.                                       |
| **Financial Analyst** | `financial_analyst` | Dashboard, fuel/expense ledgers, read-only maintenance, financial analytics, ROI, and CSV exports.                    |

## 6. System Architecture

![TransitOps System Architecture](<docs/diagrams/01-system-architecture — TransitOps System Architecture.png>)

```text
[React + Vite SPA (Vercel)]
        │  HTTPS / Axios (Bearer JWT + Idempotency-Key)
        ▼
[Express.js REST API (Vercel Serverless / Node)]
  ├── Middleware: CORS -> requestContext -> requestLogger -> authenticateToken -> RBAC -> errorHandler
  ├── Controllers & Validators -> Services (Transactions & Aggregations)
  ├── External Services: Nominatim Geocoding & OSRM Routing
  └── Mongoose ODM ──► [MongoDB Atlas Cluster]
```

## 7. Project Folder Structure

```text
TransitOps/
├── backend/
│   ├── public/                     # Static health/landing assets
│   ├── src/
│   │   ├── config/                 # db.js (serverless-safe), roles.js
│   │   ├── controllers/            # auth, health, vehicle, driver, trip, routing, maintenance, fuel, expense, dashboard, report
│   │   ├── middleware/             # authMiddleware, rbacMiddleware, errorHandler, notFoundHandler, requestContext, requestLogger
│   │   ├── models/                 # User, Role, Vehicle, Driver, Trip, MaintenanceLog, FuelLog, Expense
│   │   ├── routes/                 # Modular Express routers + central index.js
│   │   ├── scripts/                # reconcileMaintenanceExpenses.js
│   │   ├── services/               # Business logic, MongoDB transactions & aggregations
│   │   ├── utils/                  # AppError, csvExport, driverCompliance, logger
│   │   ├── validators/             # Request payload & query validators
│   │   ├── app.js                  # Express app, CORS & middleware pipeline
│   │   └── server.js               # HTTP server entry point
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/             # Reusable UI, charts, forms, guards, Navbar
│   │   ├── config/                 # navigation.js
│   │   ├── context/                # AuthContext.jsx, HealthContext.jsx
│   │   ├── hooks/                  # useAuth, useHealth, useDashboard, useAnalytics
│   │   ├── layouts/                # MainLayout.jsx
│   │   ├── pages/                  # HomePage, VehiclesPage, DriversPage, DispatchesPage, MaintenancePage, FuelPage, ExpensesPage, AnalyticsPage, LoginPage, RegisterPage
│   │   ├── services/               # Axios api.js + module API clients
│   │   ├── utils/                  # permissions.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── vercel.json                 # SPA fallback rewrite
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── diagrams/                   # Editable Mermaid UML sources
│   ├── testing/                    # Module verification reports
│   └── submission/                 # Academic report, compliance & deployment docs
├── postman/                        # Postman collections per module
├── package.json                    # Root concurrently scripts
└── README.md
```

## 8. Prerequisites

- **Node.js** v18+ (tested on Node v24) and **npm**
- **MongoDB Atlas** cluster (replica set required for multi-document transactions)
- **Git**

## 9. Installation

```bash
git clone https://github.com/yashsai786/TransitOps.git
cd TransitOps
npm run install:all
```

## 10. Environment-Variable Configuration

### Backend (`backend/.env` from `backend/.env.example`)

| Variable                        | Required | Description                                         |
| ------------------------------- | -------- | --------------------------------------------------- |
| `PORT`                        | No       | Server port (default `5000`)                      |
| `NODE_ENV`                    | Yes      | `development` or `production`                   |
| `MONGO_URI`                   | Yes      | MongoDB Atlas connection string                     |
| `JWT_SECRET`                  | Yes      | 32+ character signing secret                        |
| `JWT_EXPIRES_IN`              | No       | Token lifetime (default `7d`)                     |
| `ADMIN_PROVISION_SECRET`      | Optional | Secret for `POST /api/auth/provision-admin`       |
| `CORS_ORIGIN`                 | Yes      | Comma-separated allowed frontend origins            |
| `APP_TIMEZONE`                | No       | Timezone for compliance & reports (default `UTC`) |
| `LICENSE_EXPIRY_WARNING_DAYS` | No       | Licence warning window in days (default `30`)     |

### Frontend (`frontend/.env` from `frontend/.env.example`)

| Variable              | Required   | Description                                                                 |
| --------------------- | ---------- | --------------------------------------------------------------------------- |
| `VITE_API_BASE_URL` | Production | Backend API base URL ending in `/api` (optional in dev due to Vite proxy) |

## 11. Local Execution & Production Build

- **Run Backend + Frontend together:**
  ```bash
  npm run dev
  ```

  - Frontend: `http://localhost:5173`
  - Backend: `http://localhost:5000`
- **Run separately:**
  - `npm run dev:backend` / `npm run start:backend`
  - `npm run dev:frontend`
- **Lint & Production Build:**
  ```bash
  npm run lint:frontend
  npm run build:frontend
  ```

## 12. REST API Endpoints

All protected endpoints require `Authorization: Bearer <token>`.

### Health & Auth

| Method   | Endpoint                      | Description                        | Auth / Permission |
| -------- | ----------------------------- | ---------------------------------- | ----------------- |
| `GET`  | `/api/health`               | Service and MongoDB status         | Public            |
| `POST` | `/api/auth/register`        | Register dispatcher account        | Public            |
| `POST` | `/api/auth/login`           | Authenticate and issue JWT         | Public            |
| `GET`  | `/api/auth/me`              | Current user profile & permissions | JWT               |
| `GET`  | `/api/auth/permissions`     | Caller permissions list            | JWT               |
| `GET`  | `/api/auth/roles`           | Role definitions                   | JWT               |
| `POST` | `/api/auth/provision-admin` | Bootstrap Fleet Manager            | Provision Secret  |

### Vehicles, Drivers & Routing

| Method             | Endpoint                     | Description                   | Permission                                           |
| ------------------ | ---------------------------- | ----------------------------- | ---------------------------------------------------- |
| `GET/POST`       | `/api/vehicles`            | List / register vehicles      | `vehicles:read` / `vehicles:manage`              |
| `GET/PUT/DELETE` | `/api/vehicles/:id`        | Get / update / delete vehicle | `vehicles:read` / `vehicles:manage`              |
| `PATCH`          | `/api/vehicles/:id/retire` | Retire vehicle                | `vehicles:manage`                                  |
| `GET/POST`       | `/api/drivers`             | List / onboard drivers        | `drivers:read` / `drivers:manage`                |
| `GET/PUT/DELETE` | `/api/drivers/:id`         | Get / update / delete driver  | `drivers:read` / `drivers:manage`                |
| `PATCH`          | `/api/drivers/:id/status`  | Update driver status          | `drivers:manage`                                   |
| `GET`            | `/api/routing/geocode`     | Geocode location query        | `trips:read` / `trips:create` / `trips:manage` |
| `POST`           | `/api/routing/calculate`   | Calculate OSRM route          | `trips:read` / `trips:create` / `trips:manage` |

### Trips & Maintenance

| Method       | Endpoint                          | Description                            | Permission                                           |
| ------------ | --------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| `GET/POST` | `/api/trips`                    | List / create Draft trips              | `trips:read` / `trips:create` / `trips:manage` |
| `GET`      | `/api/trips/eligible-vehicles`  | Vehicles eligible for dispatch         | `trips:read` / `trips:create` / `trips:manage` |
| `GET`      | `/api/trips/eligible-drivers`   | Compliant eligible drivers             | `trips:read` / `trips:create` / `trips:manage` |
| `PATCH`    | `/api/trips/:id/dispatch`       | Atomic dispatch                        | `trips:dispatch` / `trips:manage`                |
| `PATCH`    | `/api/trips/:id/complete`       | Atomic completion & odometer sync      | `trips:update` / `trips:manage`                  |
| `PATCH`    | `/api/trips/:id/cancel`         | Cancel trip & release resources        | `trips:update` / `trips:manage`                  |
| `GET/POST` | `/api/maintenance`              | List / schedule maintenance            | `maintenance:read` / `maintenance:manage`        |
| `PATCH`    | `/api/maintenance/:id/start`    | Start order & mark vehicle `In Shop` | `maintenance:manage`                               |
| `PATCH`    | `/api/maintenance/:id/complete` | Complete order & sync Expense          | `maintenance:manage`                               |
| `PATCH`    | `/api/maintenance/:id/cancel`   | Cancel order & release vehicle         | `maintenance:manage`                               |

### Fuel, Expenses, Dashboard & Reports

| Method       | Endpoint                             | Description                        | Permission                                                 |
| ------------ | ------------------------------------ | ---------------------------------- | ---------------------------------------------------------- |
| `GET/POST` | `/api/fuel`                        | List / record fuel purchases       | `fuel:read` / `fuel:manage` / `finance:read`         |
| `GET/POST` | `/api/expenses`                    | List / record operational expenses | `expenses:read` / `expenses:manage` / `finance:read` |
| `GET`      | `/api/dashboard/overview`          | Filtered operational KPIs          | `dashboard:read`                                         |
| `GET`      | `/api/dashboard/activity`          | Recent activity feed               | `dashboard:read`                                         |
| `GET`      | `/api/dashboard/alerts`            | Actionable operational alerts      | `dashboard:read`                                         |
| `GET`      | `/api/dashboard/charts`            | Fleet & trip trend chart datasets  | `dashboard:read`                                         |
| `GET`      | `/api/reports/fuel-efficiency`     | Weighted km/L efficiency report    | `reports:read`                                           |
| `GET`      | `/api/reports/operating-costs`     | Expenditure breakdown & cost/km    | `reports:read` + finance/expense/fuel read               |
| `GET`      | `/api/reports/vehicle-performance` | Vehicle & fleet ROI report         | `reports:read` + `finance:read`                        |
| `GET`      | `/api/reports/export`              | Sanitized UTF-8 CSV download       | `reports:read` (+ report-specific perms)                 |

## 13. Business Rules & Automated Workflows

- **Dispatch Eligibility:** Rejects retired/in-shop/on-trip vehicles, suspended/off-duty/expired-licence drivers, and cargo exceeding `vehicle.maxLoadCapacity`.
- **Odometer Synchronization:** Trip completion updates `vehicle.odometer = finalOdometer` and computes `actualDistance = finalOdometer - initialOdometer`.
- **Financial Source Ownership:** `FuelLog` is authoritative for fuel expenditure; `Expense` (`sourceType: 'Maintenance'`) is authoritative for maintenance expenditure; legacy `Fuel` or unlinked `Maintenance` expenses are excluded from verified totals and flagged for reconciliation.
- **Weighted Metrics:** Fuel efficiency (`totalDistance / totalFuelConsumed`) and fleet ROI (`((Revenue - Fuel - Maintenance) / AcquisitionCost) × 100`) are aggregated from totals, never averaged across ratios.

## 14. Testing Instructions

Postman collections are provided under `postman/` (`TransitOps-Auth-RBAC`, `TransitOps-Vehicles`, `TransitOps-Drivers`, `TransitOps-Trips`, `TransitOps-Routing`, `TransitOps-Maintenance`, `TransitOps-Finance`, `TransitOps-Dashboard`, `TransitOps-Reports`), with verification reports under `docs/testing/`.

## 15. Deployment & Repository

- **GitHub Repository:** `https://github.com/yashsai786/TransitOps`
- **Deployed Frontend:** `https://saitransitops.vercel.app` (and `https://transit-ops-bo95.vercel.app`)
- **Deployed Backend:** `https://transit-ops-snowy.vercel.app` (`/api/health`)

## 16. Limitations & Future Enhancements

- Historical daily fleet utilization snapshots are not stored; the dashboard reports current utilization alongside historical trip activity.
- Legacy unlinked `Expense` records require manual review via `backend/src/scripts/reconcileMaintenanceExpenses.js`.
- Future enhancements include automated scheduled PDF/email digests and real-time WebSocket telemetry.
