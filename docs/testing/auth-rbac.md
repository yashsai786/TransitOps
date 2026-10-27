# TransitOps — Authentication & RBAC Verification Report

## 1. Environment & Dependency Verification

| Check | Expected | Actual Result | Status |
|---|---|---|---|
| Backend declared dependencies (`bcryptjs`, `jsonwebtoken`) | Installed in `backend/node_modules` | Installed via `npm --prefix backend install` (14 packages added) | PASS |
| Backend `.env` configuration | `PORT`, `NODE_ENV`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `ADMIN_PROVISION_SECRET` | All base keys present; `ADMIN_PROVISION_SECRET` not configured in `backend/.env` (provisioning stays safely disabled until set) | PASS (with note) |
| Live MongoDB Atlas connection (`backend/.env`) | Connect to Atlas cluster | Failed from current network IP (`IP whitelist / SSL alert number 80`); server reported `503 degraded` cleanly | FAIL (Network/Atlas Whitelist) |
| Isolated local MongoDB test instance (`mongod` 7.0.12) | Ephemeral test DB for HTTP integration verification | Connected at `127.0.0.1:27099` (`transitops_auth_test`) and cleaned up after run | PASS |
| Frontend ESLint (`npm run lint:frontend`) | 0 errors, 0 warnings | Exited `0` with 0 errors and 0 warnings | PASS |
| Frontend Vite build (`npm run build:frontend`) | Clean production bundle | Exited `0`, transformed 1684 modules in `9.28s` | PASS |
| Vite dev proxy (`/api/health` via port `5173`) | Proxies `/api` to Express (`5000`) | Returned `200 OK` with `database.connected: true` | PASS |

---

## 2. Security Defects Found & Fixed During Audit

1. **Removed Insecure Hardcoded `JWT_SECRET` Fallback** (`backend/src/middleware/authMiddleware.js`, `backend/src/controllers/authController.js`):
   - Previously fell back to a hardcoded string (`'transitops_jwt_secret_key_change_in_production'`) when `JWT_SECRET` was missing.
   - Updated to require `process.env.JWT_SECRET` explicitly and return HTTP `500 SERVER_CONFIG_ERROR` if unconfigured.
2. **Removed Unsafe Empty-Permissions Fallback** (`backend/src/middleware/rbacMiddleware.js`):
   - Previously `getUserPermissions` fell back to `ROLE_DEFINITIONS[roleName].permissions` when a populated `Role` document had `permissions: []`, which could silently grant default permissions to a restricted role.
   - Updated to return `user.role.permissions` strictly from the populated `Role` document (preserving `[]` when empty) and `[]` when `user.role` is missing/invalid.
3. **Hardened Initial Admin Provisioning** (`backend/src/services/roleService.js`, `backend/src/controllers/authController.js`):
   - Previously `provisionFleetManager` could be invoked repeatedly to create additional `fleet_manager` accounts or elevate existing users, and compared secrets using `!==`.
   - Updated to reject repeated invocations with HTTP `409 ALREADY_PROVISIONED` once a `fleet_manager` user exists, reject existing emails with `409`, and compare `ADMIN_PROVISION_SECRET` using `crypto.timingSafeEqual`.
4. **Aligned Auto-Initialized `dispatcher` Role Permissions** (`backend/src/controllers/authController.js`):
   - Aligned fallback role creation in `register` to use `ROLE_DEFINITIONS[ROLES.DISPATCHER]` from `backend/src/config/roles.js`.
   - Updated `login` to return HTTP `403 ROLE_NOT_ASSIGNED` if a user's `role` reference is missing rather than defaulting to `'dispatcher'`.

---

## 3. Backend Authentication Verification (Executed via Node HTTP Suite)

