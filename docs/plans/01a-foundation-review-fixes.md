# Plan 01a: fix the foundation review findings

Source: `docs/reviews/00-foundation.md` (ten findings) plus a scan of Phase 1 code for the same kinds of defect. Every fix is test-first: a test that fails because of the defect, then the fix.

## Order and files

| # | Finding | Files | Tests |
|---|---|---|---|
| 1 | Storage adapter untracked | already fixed in `0b57266`; verify with `git ls-files` | none |
| 7 | Worker adds an abort listener each idle poll | `lib/jobs/worker.ts` | `worker.test.ts`: listener count stays flat |
| 8 | Storage `put` follows a symlink, not atomic | `adapters/storage/local-storage.ts` | `local-storage.test.ts`: symlink at final path, temp file + rename, content type kept |
| 9 | Migrations out of order or missing go unnoticed | `lib/db/migrate.ts` | `migrate.test.ts`: both fail loudly |
| 5 | Job ownership, heartbeat, hung handler | `lib/jobs/queue.ts`, `worker.ts`, `modules/profile/jobs.ts` | `queue.test.ts`, `worker.test.ts`, resume job still runs |
| 2, 3, 4 | Sign-in codes: guessing, rate-limit races, lockout by strangers | `lib/auth/codes.ts`, `service.ts`, `client-address.ts`, `index.ts`, `cookies.ts`, `actions/auth.ts`, sign-in form, one migration | `service.test.ts` (caps, concurrency, third-party cases), `client-address.test.ts`, e2e |
| 6 | Production starts with development adapters | `lib/config.ts`, `ports/registry.ts`, `adapters/notify/webhook.ts`, `adapters/off.ts`, `instrumentation.ts`, worker entry, dev mailbox, onboarding | `config.test.ts`, `registry.test.ts`, `webhook.test.ts` |
| 10 | No production-mode browser test | `playwright.prod.config.ts`, `e2e-prod/`, CI workflow | the smoke itself; concurrency tests live with 2 to 4 |
| scan | Phase 1 code | as found | one failing test per defect |

## Design notes

**Sign-in codes (2, 3, 4), designed together.**
- Code: 8 digits, shown and accepted as two groups of four.
- A code is tied to the browser that asked for it (a random token in an httpOnly cookie; only its hash is stored). A guess is checked only against the code that same browser requested, so a stranger's wrong guesses can never use up or kill the real person's code, and a new request from elsewhere no longer cancels it.
- Per email, across codes: 10 wrong guesses in 24 hours. After that, for the rest of the window, every code for that email allows one try instead of five. Sign-in is slowed for a guesser, never switched off for the owner.
- Requests: 5 codes per email per 15 minutes from browsers that have not signed in as that email before, at most 3 of them from one network address. A browser that has signed in as that email before has its own allowance of 5, which strangers cannot use up.
- Counting and inserting happen in one transaction under `pg_advisory_xact_lock` per email (and per address).
- Client address: `TRUSTED_PROXY_HOPS` (default 0). With 0 the forwarded header is ignored and no per-address limit applies; with N the address is the Nth entry from the right. There is no shared "unknown" bucket. IPv6 is bucketed by /64.

**Jobs (5).** `complete`, `fail` and the new `heartbeat` all require `locked_by = workerId`. The worker heartbeats while a handler runs and gives each kind a time limit; a handler that exceeds it is failed and the worker moves on. Handlers receive an `AbortSignal`.

**Production adapters (6).** In production: `dev` and `fake` adapters are refused at start; ports with no real adapter yet default to `off`, which throws on use; notices need a real adapter (`webhook` is added); `DEV_TOOLS=1` is the opt-in for `/dev/mailbox` and is refused in production. Start-up check runs from `instrumentation.ts` and the worker entry.
