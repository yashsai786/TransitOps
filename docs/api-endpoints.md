# TransitOps — REST API Endpoints Reference

- **Base Path:** `/api`
- **Production Backend URL:** `https://transit-ops-snowy.vercel.app/api`
- **Local Development URL:** `http://localhost:5000/api`
- **Authentication:** All protected endpoints require `Authorization: Bearer <token>`.

---

## 1. Health & Authentication

| Method | Endpoint | Description | Auth / Permission |
|---|---|---|---|
| `GET` | `/api/health` | Service and MongoDB connectivity status | Public |
| `POST` | `/api/auth/register` | Register a dispatcher account | Public |
| `POST` | `/api/auth/login` | Sign in and receive a signed JWT | Public |
| `GET` | `/api/auth/me` | Current user profile & resolved permissions | JWT |
| `GET` | `/api/auth/permissions` | Caller's active permission list | JWT |
| `GET` | `/api/auth/roles` | Standardized role definitions | JWT |
| `POST` | `/api/auth/provision-admin` | Bootstrap initial Fleet Manager account | `ADMIN_PROVISION_SECRET` |
| `POST` | `/api/auth/logout` | Logout current session | JWT |

---

## 2. Vehicles (`/api/vehicles`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/vehicles` | List, search, filter, sort, and paginate vehicles | `vehicles:read` / `vehicles:manage` |
| `GET` | `/api/vehicles/:id` | Get a single vehicle by ID | `vehicles:read` / `vehicles:manage` |
| `POST` | `/api/vehicles` | Register a new vehicle | `vehicles:manage` |
| `PUT` | `/api/vehicles/:id` | Update vehicle details | `vehicles:manage` |
| `PATCH` | `/api/vehicles/:id/retire` | Retire a vehicle from active fleet | `vehicles:manage` |
| `DELETE` | `/api/vehicles/:id` | Delete an eligible vehicle | `vehicles:manage` |

---

## 3. Drivers (`/api/drivers`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/drivers` | List, search, filter, sort, and paginate drivers | `drivers:read` / `drivers:manage` / `drivers:safety:read` / `drivers:compliance:read` |
| `GET` | `/api/drivers/:id` | Get a single driver by ID | `drivers:read` / `drivers:manage` / `drivers:safety:read` / `drivers:compliance:read` |
| `POST` | `/api/drivers` | Onboard a new driver | `drivers:manage` |
| `PUT` | `/api/drivers/:id` | Update driver details | `drivers:manage` |
| `PATCH` | `/api/drivers/:id/status` | Update driver availability/suspension status | `drivers:manage` |
| `DELETE` | `/api/drivers/:id` | Delete an eligible driver | `drivers:manage` |

---

## 4. Routing & Trips (`/api/routing`, `/api/trips`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/routing/geocode?q=<location>&limit=<1-10>` | Geocode location query via Nominatim | `trips:read` / `trips:create` / `trips:manage` |
| `POST` | `/api/routing/calculate` | Calculate road distance, duration, and geometry via OSRM | `trips:read` / `trips:create` / `trips:manage` |
| `GET` | `/api/trips` | List, filter, sort, and paginate trips | `trips:read` / `trips:manage` |
| `GET` | `/api/trips/eligible-vehicles` | List vehicles eligible for dispatch | `trips:read` / `trips:create` / `trips:manage` |
| `GET` | `/api/trips/eligible-drivers` | List compliant drivers eligible for dispatch | `trips:read` / `trips:create` / `trips:manage` |
| `GET` | `/api/trips/:id` | Get a single trip by ID | `trips:read` / `trips:manage` |
| `POST` | `/api/trips` | Create a `Draft` trip | `trips:create` / `trips:manage` |
| `PUT` | `/api/trips/:id` | Update a `Draft` trip | `trips:update` / `trips:manage` |
| `PATCH` | `/api/trips/:id/dispatch` | Atomically dispatch trip and lock resources | `trips:dispatch` / `trips:manage` |
| `PATCH` | `/api/trips/:id/complete` | Atomically complete trip, sync odometer, and release resources | `trips:update` / `trips:manage` |
| `PATCH` | `/api/trips/:id/cancel` | Cancel trip and safely release resources | `trips:update` / `trips:manage` |
| `DELETE` | `/api/trips/:id` | Delete an eligible trip | `trips:manage` |

