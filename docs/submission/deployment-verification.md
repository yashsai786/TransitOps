# TransitOps — Deployment & GitHub Verification

## 1. Deployed URLs
- **Frontend (Vercel):** `https://saitransitops.vercel.app` (also `https://transit-ops-bo95.vercel.app`)
- **Backend API (Vercel):** `https://transit-ops-snowy.vercel.app`
- **Health Endpoint:** `https://transit-ops-snowy.vercel.app/api/health`
- **GitHub Repository:** `https://github.com/yashsai786/TransitOps`

## 2. Deployment Configuration Verified
- `frontend/vercel.json`: SPA fallback rewrite (`/* -> /index.html`) configured for direct route refreshes.
- `backend/src/config/db.js` & `backend/src/app.js`: Serverless-safe cached MongoDB connection + `/api` pre-connect middleware.
- `backend/src/app.js`: CORS configured with `CORS_ORIGIN`, `Idempotency-Key` in `allowedHeaders`, and `Content-Disposition` in `exposedHeaders`.
- `backend/src/controllers/{dashboardController,reportController,tripController}.js`: Resolved user permissions via `getUserPermissions(req.user)`.

## 3. Local vs. Production Verification
- **Local Verification:** `npm --prefix frontend run lint` (`0` errors/warnings), `npm --prefix frontend run build` (`1778` modules), `node --check` on backend files, and offline unit suites (`5/5` dashboard, `6/6` reports/CSV) all passed. Local live MongoDB Atlas connection was blocked from the current campus/host IP (`SSL alert number 80`).
- **Production Verification (User-Observed):** Driver onboarding, Vehicle creation, Trip creation/dispatch/completion, Fuel log creation, and Dashboard operational alerts & recent activity verified on `https://saitransitops.vercel.app`.

## 4. Remaining Manual Tasks
1. Render `.mmd` files in `docs/diagrams/` to `.svg`/`.png` if required by faculty.
2. Capture and insert screenshots into `docs/submission/project-report.md` and export to PDF.
3. Fill in enrollment numbers, faculty name, institution name, and submission date on the Cover Page of `docs/submission/project-report.md`.
4. Commit and push the final documentation files when ready.
