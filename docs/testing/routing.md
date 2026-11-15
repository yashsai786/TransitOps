# TransitOps — Routing & Geocoding Verification Report (Phase 4C.4)

**Module:** Location Geocoding (Nominatim) + Road Routing (OSRM) + Interactive Route Map  
**Contributor:** Yash (`yashsai786`)  
**Milestone:** 15 November 2026  

---

## 1. Environment Configuration

| Variable | Default / Example | Purpose |
|---|---|---|
| `GEOCODING_BASE_URL` | `https://nominatim.openstreetmap.org` | Nominatim-compatible geocoding endpoint |
| `GEOCODING_USER_AGENT` | `TransitOps-FleetPlatform/1.0` | Required identifying User-Agent header |
| `GEOCODING_TIMEOUT_MS` | `8000` | Upstream geocoding timeout (ms) |
| `GEOCODING_MIN_INTERVAL_MS` | `1100` | Process-local throttle interval (ms) |
| `GEOCODING_CACHE_TTL_MS` | `300000` | Bounded geocoding cache TTL (ms) |
| `OSRM_BASE_URL` | `https://router.project-osrm.org` | OSRM-compatible routing endpoint |
| `OSRM_TIMEOUT_MS` | `8000` | Upstream OSRM request timeout (ms) |
| `OSRM_CACHE_TTL_MS` | `300000` | Bounded route cache TTL (ms) |
| `OSRM_USER_AGENT` | `TransitOps-FleetPlatform/1.0` | Upstream User-Agent header |
| `VITE_MAP_TILE_URL` | `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` | Configurable Leaflet tile URL |

---

## 2. Live Provider Verification Results

Executed against live OpenStreetMap Nominatim and OSRM demonstration endpoints (without load-testing):

- **Source Geocode (`Ahmedabad, Gujarat, India`):**
  - `displayName`: `Ahmedabad, Gujarat, 380001, India`
  - `latitude`: `23.0215374`, `longitude`: `72.5800568`
  - `city`: `Ahmedabad`, `state`: `Gujarat`, `country`: `India`, `providerPlaceId`: `247875552`
- **Destination Geocode (`Vadodara, Gujarat, India`):**
  - `displayName`: `Vadodara, Vadodara Rural Taluka, Vadodara, Gujarat, 390001, India`
  - `latitude`: `22.2973142`, `longitude`: `73.1942567`
  - `city`: `Vadodara`, `state`: `Gujarat`, `country`: `India`, `providerPlaceId`: `245563348`
- **OSRM Road Route (`Ahmedabad -> Vadodara`):**
  - **Primary Route:** `115.53 km`, `5168 s` (`86 min`), `1410` GeoJSON `LineString` coordinate pairs, `provider: "osrm"`
  - **Alternative Route (1 genuine alternative):** `111.85 km`, `90 min`
- **Ambiguous Geocode (`Springfield`, `limit=5`):** Returned `5` normalized results.
- **No-Match Geocode (`zzzznonexistentplace987654321`):** Returned `0` results cleanly.
- **Cache Verification:** Repeated identical geocoding and OSRM route queries returned `cached: true`.

---

## 3. Test Execution Matrix

| # | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| 1 | Frontend ESLint (`npm --prefix frontend run lint`) | 0 errors, 0 warnings | Fixed 2 `react-refresh/only-export-components` warnings in `RouteMap.jsx`; re-run passed with 0 errors/warnings | PASS |
| 2 | Frontend production build (`npm --prefix frontend run build`) | Clean Vite bundle | Built 1746 modules in 8.21s cleanly | PASS |
| 3 | Geocoding query validation (`q`, `limit`, operators) | Reject empty, `<2` chars, `>200` chars, invalid `limit`, `$ne`/`$gt` operators with `400` | All 7 invalid cases threw `400`; valid query normalized | PASS |
| 4 | Routing payload validation | Reject out-of-range coords, identical coords, unexpected fields (`providerUrl`) with `400` | All rejected with `400 INVALID_COORDINATES` / `IDENTICAL_COORDINATES` / `INVALID_FIELDS` | PASS |
| 5 | Trip validator route spoofing guard | Reject client-supplied `routeGeometry`, `routingProvider`, `estimatedDuration` | Rejected with `400 INVALID_FIELDS` | PASS |
| 6 | OSRM unit conversions & geometry extraction | `111450 m -> 111.45 km`; `5430 s -> 91 min`; GeoJSON `LineString` validated | Exact conversions & validation passed | PASS |
| 7 | Mocked external failure fixtures (Nominatim & OSRM) | Map `429 -> 429`, `500/503/network -> 503`, `AbortError -> 504`, `NoRoute -> 422`, bad JSON -> `502` | All failure modes mapped to safe `AppError`s without raw upstream leaks | PASS |
| 8 | Live Nominatim geocoding (`Ahmedabad`, `Vadodara`, `Springfield`, no-match, cache) | Real coordinates normalized; cache hit on repeat | All assertions passed (`23.0215374, 72.5800568` & `22.2973142, 73.1942567`) | PASS |
| 9 | Live OSRM route calculation (`Ahmedabad -> Vadodara`, alternatives, cache) | Real road `distanceKm`, `durationMinutes`, GeoJSON geometry, cache hit | Returned `115.53 km`, `86 min`, `1410` points, `1` alternative (`111.85 km`, `90 min`) | PASS |
| 10 | Live MongoDB Trip persistence, route invalidation & lifecycle regression | Create Draft with route, invalidate on location edit, dispatch/complete/cancel checks | Blocked by MongoDB Atlas IP whitelist / TLS (`ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR`) from current execution IP | NOT TESTED (Blocked) |
| 11 | Postman collection execution (`postman/TransitOps-Routing.postman_collection.json`) | Execute via Postman / Newman | Collection created with status/schema assertions; not executed via Postman runner in this environment | NOT TESTED |
| 12 | Live Browser UI interaction (TripForm map, LocationSearch, TripDetailsModal) | Interactive Leaflet map, markers, route selection, tile error handling | Verified via static build + lint; live browser UI session against running backend not executed due to MongoDB Atlas IP block | NOT TESTED |

---

## 4. Defects Identified & Fixed

- **`frontend/src/components/routing/RouteMap.jsx`:** Exporting `toLeafletPoint` and `toLeafletPolyline` alongside the `RouteMap` component triggered `react-refresh/only-export-components` ESLint warnings (`--max-warnings 0`). Removed the unnecessary `export` keywords from those internal helpers; `npm --prefix frontend run lint` now passes with zero warnings.

---

## 5. External Provider Limitations & Remaining Blockers

- **Public Nominatim & OSRM Endpoints:** Demonstration servers have no production SLA and enforce rate limits; production deployments should configure self-hosted instances via `GEOCODING_BASE_URL` and `OSRM_BASE_URL`.
- **Commercial Vehicle Restrictions:** OSRM's standard `driving` profile does not account for heavy truck height, width, axle weight, hazmat restrictions, commercial permits, or live traffic conditions.
- **Process-Local Throttle & Cache:** In-memory caches and Nominatim throttling are per-Node.js-process; multi-instance deployments require a shared distributed cache/rate limiter.
- **Environment Blocker:** MongoDB Atlas rejected connections from the current host IP (`ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR` / IP whitelist), preventing live MongoDB persistence and full-stack browser verification in this session.