Executed against live Express app (`backend/src/app.js`) backed by isolated `mongod` 7.0.12 (`transitops_auth_test`).

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `SYS-01` | `GET /api/health` with connected DB | `200 OK`, `status: operational`, `database.connected: true` | `200 OK`, `operational` | PASS |
| `AUTH-01` | `POST /api/auth/register` with `role: "fleet_manager"` tampering in body | `201 Created`, email lowercased, bcrypt hash stored, `role: "dispatcher"`, `passwordHash` omitted | `201`, `role: dispatcher`, bcrypt hash verified, `passwordHash` omitted | PASS |
| `AUTH-02` | `POST /api/auth/register` with duplicate email | `409 Conflict` (`EMAIL_ALREADY_EXISTS`) | `409 EMAIL_ALREADY_EXISTS` | PASS |
| `AUTH-03` | `POST /api/auth/register` with invalid email format | `400 Bad Request` (`VALIDATION_ERROR`) | `400 VALIDATION_ERROR` | PASS |
| `AUTH-04` | `POST /api/auth/register` with missing required fields | `400 Bad Request` (`VALIDATION_ERROR`) | `400 VALIDATION_ERROR` | PASS |
| `AUTH-05` | `POST /api/auth/register` with password `< 6` chars | `400 Bad Request` (`VALIDATION_ERROR`) | `400 VALIDATION_ERROR` | PASS |
| `AUTH-06` | `POST /api/auth/login` with valid credentials (mixed-case email) | `200 OK` with JWT and sanitized user object | `200`, `role: dispatcher`, no `passwordHash` | PASS |
| `AUTH-07` | `POST /api/auth/login` with wrong password vs nonexistent email | Both return identical `401 INVALID_CREDENTIALS` | Both returned `401` with identical message | PASS |
| `AUTH-08` | `GET /api/auth/me` with valid, missing, invalid, and expired JWT | `200`, `401`, `401 INVALID_TOKEN`, `401 TOKEN_EXPIRED` | `ok=200`, `missing=401`, `invalid=401`, `expired=401` | PASS |
| `AUTH-09` | Inactive account (`isActive: false`) on `POST /login` and `GET /me` | `403 ACCOUNT_DEACTIVATED` on both | `login=403`, `me=403` | PASS |
| `AUTH-10` | `POST /api/auth/logout` | `200 OK` with stateless client-discard message | `200 OK` | PASS |

---

## 4. Backend RBAC Verification (Executed via Node HTTP Suite)

| ID | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `RBAC-01` | `initializeRoles()` idempotency (run twice) | Exactly 4 roles (`fleet_manager`, `dispatcher`, `safety_officer`, `financial_analyst`) | 4 roles after 2 runs | PASS |
| `RBAC-02` | `POST /api/auth/provision-admin` initial vs repeat call | Initial `201` creates `fleet_manager`; repeat call returns `409 ALREADY_PROVISIONED` | `first=201`, `repeat=409` | PASS |
| `RBAC-03` | Unauthenticated `GET /api/auth/manager-only` | `401 UNAUTHORIZED` (auth runs before RBAC) | `401 UNAUTHORIZED` | PASS |
| `RBAC-04` | `dispatcher` access + query-param tampering (`?role=fleet_manager`) | `200` on `/roles`, `/permissions`, `/dispatcher-access`; `403` on `/manager-only` and tampered query | `dispAccess=200`, `dispMgr=403`, `tamper=403` | PASS |
| `RBAC-05` | `safety_officer` permissions & restricted routes | `200 /permissions` (`drivers:safety:read`); `403` on `/dispatcher-access` & `/manager-only` | `disp=403`, `mgr=403` | PASS |
| `RBAC-06` | `financial_analyst` permissions & restricted routes | `200 /permissions` (`finance:read`); `403` on `/dispatcher-access` & `/manager-only` | `disp=403`, `mgr=403` | PASS |
| `RBAC-07` | `fleet_manager` permissions & protected routes | `200` on `/permissions`, `/manager-only`, `/dispatcher-access` | `mgrOnly=200`, `mgrDisp=200` | PASS |
| `RBAC-08` | Empty `Role.permissions: []` handling | `0` permissions returned; `403` on `/dispatcher-access` (no fallback leak) | `perms=0`, `access=403` | PASS |

---

## 5. Frontend Auth, RBAC & Postman Runner Status

| ID | Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `UI-01` | Unauthenticated redirect from `/` to `/login`, login/register form validation, invalid login error | Redirects to `/login`, validates fields, handles errors | Blocked: Chrome DevTools remote debugging not active (`DevToolsActivePort` missing) | NOT TESTED |
| `UI-02` | Registration, session restoration on refresh, invalid stored token cleanup, transient network failure recovery | Restores valid JWT, clears 401 token, keeps token on network outage | Blocked: Chrome DevTools remote debugging not active | NOT TESTED |
| `UI-03` | Protected routes, `AccessDeniedPage`, permission-filtered `Navbar`, `PermissionGuard` actions, 403 session preservation, profile dropdown & logout | Enforces frontend guards and profile dropdown actions | Blocked: Chrome DevTools remote debugging not active | NOT TESTED |
| `PM-01` | Postman collection execution (`postman/TransitOps-Auth-RBAC.postman_collection.json`) | All collection assertions pass in Postman / Newman | Collection created and ready; not executed via Postman GUI / Newman CLI in this session | NOT TESTED |

---

## 6. Remaining Blockers

1. **MongoDB Atlas IP Whitelist:** Current machine IP is blocked by the Atlas cluster firewall (`SSL alert number 80`). Add the current IP in MongoDB Atlas Network Access before running against Atlas directly.
2. **`ADMIN_PROVISION_SECRET`:** Not yet configured in `backend/.env` (`POST /api/auth/provision-admin` remains disabled until set).
3. **Browser E2E & Postman Runner:** Enable Chrome remote debugging (or test manually in a browser) and import `postman/TransitOps-Auth-RBAC.postman_collection.json` into Postman to execute `UI-01`–`UI-03` and `PM-01`.