---

## 5. Maintenance (`/api/maintenance`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/maintenance` | List, filter, and paginate maintenance work orders | `maintenance:read` / `maintenance:manage` |
| `GET` | `/api/maintenance/:id` | Get a single maintenance work order by ID | `maintenance:read` / `maintenance:manage` |
| `POST` | `/api/maintenance` | Create or schedule a maintenance work order | `maintenance:manage` |
| `PUT` | `/api/maintenance/:id` | Update a maintenance work order | `maintenance:manage` |
| `PATCH` | `/api/maintenance/:id/start` | Start work order and set vehicle status to `In Shop` | `maintenance:manage` |
| `PATCH` | `/api/maintenance/:id/complete` | Complete work order, sync `Expense`, and release vehicle | `maintenance:manage` |
| `PATCH` | `/api/maintenance/:id/cancel` | Cancel work order and release vehicle if needed | `maintenance:manage` |
| `DELETE` | `/api/maintenance/:id` | Delete an eligible maintenance work order | `maintenance:manage` |

---

## 6. Fuel & Operational Expenses (`/api/fuel`, `/api/expenses`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/fuel` | List, filter, and paginate fuel purchase logs | `fuel:read` / `fuel:manage` / `finance:read` |
| `GET` | `/api/fuel/:id` | Get a single fuel log by ID | `fuel:read` / `fuel:manage` / `finance:read` |
| `POST` | `/api/fuel` | Record a fuel purchase *(supports `Idempotency-Key` header)* | `fuel:manage` |
| `PUT` | `/api/fuel/:id` | Update a fuel purchase log | `fuel:manage` |
| `DELETE` | `/api/fuel/:id` | Delete a fuel purchase log | `fuel:manage` |
| `GET` | `/api/expenses` | List, filter, and paginate operational expenses | `expenses:read` / `expenses:manage` / `finance:read` |
| `GET` | `/api/expenses/:id` | Get a single expense by ID | `expenses:read` / `expenses:manage` / `finance:read` |
| `POST` | `/api/expenses` | Record a manual operational expense | `expenses:manage` |
| `PUT` | `/api/expenses/:id` | Update a manual operational expense | `expenses:manage` |
| `DELETE` | `/api/expenses/:id` | Delete a manual operational expense | `expenses:manage` |

---

## 7. Operational Dashboard (`/api/dashboard`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/dashboard/overview?vehicleType=&vehicleId=` | Real-time KPIs scoped by RBAC and optional fleet filters | `dashboard:read` |
| `GET` | `/api/dashboard/activity?limit=10` | Recent operational activity derived from stored timestamps (`1..50`) | `dashboard:read` |
| `GET` | `/api/dashboard/alerts?limit=20` | Actionable operational alerts (`Critical`, `Warning`, `Information`) | `dashboard:read` |
| `GET` | `/api/dashboard/charts?vehicleType=&vehicleId=&startDate=&endDate=&granularity=auto` | Fleet status, utilization, vehicle types & trip activity chart datasets | `dashboard:read` |

---

## 8. Financial Analytics & CSV Export (`/api/reports`)

| Method | Endpoint | Description | Permission |
|---|---|---|---|
| `GET` | `/api/reports/fuel-efficiency` | Weighted `km/L` fuel efficiency & independent fuel purchase metrics | `reports:read` |
| `GET` | `/api/reports/operating-costs` | Operational expenditure breakdown, cost/km, trends & reconciliation status | `reports:read` + (`finance:read` / `expenses:read` / `fuel:read`) |
| `GET` | `/api/reports/vehicle-performance` | Vehicle-wise and fleet-wide project-defined ROI & profitability | `reports:read` + `finance:read` |
| `GET` | `/api/reports/export?reportType=fuel-efficiency\|operating-costs\|vehicle-performance` | Download sanitized UTF-8 CSV for the complete filtered dataset | `reports:read` (+ report-specific permissions) |
