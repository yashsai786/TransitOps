# TransitOps — Trip Capacity & Assignment Validation Scenarios (Queued for Phase 4B.6)

The project does not currently include an automated unit/integration test runner in `package.json`. Per Phase 4A.5 scope, the following focused validation scenarios are documented for execution during Phase 4B.6 testing:

| ID | Scenario | Target Endpoint / Service | Expected Result | Status |
|---|---|---|---|---|
| `CAP-01` | Cargo below vehicle capacity (`cargoWeight < vehicle.maxLoadCapacity`) | `POST /api/trips`, `PUT /api/trips/:id` | `201 Created` / `200 OK`, Draft saved | NOT TESTED |
| `CAP-02` | Cargo exactly equal to vehicle capacity (`cargoWeight === vehicle.maxLoadCapacity`) | `POST /api/trips`, `PUT /api/trips/:id` | `201 Created` / `200 OK`, `remainingCapacity: 0` | NOT TESTED |
| `CAP-03` | Cargo exceeding vehicle capacity (`cargoWeight > vehicle.maxLoadCapacity`) | `POST /api/trips`, `PUT /api/trips/:id` (including partial `cargoWeight`-only update) | `409 CARGO_CAPACITY_EXCEEDED` | NOT TESTED |
| `CAP-04` | Invalid cargo values (`0`, negative, `NaN`, non-numeric) or vehicle with invalid `maxLoadCapacity <= 0` | `POST /api/trips`, `validateCargoCapacity` | `400 VALIDATION_ERROR` / `409 INVALID_VEHICLE_CAPACITY` | NOT TESTED |
| `VEH-01` | Assign `Retired` vehicle | `POST /api/trips`, `PUT /api/trips/:id` | `409 VEHICLE_RETIRED` | NOT TESTED |
| `VEH-02` | Assign `In Shop` vehicle (or vehicle with `Scheduled`/`In Progress` maintenance) | `POST /api/trips`, `PUT /api/trips/:id` | `409 VEHICLE_IN_SHOP` / `409 ACTIVE_MAINTENANCE_EXISTS` | NOT TESTED |
| `VEH-03` | Assign `On Trip` vehicle (or vehicle with conflicting `Dispatched` trip) | `POST /api/trips`, `PUT /api/trips/:id` | `409 VEHICLE_ON_TRIP` / `409 VEHICLE_ALREADY_DISPATCHED` | NOT TESTED |
| `DRV-01` | Assign driver with expired licence | `POST /api/trips`, `PUT /api/trips/:id` | `409 EXPIRED_LICENSE` | NOT TESTED |
| `DRV-02` | Assign `Suspended` driver | `POST /api/trips`, `PUT /api/trips/:id` | `409 DRIVER_SUSPENDED` | NOT TESTED |
| `DRV-03` | Assign `Off Duty` driver | `POST /api/trips`, `PUT /api/trips/:id` | `409 DRIVER_OFF_DUTY` | NOT TESTED |
| `DRV-04` | Assign `On Trip` driver or driver with conflicting `Dispatched` trip | `POST /api/trips`, `PUT /api/trips/:id` | `409 DRIVER_ON_TRIP` / `409 DRIVER_ALREADY_DISPATCHED` | NOT TESTED |
| `REF-01` | Nonexistent `vehicle` or `driver` ObjectId | `POST /api/trips`, `PUT /api/trips/:id` | `404 VEHICLE_NOT_FOUND` / `404 DRIVER_NOT_FOUND` | NOT TESTED |
| `DRF-01` | Multiple Drafts referencing same available vehicle/driver without mutating resource statuses | `POST /api/trips` | `201 Created`; `Vehicle.status` and `Driver.status` remain `Available` | NOT TESTED |
