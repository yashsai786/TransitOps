# TransitOps — Vehicle Registry Verification Report

## 1. Environment & Build Checks

| Check | Expected | Actual Result | Status |
|---|---|---|---|
| Frontend ESLint (`npm run lint:frontend`) | 0 errors, 0 warnings | Exited `0`, 0 errors and 0 warnings | PASS |
| Frontend Vite build (`npm run build:frontend`) | Clean production bundle | Exited `0`, transformed 1688 modules in `7.67s` | PASS |
| Live MongoDB Atlas connection (`backend/.env`) | Connect to Atlas cluster | Blocked on current network IP (`IP whitelist / SSL alert number 80`) | FAIL (Network/Atlas Whitelist) |
| Isolated local MongoDB test instance (`mongod` 7.0.12) | Ephemeral test DB for live API verification | Connected at `127.0.0.1:27099` (`transitops_vehicles_test`), cleaned up after run | PASS |

---

## 2. Faculty Demonstration Scenario (`VAN-05`)

Executed against Express app (`backend/src/app.js`) backed by isolated `mongod` 7.0.12 (`transitops_vehicles_test`):

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `DEMO-01` | Register `VAN-05` (`Tata Ace Gold`, `Van`, `500` kg, `10000` km, `650000`) | `201 Created`, `status: Available`, persisted in MongoDB | `201 Created`, verified `Vehicle.findById` in MongoDB with exact fields and `Available` status | PASS |

*(Note: Because MongoDB Atlas is IP-blocked from this machine, `VAN-05` was verified in the isolated test DB rather than persisted in the remote Atlas cluster.)*

---

## 3. Positive API Tests (Executed via Node HTTP Suite)

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `POS-01` | `GET /api/vehicles/:id` | `200 OK` returning `VAN-05` | `200 OK` | PASS |
| `POS-02` | `PUT /api/vehicles/:id` (model & odometer `25000 -> 25500`) | `200 OK`, updated fields persisted | `200 OK`, `odometer: 25500` | PASS |
| `POS-03` | Case-insensitive `search` on `registrationNumber` and `model` | Matching records returned | `search=van-05` (1 match), `search=Tata Ace` (1 match) | PASS |
| `POS-04` | Combined `type=Truck&status=Available&search=TRK` | Returns matching trucks only | `200 OK`, 2 matching trucks | PASS |
| `POS-05` | Ascending & descending sort (`sortBy=maxLoadCapacity`) | Ordered `500` first (`asc`), `12000` first (`desc`) | Verified exact ordering | PASS |
| `POS-06` | Paginated results (`page=1&limit=2`, `page=2&limit=2`) | Non-overlapping pages + accurate metadata | `totalRecords=4`, `totalPages=2`, `hasNextPage=true`, `hasPrevPage=true` | PASS |
| `POS-07` | `PATCH /api/vehicles/:id/retire` on `Available` vehicle (`BUS-01`) | `200 OK`, `status: Retired` persisted in MongoDB | `200 OK`, DB confirmed `Retired` | PASS |
| `POS-08` | `DELETE /api/vehicles/:id` on unused `BUS-01` | `200 OK`, record removed from MongoDB | `200 OK`, absent from MongoDB | PASS |

---

## 4. Negative & Fixture-Based API Tests (Executed via Node HTTP Suite)

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `NEG-01` | Duplicate registration (`VAN-05` and mixed-case `' van-05 '`) | `409 DUPLICATE_REGISTRATION_NUMBER` | Both returned `409` | PASS |
| `NEG-02` | Missing fields, invalid type (`Plane`), `0` / `-10` capacity, `-1` odometer, `-5` cost | `400 VALIDATION_ERROR` | All rejected with `400` | PASS |
| `NEG-03` | Decreasing odometer (`25500 -> 20000`), direct `PUT` status override, initial `On Trip` status | `400 Bad Request` | All rejected with `400` | PASS |
| `NEG-04` | Invalid ObjectId (`bad-id`), missing ID, invalid filter (`status=Flying`), invalid pagination (`page=0&limit=101`), invalid sort (`sortBy=passwordHash`), query injection (`?status[$ne]=Available`) | `400` (and `404` for missing ID) | `400`/`404` returned as expected | PASS |
| `FIX-01a` | Retire `On Trip` / `In Shop` vehicle (fixture status set directly in DB) | `409 INVALID_STATUS_TRANSITION` | Both rejected with `409` | PASS |
| `FIX-01b` | Delete vehicle referenced by a fixture `Trip` document | `409 VEHICLE_HAS_REFERENCES`, vehicle preserved | Returned `409`, vehicle remained in DB | PASS |

---

## 5. RBAC Matrix Verification (Executed via Node HTTP Suite)

| Role / State | `GET /vehicles` | `POST /vehicles` | `PUT /vehicles/:id` | `PATCH /retire` | `DELETE /vehicles/:id` | Status |
|---|---|---|---|---|---|---|
| Unauthenticated / Invalid JWT | `401` | — | — | — | — | PASS |
| `fleet_manager` | `200` | `201` | `200` | `200` | `200` | PASS |
| `dispatcher` | `200` | `403` | `403` | `403` | `403` | PASS |
| `safety_officer` | `200` | `403` | — | — | — | PASS |
| `financial_analyst` | `403` | `403` | — | — | — | PASS |

---

## 6. Frontend UI & Postman Collection Status

| ID | Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `UI-01` | Live browser testing of `/vehicles` (table, search, filters, sorting, pagination, `Add Vehicle` / `Edit` / `Retire` / `Delete` dialogs, responsive layouts, RBAC button visibility, and `VAN-05` UI rendering) | All UI flows operate cleanly in Chrome | Not executed in browser (Chrome DevTools remote debugging unavailable on host) | NOT TESTED |
| `PM-01` | Postman collection execution (`postman/TransitOps-Vehicles.postman_collection.json`) | All collection assertions pass in Postman / Newman | Collection created and ready for import; not run via Postman GUI / Newman CLI | NOT TESTED |

---

## 7. Remaining Blockers

1. **MongoDB Atlas IP Whitelist:** Whitelist the active IP address in MongoDB Atlas Network Access to persist `VAN-05` and verify against the Atlas cluster directly.
2. **Browser E2E Verification (`UI-01`):** Enable Chrome remote debugging or run manual browser verification to confirm the Vehicle Registry frontend against a live connected backend, and register `VAN-05` in Atlas for future dispatch demos.
3. **Postman Runner (`PM-01`):** Import `postman/TransitOps-Vehicles.postman_collection.json` into Postman and run against a live Atlas-connected backend.
4. **Currency Convention:** Establish a shared currency formatting convention across the frontend for acquisition cost and upcoming financial modules.
