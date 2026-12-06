# Implementation Progress

## 2026-11-30

- Restored the pnpm workspace dependencies after the baseline could not resolve shared-package tools.
- Confirmed the baseline `pnpm build` passes for `@app/shared`, `api`, and `web`.
- Confirmed the baseline `pnpm test` has no shared-package test files and therefore does not pass until tests are added.
- Started build phase 1 in `packages/shared`: added the QR token implementation and Vitest coverage.
- Added `generateToken`, `generateQrToken`, `parseToken`, and `verifyToken` to `packages/shared/src/token.ts`.
- Added 7 Vitest cases covering valid tokens, tampering, wrong secrets, malformed input, grace-period boundaries, and far-outside-window rejection.
- Verified `@app/shared` tests pass (7/7) and the shared CJS, ESM, and declaration build passes.
- Completed repository-wide validation: `pnpm test` passes for the shared package and API, and `pnpm build` passes for shared, API, and web.
- Started build phase 2: added Drizzle/PostgreSQL configuration and the database schema from `docs/schema.dbml`.
- Generated the initial SQL migration and aligned `window_seconds` to the confirmed 10-second contract default.
- Added migration and seed scripts plus `.env.example`; corrected app workspace references to `@app/shared`.
- Verified PostgreSQL 16: migration applied, and seeded data contains 3 courses, 60 students, 2 lecturers, 1 admin, and 60 enrollments.
- Started build phase 3: added environment validation, JWT login and role guards, courses, enrollment CSV import, and session open/close endpoints.
- Added the consistent contract error filter and moved PostgreSQL host access to port 5433 to avoid an occupied 5432 listener.
- Live smoke-tested lecturer login, `/auth/me`, owned course listing, session opening, and session closing against PostgreSQL.
- Started build phase 4: added attendance sync and device registration modules.
- Added optional `attendance_records.ip_address` storage and updated the DBML and migration.
- Added shared split helpers for token-signature verification and session-window validation.
- Live smoke-tested valid and duplicate QR sync; added focused API tests for independent batches and the 50-item limit.
- Corrected sync edge behavior: draft sessions reject with `SESSION_NOT_OPEN`, while valid late scans in closed sessions remain acceptable within the contract grace window.
- Fixed the shared `ParsedToken` declaration and reran final validation: 8 shared token tests and 3 API tests pass, and the full monorepo build passes.
- Started build phase 5: completed the web shell with student/staff sign-in, role-protected student and lecturer dashboards, responsive styling, and light/dark theme tokens.
- Added the PWA manifest, Serwist service worker, offline document fallback, and cached sign-in identity so a previously authenticated user can reopen the shell without a network connection.
- Configured API CORS for the web origin through `WEB_ORIGIN` and added the web API-base URL example in `apps/web/.env.example`.
- Confirmed the login screen renders at desktop and mobile viewport sizes, and the generated `/serwist/sw.js` route responds with HTTP 200.
- Validation passed: `pnpm test`, `pnpm build`, and `pnpm --filter web lint`.

## 2026-12-03

- Updated the web app branding to use the official Godfrey Okoye University logo with an adjacent Attendance label on login, dashboards, loading, and offline screens.
- Matched the primary app theme to the marketing site's navy (`#113791`) and green (`#3db166`) palette while keeping semantic offline/error colors distinct.
- Updated the browser/PWA theme colors and generated square install icons from the university seal for supported device sizes.
- Verified the login branding in desktop and mobile layouts, checked both light and dark appearances, and confirmed the logo, icons, and manifest return successfully.
- Re-ran `pnpm build`, `pnpm test`, and `pnpm --filter web lint`; all passed.
- Added the university's campus entrance image from its marketing site as the sign-in panel background, compressed locally to WebP and layered under a navy readability overlay.
- Verified the sign-in photo panel at desktop size and confirmed it is hidden on mobile while the GOU Attendance brand remains visible.
- Final validation passed: `pnpm test`, `pnpm build`, `pnpm --filter web lint`, and `git diff --check`.

## 2026-12-04

- Completed the core attendance demo flow: lecturers can open and close a session, display a rotating QR generated with shared token logic, and follow live attendance updates.
- Added the session live-event endpoint with lecturer ownership checks, initial attendance count, heartbeat comments, and scan/count/closed events.
- Added student camera scanning, device registration, owner-scoped IndexedDB check-in queueing, batch sync, and Background Sync with an online-event fallback.
- Smoke-tested live attendance updates and offline queue recovery: an accepted scan appeared in the lecturer's live count, and a queued scan synced after reconnection and cleared from the queue.
- Closed the two smoke-test sessions through the API; their test attendance records were retained.
- Added an explicit camera-opening state while browser permission is being requested. Camera hardware scanning could not be verified in this browser environment because the permission request did not complete.
- Validation passed: `pnpm test` (8 shared and 8 API tests), `pnpm build`, `pnpm --filter web lint`, and `git diff --check`.

## Phases 7–8

- Added flagged-scan reason coverage, lecturer attendance-record review, manual attendance corrections and audited deletion, student attendance history, course reports, and CSV export.
- Made manual attendance and deletion audit writes transactional; reports use completed sessions and CSV values are quoted and protected against spreadsheet formulas.
- Updated demo seed data with realistic student names and added loading, error, and empty states to the reporting and attendance-history screens.
- API smoke checks passed for manual marks, record listing, reports, CSV download, student history, audited deletion, lecturer ownership, and invalid report queries.
- Validation passed: `pnpm test` (8 shared and 16 API tests), `pnpm build`, `pnpm --filter web lint`, `pnpm --filter api lint`, and `git diff --check`.
- The new nullable-device migration was generated. The local database already had the schema but no Drizzle migration ledger, so replaying the full migration history against that database attempted to recreate an existing enum; the migration change was applied directly for local smoke testing. A clean migration replay against a fresh database remains unverified.
- Camera permission was not granted in the browser test environment, so physical camera scanning still needs an on-device check.

## 2026-12-06

- Added production Dockerfiles for the API and standalone Next.js web app, plus a Dokploy Compose stack with a private PostgreSQL service, persistent storage, health checks, and startup migrations.
- Added Dokploy deployment instructions for domain routing, environment secrets, and one-time demo seeding. Made the seed password configurable for deployments while retaining the local demo default.
- Verified the Compose file parses with the required environment variables, and `pnpm test`, `pnpm build`, and web lint pass.
- Built both production images and smoke-tested the Compose stack with a fresh PostgreSQL volume. The TCP-based database health check waited until PostgreSQL accepted connections; API migrations completed before startup.
- Confirmed PostgreSQL, API, and web all reported healthy, and the API and web returned HTTP 200 from inside the Compose network. Removed the isolated smoke-test stack after verification.
- Dokploy deployment still requires the user's Contabo server, DNS domains, and Dokploy environment variables.
