# TransitOps — Smart Transport Operations Platform

### **Project Title:** TransitOps — Smart Transport Operations Platform

- **Course:** IT645 `Web & Mobile Development`
- **Students & Enrollment Numbers:**
  - Yash Gangwani (`202512048`)
  - Vivek Dhanwani (`202512045`)
  - Zalak Thakkar (`202512091`)
- **Faculty Guide:** `Shruti Bhilare`
- **Institution:** `Dhirubhai Ambani University`
- **Submission Date:** `4th December, 2026`
- **GitHub Repository:** `https://github.com/yashsai786/TransitOps`
- **Live Frontend URL:** `https://saitransitops.vercel.app`
- **Live Backend API URL:** `https://transit-ops-snowy.vercel.app/`

---

### Table of Contents

1. Chapter 1 — Introduction
2. Chapter 2 — Technology Stack
3. Chapter 3 — System Design
4. Chapter 4 — Major Functionality
5. Chapter 5 — Backend and API Implementation
6. Chapter 6 — Testing and Quality Assurance
7. Chapter 7 — Deployment
8. Chapter 8 — Conclusion and Future Scope

---

## Chapter 1 — Introduction

### 1.1 Project Overview

TransitOps is a full-stack MERN (MongoDB Atlas, Express.js, React.js, Node.js) Smart Transport Operations Platform designed for commercial fleet operators. It centralizes vehicle registry management, driver licence compliance, OSRM-backed route planning, atomic trip dispatching, odometer synchronization, preventative maintenance, fuel & operational expense ledgers, live operational dashboards, and financial ROI analytics with CSV export.

### 1.2 Problem Statement

Traditional fleet operations rely on disconnected spreadsheets and manual coordination, resulting in double-booked vehicles or drivers, dispatching vehicles undergoing maintenance or drivers with expired licences, and inaccurate financial reporting caused by mixing fuel purchases with fuel consumption or duplicating maintenance expenses.

### 1.3 Project Objectives

- Enforce strict Role-Based Access Control (RBAC) across 4 operational roles.
- Prevent resource conflicts and stale state transitions using MongoDB multi-document transactions.
- Synchronize vehicle odometer readings and maintenance `In Shop` statuses automatically.
- Maintain authoritative financial source ownership across `FuelLog`, `MaintenanceLog`, and `Expense`.
- Deliver real-time operational KPIs, charts, alerts, and formula-injection-safe CSV exports.

### 1.4 Scope

The platform covers end-to-end fleet operations from asset onboarding through dispatch, completion, maintenance, financial accounting, and analytics. Out-of-scope items include multi-currency accounting, tax/depreciation schedules, and real-time GPS hardware streaming.

---

## Chapter 2 — Technology Stack

- **MongoDB Atlas & Mongoose 8:** Cloud NoSQL database with replica-set multi-document transactions, partial unique indexes, and schema validation.
- **Node.js & Express.js 4:** Modular REST API with layered middleware (`CORS`, `requestContext`, `requestLogger`, `authenticateToken`, `rbacMiddleware`, `errorHandler`).
- **React 18, Vite 6 & React Router 7:** Component-driven SPA with protected routes and permission-based navigation.
- **Tailwind CSS 3 & Lucide React:** Responsive enterprise SaaS dark-mode UI without sidebar clutter.
- **Axios:** Centralized HTTP client (`frontend/src/services/api.js`) with JWT bearer injection, `Idempotency-Key` support, and Blob CSV downloads.
- **Leaflet, OpenStreetMap Nominatim & OSRM:** Interactive route maps, geocoding, and road distance/duration calculation.
- **JWT (`jsonwebtoken`) & `bcryptjs`:** Stateless authentication and salted password hashing.

---

## Chapter 3 — System Design

All editable UML Mermaid sources and rendered SVG/PNG exports are stored in `docs/diagrams/`:
All system diagrams are stored in `docs/diagrams/`:

### 3.1 System Architecture

![System Architecture](<../diagrams/01-system-architecture — TransitOps System Architecture.png>)

### 3.2 Use Case Diagram

![Use Case Diagram](<../diagrams/TransitOps — Role-Based UML Use Case Diagram.png>)

### 3.3 Database Relationship Diagram (ERD)

![Database ERD](<../diagrams/TransitOps — Presentation ERD · user-supplied model, unverified against repository.png>)

![Comprehensive Database ERD](<../diagrams/TransitOps — Comprehensive MongoDB ERD · user-supplied model; repository unverified.png>)

### 3.4 Master Sequence Diagram

![Master Sequence Diagram](<../diagrams/TransitOps — Version A Master Sequence (Conceptual, Unverified) (1).png>)

### 3.5 Operational Activity Diagram

![Operational Activity Diagram](<../diagrams/06-activity-diagram — TransitOps End-to-End Operational Activity Diagram.png>)

### Modular Project Structure

