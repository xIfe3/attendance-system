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
