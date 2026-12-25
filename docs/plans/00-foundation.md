# Phase 0: Foundation

Goal: a running Next.js app in `app/` with sign-in, sessions, a job queue, ports and adapters, the demo's look, and both home screens showing honest empty states. Everything later phases need to build on, and nothing they would have to tear out.

## Decisions fixed here

- Next.js 16 App Router, React 19, TypeScript strict, Zod 4, Drizzle ORM over `pg`.
- Migrations are hand-written SQL in `app/drizzle/`, named `YYYYMMDD_HHMM_description.sql`, run by `scripts/migrate.ts`, recorded in `schema_migrations`. Each file inserts its own version row.
- Integer ids starting at 100, `created_at` / `updated_at` on mutable tables, `CHECK` constraints instead of database enums, no hard deletes in application code (sessions are revoked, codes are consumed).
- URLs: `/sign-in`, `/home` (candidate), `/hiring` (hiring member), `/dev/mailbox` (development only). `/` sends you to the right one.
- The Content-Security-Policy uses a per-request nonce set in `src/proxy.ts`.
- Tests run against `kaam_test`. Playwright starts its own dev server on port 3110 against `kaam_test`, so it never touches `kaam_dev`.

## Tasks (each: test first, watch it fail, implement, commit)

| # | Task | Files | Tests |
|---|---|---|---|
| 1 | Scaffold and tooling | `package.json`, `tsconfig.json`, `eslint.config.mjs`, `.prettierrc`, `vitest.config.ts`, `playwright.config.ts`, `next.config.ts` | lint, typecheck run clean |
| 2 | Config | `src/lib/config.ts`, `.env.example` | `config.test.ts`: defaults, validation errors, production requires `AUTH_SECRET`, root `.env` then `.env.local` precedence, secret never in error text |
| 3 | Errors and logger | `src/lib/errors.ts`, `src/lib/logger.ts` | `logger.test.ts`: redacts secret keys, message bodies, emails, known secret values; `errors.test.ts` |
| 4 | Database | `drizzle/*.sql`, `scripts/migrate.ts`, `src/lib/db/{index,schema,migrate}.ts`, `src/test/db.ts` | `migrate.test.ts`: applies once, is repeatable |
| 5 | Job queue and worker | `src/lib/jobs/{queue,worker}.ts`, `src/worker/main.ts` | `queue.test.ts`: enqueue, claim order, two claimers never share a job, future jobs wait, retry with backoff, dead after max attempts, stale lock reclaimed; `worker.test.ts` |
| 6 | Audit log | `src/lib/audit.ts` | `audit.test.ts` |
| 7 | Ports, adapters, registry | `src/ports/*.ts`, `src/adapters/**`, `src/ports/registry.ts` | `local-storage.test.ts` (path safety), `dev-mailbox.test.ts`, `registry.test.ts` |
| 8 | Auth | `src/lib/auth/{codes,sessions,service,rate-limit,cookies,guards}.ts` | `codes.test.ts` (hash, expiry, attempts), `sessions.test.ts` (create, read, expiry, revoke, rotation), `service.test.ts` (request and verify, rate limits per email and per address, account creation by kind), `guards.test.ts` |
| 9 | Styles and UI primitives | `src/styles/{tokens,base}.css`, `src/components/ui/*` | `ui.test.tsx`: renders to static markup |
| 10 | Routes and shell | `src/app/**`, `src/proxy.ts`, `src/components/shell/TopBar.tsx` | `security-headers.test.ts`; Playwright `sign-in.spec.ts`, `guard.spec.ts` at 375 and 1440 |
| 11 | Seed, CI, launch entry, README, build log | `scripts/seed.ts`, `.github/workflows/ci.yml`, `.claude/launch.json`, `README.md`, `docs/BUILD_LOG.md` | seed runs twice without duplicates |

## Interfaces later phases rely on

- `getConfig(): Config` from `@/lib/config`
- `getDb(): Db`, `getPool(): Pool`, `closeDb()` from `@/lib/db`; tables from `@/lib/db/schema`
- `getCurrentUser()`, `requireUser()`, `requireRole(kind)`, `requirePageUser(kind?)` from `@/lib/auth`
- `getPorts(): Ports` from `@/ports/registry`
- `enqueue`, `claim`, `complete`, `fail` from `@/lib/jobs/queue`; `registerJobHandler` from `@/lib/jobs/worker`
- `recordAudit(entry)` from `@/lib/audit`
- `Button`, `Card`, `CardHeader`, `Field`, `EmptyState`, `ToastProvider`, `useToast`, `Avatar`, `Badge` from `@/components/ui`

## Left for later phases

Gemini, Gmail and job-feed adapters; work-email verification; any navigation beyond the brand and sign-out.
