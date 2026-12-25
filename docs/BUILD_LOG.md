# Build log

One entry per phase: what was built, what was verified and how, what was left out.

## Phase 0: Foundation (25 Dec 2026)

Plan: `docs/plans/00-foundation.md`.

### Built

- **Scaffold** in `app/`: Next.js 16.5 (App Router), React 19, TypeScript strict, ESLint, Prettier, Vitest, Playwright (Chromium). Scripts: `dev` (port 3100), `build`, `start`, `lint`, `typecheck`, `test`, `test:e2e`, `db:migrate`, `db:seed`, `worker`.
- **Config** (`src/lib/config.ts`): Zod-validated, reads the root `.env`, then `app/.env.local`, then the environment. Errors name the variable, never its value. `AUTH_SECRET` is required in production.
- **Database**: five hand-written SQL migrations (`companies`, `users`, `login_codes`, `sessions`, `jobs`, `audit_logs`, `dev_mail`), a migration runner with checksums and a `schema_migrations` table, Drizzle table definitions. Ids start at 100, enums are `CHECK` constraints, nothing is hard-deleted by application code.
- **Logger, errors, audit**: JSON logger that redacts secret-looking keys, message bodies, email addresses and known secret values; typed `AppError`; `recordAudit()` that refuses codes, tokens and message content.
- **Job queue** (`src/lib/jobs`): `enqueue`, `claim` (`FOR UPDATE SKIP LOCKED`), `complete`, `fail` with 30 s doubling backoff capped at an hour, `dead` after the attempt limit, takeover of locks older than 15 minutes; worker loop and `npm run worker`.
- **Auth**: emailed 6-digit code (HMAC-hashed, 10 minutes, 5 tries, 5 per email and 20 per address in 15 minutes), sessions in Postgres (random token, SHA-256 at rest, httpOnly, SameSite=Lax, Secure and `__Host-` in production, replaced on sign-in, revoked on sign-out), `getCurrentUser`, `requireUser`, `requireRole`, `requirePageUser`. Two account kinds; a hiring member has an optional company and an unverified flag for the later work-email check.
- **Ports and adapters**: interfaces for `LlmPort`, `JobFeedPort`, `MailPort`, `EmailFinderPort`, `PaymentsPort`, `StoragePort`, `NotifyPort`; a registry driven by config; working `DevMailboxNotify` (rows in `dev_mail`) and `LocalStorage` (path-traversal and symlink safe); in-memory fakes for the rest.
- **Screens**, styled from the demo's tokens: sign-in (two steps), candidate home and hiring home (empty states only, no links to sections that do not exist), `/dev/mailbox` (development only), not-found and error screens, top bar with sign-out.
- **Security headers** from `src/proxy.ts`: a nonce-based Content-Security-Policy with `frame-ancestors 'none'`, `nosniff`, referrer policy, HSTS in production. Server actions validate input with Zod. No personal data in any URL.
- **Seed** (`npm run db:seed`): four fictional users and one fictional company, all on `.example` domains. `.github/workflows/ci.yml`, the `kaam-app` entry in `.claude/launch.json`, and the root `README.md`.

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test` (Vitest, including database tests against `kaam_test`) and `npm run test:e2e` (Playwright at 1440 and 375 wide) all pass. Counts are in the phase report.
- Each test was written and seen to fail before its code existed.
- Job queue: ten simultaneous claims on five jobs each get a different job; a row locked by another transaction is skipped, not waited on.
- Sign-in through the real UI: code read from `/dev/mailbox`, lands on `/home`, cookie is httpOnly and SameSite=Lax, a candidate opening `/hiring` is sent back to `/home`, sign-out ends the session.
- Production build (`next build`, `next start`): `/dev/mailbox` returns 404, `/home` returns a real 307 to `/sign-in`, the sign-in form works under the strict policy with no console errors, fonts load.
- Screens looked at in screenshots at 1440 and 375 wide: sign-in, sign-in error, code step, dev mailbox, both homes, not-found. No sideways scroll (asserted in the Playwright specs).

### Left out or not verified

- No real email is sent. Sign-in codes go only to the development mailbox, so sign-in works only where `/dev/mailbox` is reachable. A sending service is on the pending list.
- Gemini, Gmail, job-feed and email-finder adapters: interfaces and fakes only.
- Work-email verification and attaching a hiring member to a company: modelled in the schema, no flow.
- The CI workflow has never run (there is no remote).
- The address used for rate limiting is taken from `X-Forwarded-For`; behind no proxy a caller can set it. The per-email limit still holds.
- Expired codes and sessions are not cleaned up; rows accumulate. A later phase can add a job.

### Notes for later phases

- Do not add a `loading.tsx` above a layout or page that redirects or calls `notFound()`: once the loading state has been sent, the status is fixed at 200 and the redirect happens in the browser instead. The two signed-in route groups have their own `loading.tsx` below their auth check.
- Inline `style` attributes are blocked by the Content-Security-Policy in production. Use CSS modules.
- Top bar: add section links in `src/components/shell/TopBar.tsx` only when the section exists.