- `backend/src/`: `config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `scripts/`, `services/`, `utils/`, `validators/`.
- `frontend/src/`: `components/`, `config/`, `context/`, `hooks/`, `layouts/`, `pages/`, `services/`, `utils/`.

---

## Chapter 4 — Major Functionality

1. **Authentication & RBAC:** JWT login/registration, role-scoped navigation, and `/access-denied` handling.
   - ![Login Page](../screenshots/login.png)
   - ![Register Page](../screenshots/register.png)
2. **Operational Dashboard (`/`):** Live KPI cards, fleet filters (`vehicleType`, `vehicleId`, date presets), 4 custom SVG charts (Fleet Status, Utilization, Vehicle Types, Trip Activity), Operational Alerts, and Recent Activity feed.
   - ![Operational Dashboard](../screenshots/dashboard.png)
3. **Vehicle Registry (`/vehicles`):** CRUD, search/filter/sort/pagination, and asset retirement.
   - ![Vehicle Registry](../screenshots/vehicles.png)
4. **Driver Management & Compliance (`/drivers`):** Onboarding, licence expiry status (`Valid`, `Expiring Soon`, `Expired`), and safety scores.
   - ![Driver Management & Compliance](../screenshots/drivers.png)
5. **Trip Planning & Atomic Dispatch (`/dispatches`):** Interactive OSRM route map, cargo capacity validation, atomic dispatch, completion with odometer sync, and cancellation.
   - ![Trip Planning & Dispatch](../screenshots/dispatches.png)
6. **Maintenance Management (`/maintenance`):** Work order lifecycle (`Scheduled` → `In Progress` → `Completed`/`Cancelled`) with automatic `In Shop` vehicle sync and `Expense` synchronization.
   - ![Maintenance Work Orders](../screenshots/maintenance.png)
7. **Fuel & Operational Expenses (`/fuel`, `/expenses`):** `FuelLog` with `Idempotency-Key` protection and categorized `Expense` ledger.
   - ![Fuel Tracking](../screenshots/fuel.png)
   - ![Operational Expenses](../screenshots/expenses.png)
8. **Financial Analytics & CSV Export (`/analytics`):** Weighted `km/L` efficiency, expenditure breakdown, financial trends, vehicle performance table, project-defined ROI, data quality notices, and sanitized CSV export.
   - ![Financial Analytics & CSV Export](../screenshots/analytics.png)

---

## Chapter 5 — Backend and API Implementation

- **REST API Design:** Modular Express routers mounted under `/api` (`health`, `auth`, `vehicles`, `drivers`, `trips`, `routing`, `maintenance`, `fuel`, `expenses`, `dashboard`, `reports`).
- **Middleware Pipeline:** `cors` → `requestContext` → `requestLogger` → `connectDatabase` (serverless-safe) → `authenticateToken` → `requirePermission` / `requireAnyPermission` → `notFoundHandler` → `errorHandler`.
- **Transactions & Business Rules:**
  - `tripService.js` executes `dispatchTrip`, `completeTrip`, and `cancelTrip` inside Mongoose sessions.
  - `maintenanceService.js` atomically updates `Vehicle.status` and creates linked `Expense` records (`sourceType: 'Maintenance'`, `sourceId`).
  - `reportService.js` enforces weighted fuel efficiency (`sum(distance) / sum(fuelConsumed)`), non-duplicated operating costs, and complete-coverage ROI.

---

## Chapter 6 — Testing and Quality Assurance

Detailed test matrices are recorded in `docs/testing/`:

- **Executed & Passed:**
  - Frontend ESLint (`npm --prefix frontend run lint`): `0` errors, `0` warnings.
  - Frontend Vite production build (`npm --prefix frontend run build`): `1778` modules built cleanly.
  - Backend syntax verification (`node --check`) across all controllers, services, routes, models, and utilities.
  - Offline unit/validation/RBAC/CSV security suites (`verify_dashboard_unit.mjs`: `5/5 PASS`; `verify_reports_unit_6b5.mjs`: `6/6 PASS`).
  - Live production smoke verification on `https://saitransitops.vercel.app` (Driver creation, Trip creation/dispatch/completion, Fuel log creation, Dashboard alerts & activity).
- **Important Bugs Identified & Resolved:**
  1. Serverless cold-start DB race condition (`503` on `/api/health`) fixed via cached `connectionPromise` in `backend/src/config/db.js` and `/api` pre-connect middleware in `backend/src/app.js`.
  2. Cross-origin `POST /api/fuel` preflight failure fixed by adding `Idempotency-Key` to `allowedHeaders` and `Content-Disposition` to `exposedHeaders` in `backend/src/app.js`.
  3. Empty Dashboard sections fixed by resolving `req.user.role.permissions` via `getUserPermissions(req.user)` in `dashboardController.js`, `reportController.js`, and `tripController.js`.
- **Postman Collections:** 9 collections created under `postman/`.

---

## Chapter 7 — Deployment

- **GitHub Repository:** `https://github.com/yashsai786/TransitOps`
- **Frontend Hosting (Vercel):** `https://saitransitops.vercel.app` (with `frontend/vercel.json` SPA rewrite and `VITE_API_BASE_URL`).
- **Backend Hosting (Vercel):** `https://transit-ops-snowy.vercel.app` (`/api/health`).
- **Database:** MongoDB Atlas (`MONGO_URI`) with `0.0.0.0/0` network access for cloud serverless IPs.

---

## Chapter 8 — Conclusion and Future Scope

TransitOps successfully delivers an integrated, transaction-safe, role-secured MERN fleet operations platform. Future enhancements include scheduled email/PDF digests, automated historical daily utilization snapshots, and live GPS WebSocket telemetry.
