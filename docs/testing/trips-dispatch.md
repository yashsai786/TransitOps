# TransitOps — Trip Lifecycle & Concurrent Assignment Verification Report

## 1. Environment & Build Checks

| Check | Expected | Actual Result | Status |
|---|---|---|---|
| Frontend ESLint (`npm run lint:frontend`) | 0 errors, 0 warnings | Exited `0`, 0 errors and 0 warnings | PASS |
| Frontend Vite build (`npm run build:frontend`) | Clean production bundle | Exited `0`, transformed 1699 modules in `41.51s` | PASS |
| Live MongoDB Atlas connection (`backend/.env`) | Connect to Atlas cluster | Blocked (`MongooseServerSelectionError` — host IP not whitelisted in Atlas Network Access) | FAIL (Network/Atlas Whitelist) |
| Isolated local MongoDB 7.0 Replica Set (`mongod --replSet rs0`) | Ephemeral replica set supporting ACID transactions | Initiated `rs0` (`127.0.0.1:27119`, `transitops_trips_test`), cleaned up after run | PASS |

---

## 2. Draft Trip, Eligibility & Capacity Tests (`DRF-01`, `CAP-01`)

Executed against live Express (`backend/src/app.js`) backed by isolated MongoDB 7.0 `rs0`:

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `DRF-01` | Create, retrieve (`GET /trips`, `GET /trips/:id`), edit Draft, search (`Surat`), filter (`status`), sort (`cargoWeight`), paginate (`page=1&limit=1`), delete unused Draft; verify multiple Drafts share resources without mutating `Vehicle`/`Driver` status | `201`/`200`; `Vehicle.status` and `Driver.status` remain `Available` | All operations returned `201`/`200`; resources stayed `Available`; deleted Draft absent from MongoDB | PASS |
| `CAP-01a` | `GET /api/trips/eligible-vehicles?cargoWeight=1500` & `GET /api/trips/eligible-drivers` | Include eligible `Available` resources; exclude `Retired`, `In Shop`, `Scheduled` maintenance, `Expired`, `Suspended`, and `Off Duty` | Exact eligible subsets returned | PASS |
| `CAP-01b` | Cargo equal to capacity (`1000` kg on `1000` kg vehicle), cargo above capacity (`1001` on `POST`, `1500` on partial `PUT`), and direct `POST` with ineligible resources | Equal allowed (`201`); excess & ineligible resources rejected with `409 Conflict` | Excess returned `409 CARGO_CAPACITY_EXCEEDED`; all 6 ineligible resource combinations returned `409` | PASS |

---

## 3. Dispatch, Completion, Sequential Odometer & Cancellation (`SEQ-01`, `CAN-01`)

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `SEQ-01a` | Dispatch Trip 1 (`initialOdometer` captured at `10000` km, `dispatchedAt` set, `Vehicle` & `Driver` -> `On Trip`), reject generic `PUT` (`409`) & duplicate dispatch (`409`), reject decreasing odometer (`9999` -> `400`) & negative fuel (`-1` -> `400`) without partial writes | `200` dispatch; `409`/`400` rejections leave odometer at `10000` | Verified in Express responses and `Vehicle.findById` | PASS |
| `SEQ-01b` | Complete Trip 1 (`plannedDistance: 180`, `finalOdometer: 10185`, `fuelConsumed: 15`) -> then dispatch & complete Trip 2 (`finalOdometer: 10260`, `fuelConsumed: 6`) on same vehicle | Trip 1: `actualDistance: 185`, `plannedDistance: 180`, `fuelEfficiency: 12.33`, `Vehicle.odometer: 10185`; Trip 2: `initialOdometer: 10185`, `actualDistance: 75`, `Vehicle.odometer: 10260` | Exact odometer progression, `actualDistance`, `fuelConsumed`, `completedAt`, and `Available` resource release persisted | PASS |
| `SEQ-01c` | Duplicate completion (`409`), cancel `Completed` trip (`409`), completion with `fuelConsumed: 0` | `409` rejections; `0` fuel sets `fuelEfficiency: null` | Verified exact responses and `fuelEfficiency: null` | PASS |
| `CAN-01` | Cancel Draft referencing a resource currently `On Trip` for another dispatched trip; cancel Dispatched trip with partial journey (`10260 -> 10290`, `3` L); duplicate cancel (`409`) | Draft cancel does not release the other trip's resources; Dispatched cancel records `actualDistance: 30`, `completedAt: null`, `Vehicle.odometer: 10290`, and releases resources; duplicate cancel returns `409` | All assertions passed in HTTP responses and MongoDB | PASS |

---

## 4. Concurrency Test Observations (`CONC-01`)

Executed simultaneous `Promise.all` requests (3 rounds per scenario) against `rs0`:

