# AGENTS.md

Instructions for AI coding agents (Claude Code, Copilot, Codex, Cursor) working in this repo.
Read this file fully before writing code. When this file and your assumptions disagree, this file wins. When this file is silent, check `docs/`. If `docs/` is silent, ask instead of inventing.

## What we are building

An attendance system for a university (Godfrey Okoye University). It is a group competition project judged by **live demo**.

- Lecturers open a class session and display a **rotating QR code**.
- Students scan it with their phones. It works **offline**: the scan is queued on the phone and synced when the network returns.
- The server validates scans cryptographically, enforces one record per student per session, flags suspicious patterns, and produces attendance reports.

Constraints that drive every decision: **unreliable network, students use smartphones, two developers, two-week build, demo-judged.** A tight, working, reliable core flow beats a large feature list.

## Source of truth (read these, do not contradict them)

| File                           | Contains                                                    |
| ------------------------------ | ----------------------------------------------------------- |
| `docs/schema.dbml`             | Database schema                                             |
| `docs/api-contract.md`         | Endpoints, roles, QR token spec, sync rules, flagging rules |
| `packages/shared/src/types.ts` | Request/response types shared by api and web                |
| `docs/flows/scan-sync.md`      | Offline scan to sync sequence and edge-case decisions       |

If a change requires deviating from these, stop and say so. Update the doc in the same change if the deviation is approved.

## Architecture

```
Lecturer PWA                         Student PWA
 open session                         login (device-bound)
 rotating QR (every 10s)  ──scan──▶   camera scan
 live count (SSE)                     IndexedDB queue ──┐
        │                                               │ sync when online
        ▼                                               ▼
              NestJS API  (REST + SSE)
        auth/RBAC · sessions · attendance · reports
                         │
                    PostgreSQL
```

Modular monolith. No microservices, no Redis, no message queues.

## Monorepo layout

```
apps/web          Next.js (App Router, Tailwind, shadcn/ui), the PWA for both roles
apps/api          NestJS REST API, port 4000, prefix /api/v1
packages/shared   Types and pure logic (token.ts), built with tsup (CJS + ESM)
docs/             Schema, contract, flow diagrams
```

Stack: TypeScript (strict), pnpm workspaces, Turborepo, PostgreSQL 16 (Docker), Drizzle ORM, Dexie (IndexedDB), serwist (service worker), html5-qrcode or BarcodeDetector with fallback, Vitest.

## Domain rules (never violate)

1. **The server never trusts the phone's clock.** Scan time comes from the QR token's time window, verified by HMAC.
2. **QR token:** `token = sessionId.window.sig`, where `window = floor(unixSeconds / windowSeconds)` (default 10s) and `sig = base64url(HMAC_SHA256(secret, sessionId|window))`. Verify with `crypto.timingSafeEqual`. Full spec in `docs/api-contract.md`.
3. **Token logic lives only in `packages/shared`.** The lecturer's browser generates tokens locally and the API verifies them with the same code. Never reimplement it in an app.
4. **Per-session `secret` is returned only in the "open session" response to the owning lecturer.** It must never appear in any student-facing response, log line, or error message.
5. **Sync is idempotent.** Insert with `ON CONFLICT (session_id, student_id) DO NOTHING` and return `accepted` (with `duplicate: true`) either way. A unique-violation must never surface as a 500.
6. **Batch sync items are independent.** One bad item never fails the batch. HTTP 200 with per-item results.
7. **Late sync is valid.** A scan is accepted if its token window falls inside `[opens_at - grace, closes_at + grace]` (grace = one window), regardless of when it syncs.
8. **Suspicious activity is flagged, not auto-rejected.** Flagged records are accepted and shown to the lecturer.
9. **GPS is never used to reject.** Out of scope.
10. **Every manual override, device approval, or record deletion writes to `audit_log`.**

## Decisions already made (do not reopen without asking)

- Students log in with matric number, staff with email.
- One lecturer per course.
- A student's first registered device is auto-approved. Later devices need approval.
- Device fingerprint is a client-generated UUID persisted locally. It is a weak binding by design.
- Offline-first PWA, not native apps.

## Out of scope (do not build, do not suggest adding)

Face recognition, GPS geofencing, push notifications, timetable integration, native mobile apps, multi-tenancy, payment of any kind.

## Build order

Work in this order. Finish and test each phase before the next.

1. **`packages/shared`:** `token.ts` (generate, parse, verify) with Vitest tests: valid, tampered signature, wrong secret, one window of grace, far outside window.
2. **Database:** Drizzle schema from `docs/schema.dbml`, migrations, seed script (3 courses, 60 students, 2 lecturers, 1 admin).
3. **API core:** env validation, auth (JWT, role guards), courses, enrollment CSV import, session open/close.
4. **Sync endpoint:** `POST /attendance/sync` with all rejection reasons, idempotency, device checks. Integration tests for: valid scan, duplicate, retry after lost response, expired token, not enrolled, wrong device.
5. **Web shell:** PWA manifest, service worker, login, role-based routing.
6. **Core demo flow:** lecturer session screen (large QR, live count, online/offline indicator), student scanner, Dexie queue, background sync. **End-to-end target: scan in airplane mode, reconnect, record appears in the DB and on the lecturer's live count.**
7. **Secondary:** flagging logic, manual override, reports, at-risk list, CSV export.
8. **Demo polish:** realistic seed data, error states, loading states.

## Code conventions

- TypeScript strict. No `any` without a comment explaining why.
- Types for API payloads are imported from `@app/shared`. Never redeclare them in an app.
- NestJS: feature modules (`auth`, `courses`, `sessions`, `attendance`, `devices`, `reports`), controllers stay thin, logic in services, DTO validation derived from shared types, consistent error shape from the contract.
- Database access only through Drizzle in service/repository layers. No raw SQL in controllers.
- Keep functions small and pure where possible. Prefer boring and readable over clever.
- Next.js: server components by default, client components only where browser APIs are needed (camera, IndexedDB, service worker).
- Tests for security-relevant and sync logic are required. UI snapshot tests are not.
- Environment variables are validated at startup. Never commit `.env`. Update `.env.example` when adding variables.

## Developer-owned code

The developer writes `packages/shared/src/token.ts` personally. Review it, suggest fixes, write tests for it, but do not rewrite it unless explicitly asked.

## Working agreements for agents

- Make the smallest change that satisfies the task. Do not refactor unrelated code.
- Before adding a dependency, state why and what it replaces. Prefer what is already in the stack.
- Run `pnpm test` and `pnpm build` before declaring a task done.
- Do not invent endpoints, fields, or tables. If something is missing from the contract or schema, say so and propose the change.
- When a decision is genuinely ambiguous, ask one specific question rather than guessing.
- Be honest about limits. If an implementation is a demo-grade compromise (for example the device fingerprint), say so in a code comment.
