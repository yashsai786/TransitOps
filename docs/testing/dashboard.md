# TransitOps — Operational Dashboard Accuracy & Integration Verification Report (Phase 6A.5)

**Modules:** Operational Dashboard (`overview`, `activity`, `alerts`, `charts`, fleet filters, SVG charts, RBAC)  
**Contributor:** Vivek (`Vivek-26-12`)  
**Milestone:** 25 November 2026  

---

## 1. Test Execution Summary

| # | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| 1 | Backend syntax check (`node --check` on `dashboardService.js`, `dashboardController.js`, `dashboardRoutes.js`, `index.js`) | Exit code `0`, no syntax errors | Exited with code `0` | PASS |
| 2 | Frontend ESLint (`npm --prefix frontend run lint`) | `0` errors, `0` warnings (`--max-warnings 0`) | Exited with code `0` (`0` errors, `0` warnings) | PASS |
| 3 | Frontend production build (`npm --prefix frontend run build`) | Clean Vite production bundle | Built `1768` modules (`dist/assets/index-Bc9oozCv.js`, `dist/assets/index-BKFJIrgr.css`) cleanly | PASS |
| 4 | Environment config verification (`backend/.env`) | Non-placeholder `MONGO_URI`, `JWT_SECRET`, `PORT` configured | `hasMongo: true`, `isPlaceholder: false`, `hasJwt: true`, `port: '5000'` | PASS |
| 5 | RBAC role matrix verification (`roles.js`) | `fleet_manager`, `dispatcher`, `safety_officer`, `financial_analyst` hold `dashboard:read` with scoped module permissions | All role permission assertions passed | PASS |
| 6 | Query parameter validation (`getDashboardOverview`, `getDashboardActivity`, `getDashboardAlerts`, `getDashboardCharts`) | Reject invalid `vehicleType`, invalid `vehicleId`, non-integer/`>50`/`0` `limit`, reversed date range, `>365d` range, invalid `granularity` with `400 VALIDATION_ERROR` | All negative validation assertions passed | PASS |
| 7 | Minimal `dashboard:read`-only permission scoping | Return `null` for unauthorized `vehicles`, `drivers`, `trips`, `maintenance`, `utilization`, `availability`, and chart sections | All returned `null` cleanly without DB error | PASS |
| 8 | Live MongoDB KPI, deterministic 8/10/2/5 vehicle fixture, edge cases, Driver/Trip/Maintenance KPIs | Reconciled live MongoDB aggregation counts (`25` total, `20` active, `50%` util, `40%` avail) and finite edge-case percentages | Blocked at `mongoose.connect` (`ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR` / Atlas IP whitelist rejection from current host IP) | NOT TESTED (Blocked) |
| 9 | Live Dispatch & Maintenance lifecycle integration tests (`Draft -> Dispatched -> Completed`, `Scheduled -> In Progress -> Completed`) | Real-time dashboard KPI & utilization reconciliation after each state transition | Blocked by MongoDB Atlas IP whitelist / TLS rejection | NOT TESTED (Blocked) |
| 10 | Live Recent Activity, Operational Alerts, Filtered Queries, Chart Aggregation & HTTP RBAC (`401`/`403`/`200`) | Timestamp sorting, severity classification, consistency warnings, zero-filled buckets, and role-filtered responses | Blocked by MongoDB Atlas IP whitelist / TLS rejection | NOT TESTED (Blocked) |
| 11 | Postman collection execution (`postman/TransitOps-Dashboard.postman_collection.json`) | Execute requests & assertions via Postman / Newman | Collection created with variables and assertions; not executed via Postman runner | NOT TESTED |
| 12 | Live Browser UI session (`/` dashboard, filters, charts, Navbar bell, responsive desktop/mobile) | Live KPIs, SVG charts, filter debouncing, loading/error/retry states | Verified via ESLint + Vite production build; live browser session blocked by MongoDB Atlas IP whitelist | NOT TESTED (Blocked) |

---

## 2. Postman Collection

- **Location:** `postman/TransitOps-Dashboard.postman_collection.json`
- **Variables:** `baseUrl`, `token`, `vehicleId`, `vehicleType`, `startDate`, `endDate` (no hardcoded secrets or passwords).
- **Coverage:** Core endpoints (`/overview`, `/activity`, `/alerts`, `/charts`), valid fleet/date filters, deterministic `8/10/2/5` fixture assertion, invalid parameter `400` tests, and missing/invalid JWT `401` tests.

---

## 3. Performance & Architecture Observations

- **Frontend request behavior (`useDashboard.js`):**
  - Filter changes are debounced (`150ms`) after initial load, and changing date range/granularity does not re-trigger `/api/dashboard/overview` (only `vehicleType`/`vehicleId` changes do).
  - Stale responses are cancelled via `AbortController` and sequence counters (`overviewSeqRef`, `chartsSeqRef`, `activitySeqRef`, `alertsSeqRef`).
- **Backend aggregation & bounds (`dashboardService.js`):**
  - `activity` and `alerts` enforce bounded limits (`1..50`, default `10` / `20`).
  - `charts` enforces a `365`-day maximum date range and applies `$match` filters early in aggregation pipelines.
  - Historical utilization is explicitly reported as unsupported (`historicalSupported: false`) rather than fabricated.

---

## 4. Remaining Blockers

- **MongoDB Atlas IP Whitelist (`SSL alert number 80` / `tlsv1 alert internal error`):** Connections from the current host IP to the configured MongoDB Atlas cluster (`MONGO_URI`) were rejected during TLS handshake. Whitelisting the host IP in MongoDB Atlas (or pointing an isolated test run to an accessible MongoDB instance) is required to execute the live database, integration, Postman, and browser UI verification scenarios.
