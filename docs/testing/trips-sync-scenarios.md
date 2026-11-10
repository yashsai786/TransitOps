# TransitOps — Odometer & Fuel Synchronization Scenarios (Queued for Phase 4B.6)

Per Phase 4B.3 scope, the following focused synchronization scenarios are documented for execution during Phase 4B.6 verification:

| ID | Scenario | Expected Result | Status |
|---|---|---|---|
| `SYNC-01` | Complete trip with `finalOdometer > initialOdometer` (e.g., `10000 -> 10185`, `plannedDistance: 180`, `fuelConsumed: 15`) | `actualDistance: 185`, `plannedDistance: 180` preserved, `Vehicle.odometer: 10185`, `fuelEfficiency: 12.33` | NOT TESTED |
| `SYNC-02` | Complete trip with `finalOdometer === initialOdometer` | `200 OK`, `actualDistance: 0`, `Vehicle.odometer` unchanged | NOT TESTED |
| `SYNC-03` | Complete trip with `finalOdometer < initialOdometer` | `400 INVALID_ODOMETER`, transaction rolled back | NOT TESTED |
| `SYNC-04` | Complete trip with `finalOdometer < vehicle.odometer` | `400 INVALID_ODOMETER`, transaction rolled back | NOT TESTED |
| `SYNC-05` | `actualDistance` differs from `plannedDistance` | Both persisted independently (`actualDistance` not overwritten by `plannedDistance`) | NOT TESTED |
| `SYNC-06` | Complete trip with `fuelConsumed: 0` | `200 OK`, `fuelConsumed: 0`, `fuelEfficiency: null` (no divide-by-zero) | NOT TESTED |
| `SYNC-07` | Complete trip with negative `fuelConsumed` | `400 VALIDATION_ERROR` | NOT TESTED |
| `SYNC-08` | Duplicate completion request on already `Completed` trip | `409 TRIP_NOT_COMPLETABLE`, original completion metrics and vehicle odometer preserved | NOT TESTED |
| `SYNC-09` | Sequential trips on same vehicle (`Trip 1: 10000 -> 10185`, then `Trip 2` dispatched) | `Trip 2.initialOdometer` automatically captures `10185` from `Vehicle.odometer` | NOT TESTED |
| `SYNC-10` | Vehicle odometer persistence & `On Trip` edit lock | `Vehicle.findById` confirms synced odometer; `PUT /api/vehicles/:id` rejected with `409` while `On Trip` | NOT TESTED |