| Scenario | Concurrent Requests | Expected Result | Observed Result (3 Rounds Each) | Status |
|---|---|---|---|---|
| **A** | Two Drafts sharing the same vehicle (`GJ-01-TR-01`), different drivers, dispatched simultaneously | Exactly `1` succeeds (`200`), `1` conflicts (`409`) | `1` x `200`, `1` x `409` across all 3 rounds; zero orphaned `On Trip` resources | PASS |
| **B** | Two Drafts sharing different vehicles, same driver (`Driver One`), dispatched simultaneously | Exactly `1` succeeds (`200`), `1` conflicts (`409`) | `1` x `200`, `1` x `409` across all 3 rounds; zero orphaned `On Trip` resources | PASS |
| **C** | Duplicate simultaneous `PATCH /dispatch` requests on the same Draft | Exactly `1` succeeds (`200`), `1` conflicts (`409`) | `1` x `200`, `1` x `409` across all 3 rounds | PASS |
| **D** | Simultaneous `PATCH /complete` and `PATCH /cancel` on the same Dispatched trip | Exactly `1` terminal transition succeeds (`200`), `1` conflicts (`409`) | `1` x `200`, `1` x `409` across all 3 rounds; resources cleanly `Available` | PASS |
| **E** | Simultaneous `PATCH /vehicles/:id/retire` and `PATCH /trips/:id/dispatch` on the same vehicle | Incompatible transitions cannot both succeed (`1` x `200`, `1` x `409`) | `1` x `200`, `1` x `409` across all 3 rounds; zero inconsistent states | PASS |

*(Note: 3 rounds of simultaneous `Promise.all` testing verify conflict handling under local race conditions, not mathematical proof of concurrency safety.)*

---

## 5. Transaction Rollback Observations (`TX-01`)

Induced controlled mid-transaction failures in the isolated test process after `Vehicle` and `Driver` updates had executed inside the active Mongoose session:

| Operation | Simulated Failure Point | Expected Rollback Result | Actual Result | Status |
|---|---|---|---|---|
| `dispatchTrip` | Failure on `Trip.findOneAndUpdate` after `Vehicle` & `Driver` set `On Trip` | `500`; `Vehicle` & `Driver` remain `Available`, `Trip` remains `Draft` | Zero partial writes persisted in MongoDB | PASS |
| `completeTrip` | Failure on `Trip.findOneAndUpdate` after `Vehicle.odometer` & status updates | `500`; `Vehicle.odometer` unchanged, `Vehicle` & `Driver` remain `On Trip`, `Trip` remains `Dispatched` | Zero partial writes persisted in MongoDB | PASS |
| `cancelTrip` (Dispatched) | Failure on `Trip.findOneAndUpdate` after resource release | `500`; `Vehicle` & `Driver` remain `On Trip`, `Trip` remains `Dispatched` | Zero partial writes persisted in MongoDB | PASS |

---

## 6. RBAC Matrix Verification (`RBAC-01`)

| Role / State | `GET /trips` & Lookups | `POST` / `PUT` / `PATCH` Lifecycle | `DELETE /trips/:id` | Status |
|---|---|---|---|---|
| Unauthenticated / Invalid JWT | `401` | — | — | PASS |
| `fleet_manager` | `200` | Allowed (`201` / `200`) | `200` | PASS |
| `dispatcher` | `200` | Allowed (`201` / `200`) | `403 Forbidden` | PASS |
| `safety_officer` | `403` | `403 Forbidden` | `403 Forbidden` | PASS |
| `financial_analyst` | `403` | `403 Forbidden` | `403 Forbidden` | PASS |

---

## 7. Frontend UI & Postman Collection Status

| ID | Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `UI-01` | Live browser testing of `/dispatches` (route guard, Trip creation, eligible selectors, capacity bar, Draft editing, Dispatch confirmation, Completion form, Cancellation dialog, Trip details timeline, responsive layouts) | All UI flows execute cleanly in Chrome | Not executed in live browser (Chrome remote debugging `DevToolsActivePort` unavailable on host; static ESLint & Vite build passed) | NOT TESTED |
| `PM-01` | Postman collection execution (`postman/TransitOps-Trips.postman_collection.json`) | All collection assertions pass in Postman / Newman | Collection created and ready for import; Newman CLI not installed and Postman GUI runner not executed | NOT TESTED |

---

## 8. Remaining Blockers

1. **MongoDB Atlas IP Whitelist (`backend/.env`):** Whitelist the host IP in MongoDB Atlas Network Access to verify live Atlas transactions and persistence directly.
2. **Browser E2E Verification (`UI-01`):** Enable Chrome remote debugging (`chrome://inspect/#remote-debugging`) or run manual browser testing against a live backend to verify `/dispatches` UI interactions and responsive layouts.
3. **Postman Runner (`PM-01`):** Import [TransitOps-Trips.postman_collection.json](file:///d:/FCO/DA/DAU/Sem%203/IT645%20Shruti%20mam/Sai%20Transitops%20Project/postman/TransitOps-Trips.postman_collection.json) into Postman or Newman and execute against a live Atlas-connected backend.
