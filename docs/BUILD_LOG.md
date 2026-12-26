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

## Phase 1: Candidate profile (25 to 26 Dec 2026)

Plan: `docs/plans/01-candidate-profile.md`. Decisions 16 to 24 in `docs/DECISIONS.md`.

### Built

- **Gemini adapter** (`src/adapters/llm/gemini.ts`): text, schema-constrained JSON and PDF input through Google's Interactions API. The key goes only in the `x-goog-api-key` header. 60 s timeout, two retries on 429, 5xx and network errors with backoff, none on timeouts or 4xx. Logs task, model, sizes, attempts and duration only. Outside text is fenced in data sections with a per-call random marker and a standing rule not to follow instructions inside it; output is schema-checked. Models and timeout are settings (`GEMINI_MODEL_FAST`, `GEMINI_MODEL_QUALITY`, `GEMINI_TIMEOUT_MS`). The fake stays the default; it can answer by task from a fixtures file (`FAKE_LLM_FIXTURES`, refused in production).
- **Tables** (four migrations): `resume_files`, `candidate_profiles`, `experience_entries`, `experience_highlights`, `education_entries`, `candidate_skills`, `candidate_preferences`, `candidate_preference_items`, `candidate_private_pay`, `voice_intros`.
- **Private pay**: minimum and current pay live in `candidate_private_pay`, which only `src/modules/profile/private-pay.ts` can name. It is not in the shared schema, not exported from the module, and `getPreferences` / `getConfirmedProfile` never carry it.
- **Onboarding** (`/onboarding`, `/onboarding/manual`): upload a PDF (5 MB, type checked by content) or paste text, a background job reads it into a draft, the page polls and moves on by itself, the candidate checks every section with the resume line behind each item, edits and confirms. Unreadable and failed states offer retry and typing it in. Nothing from a draft is readable elsewhere until confirmed.
- **Profile** (`/profile`, `/profile/edit`) and **Preferences** (`/preferences`).
- **Voice intro**: MediaRecorder with format detection, 20 to 60 seconds, preview, record again, save, delete with a confirm step; a plain message where the browser cannot record or the microphone is refused.
- **Files**: `/api/profile/resume/[id]` and `/api/profile/voice-intro/[id]` serve only the owner (404 for anyone else, 401 signed out, 403 for hiring members), with `Cache-Control: private, no-store`; audio supports byte ranges (206, 416).
- **Navigation**: Home, Profile and Preferences in the candidate top bar (bottom bar on a phone).
- **Seed**: Asha Sample (fictional) gets a complete confirmed profile, preferences and private pay.
- Also: `Icon`, `TextAreaField`, `SelectField` UI primitives; `src/lib/http/range.ts` and `api.ts`; `MemoryStorage` fake; the `.gitignore` rule that hid `src/adapters/storage/` from git was narrowed (review finding 1 of `docs/reviews/00-foundation.md`; the other findings were left alone as instructed).

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` all pass (counts in the phase report). `next build` succeeds.
- **Against the real Gemini service**, once, with `LIVE_LLM=1` (5 of 5 passed, 25 Dec 2026): text on the fast model (2.1 s) and the quality model (3.2 s); structured output where a data section saying "ignore your instructions" was not obeyed (2.6 s); the fictional resume as text (7.6 s, all 9 quoted lines found in the resume); the fictional resume as a PDF generated locally (17.2 s, 1,343 bytes, 2 jobs and 3 skills read); a PDF with no text reported as unreadable (2.3 s).
- **Against fakes**: everything else. The browser tests run the real worker process with the fake AI answering from `e2e/fixtures/llm.json`, local disk storage and the test database.
- Browser tests at 1440 and 375 wide: onboarding by pasted text through to a confirmed profile and saved preferences; editing preferences and profile with a reload to prove they persist; a PDF that cannot be read; recording a voice intro with Chromium's fake microphone, playing it back, range request, delete; a second candidate gets 404 and a signed-out visitor 401 for the first candidate's resume and recording. No sideways scroll on any new screen.
- Privacy tests pin that no pay figure appears in `getPreferences`, `getConfirmedProfile` or the module's exports, and a source scan fails if any file outside `private-pay.ts` names the pay table or if pay identifiers appear outside the profile module and the candidate's own screens.
- "Another user's record" tests for every route handler and server action.
- Screens looked at in screenshots at both widths: onboarding start, reading, review, preferences, profile.
- Tests were written first and seen to fail, except the server-action tests (`src/app/actions/profile.test.ts`), which were added after the actions and passed first time; the services under them were test-first.

### Left out or not verified

- The whole flow has not been run in a browser against real Gemini, only the adapter and the parsing step. Local development uses the fake AI unless `LLM_ADAPTER=gemini` is set.
- No audio transcription (`transcribeAudio` says "not supported"). Voice length is trusted from the browser within 20 to 60 seconds.
- Resume and voice intro are not shared with hiring teams; that belongs with pitches.
- Word documents, and OCR for scanned PDFs beyond what Gemini reads itself.
- The pay table is protected by code structure and tests, not by a separate database role.
- No deletion schedule for old resume files; replaced voice recordings and discarded unconfirmed resumes are removed from storage, but an earlier confirmed resume stays after a newer one is confirmed.
- The recorder was exercised in Chromium only. Safari records MP4, which the server accepts, but this was not run.
- Page-level redirects (`/profile/edit` with no profile, `/onboarding/manual` with one) sit under the Phase 0 `(candidate)/loading.tsx`, so they happen in the browser rather than as HTTP redirects. The auth redirect is in the layout and is unaffected.

### Notes for later phases

Import from `@/modules/profile` only:

- `getConfirmedProfile(userId): Promise<ConfirmedProfile | null>`: the only source of facts for matching and pitches. Items carry `origin: 'resume' | 'candidate'` and `sourceQuote`.
- `getConfirmedResumeText(userId): Promise<string | null>`
- `getPreferences(userId): Promise<Preferences>` (`isSaved`, `roleTitles`, `locations`, `isOpenToRemote`, `industries`, `fundingStages`, `companySizes`, `noticePeriodDays`); never pay.
- `getOwnPay(userId): Promise<OwnPay>`: only for serving that candidate, or for a server-side filter whose result does not reveal the figure. Never in a hiring-side response; extend the allow-list in `preferences.test.ts` deliberately if a new file must use it.
- `saveProfile(userId, input: unknown, { fromResumeFileId? })`, `savePreferences(userId, input: unknown)`, `getVoiceIntro(userId)`, `readVoiceIntro(userId, id)`, `readResumeFile(userId, id)`, `getOnboardingState(userId)`.
- Constants `FUNDING_STAGES`, `COMPANY_SIZE_BANDS`, `INDUSTRIES`, `NOTICE_PERIOD_DAYS`, `LIMITS`.
- LLM calls: `getPorts().llm.generateStructured({ task, quality?: 'fast' | 'quality', system, prompt, data, schema })`; failures are `LlmError` with a `kind`. Give each call a `task` name and add its answer to `e2e/fixtures/llm.json` for browser tests.
- New background work: register in `src/modules/<name>/jobs.ts` and import it in `src/worker/handlers.ts`. Playwright already starts the worker.
- Route handlers: `src/lib/http/api.ts` (`assertSameOrigin`, `errorResponse`, `parseId`, `readUpload`) and `fileResponse` in `range.ts`.
- Add new tables to `src/test/db.ts` and `e2e/global-setup.ts`.

## Foundation review fixes (26 Dec 2026)

Plan: `docs/plans/01a-foundation-review-fixes.md`. Findings and what was done about each: `docs/reviews/00-foundation.md`.

### Built

- **Sign-in codes** (review items 2, 3, 4): 8 digits; tied to the requesting browser; wrong guesses capped per email across codes (10 a day, then one try per code); request caps counted under per-email and per-address locks; caller address from `TRUSTED_PROXY_HOPS`; a known-device cookie that gives a returning browser its own allowance. One migration, `20261226_0100_bind_login_codes_to_browser.sql`.
- **Jobs** (5, 7): `complete`, `fail`, `heartbeat` check `locked_by`; the worker heartbeats, enforces a time limit per job kind and passes handlers an `AbortSignal`.
- **Production start-up** (6): stand-in adapters and development tools refused in production; `off` ports; a `webhook` notice adapter; the check runs from `src/instrumentation.ts` and the worker entry.
- **Storage** (8) and **migrations** (9): atomic, symlink-safe writes with `head()`; out-of-order and missing migration files stop the run.
- **Production smoke test** (10): `playwright.prod.config.ts`, `e2e-prod/`, and two steps in the CI workflow.
- **Phase 1 scan**: upload bodies capped while being read; resume and voice limits hold under simultaneous requests.

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` all pass; counts are in the report for this pass.
- Every fix has a test that was seen to fail first. Two exceptions, both tests that passed when written and are kept as guards: correct-code and wrong-guess submissions arriving together (the row lock already handled them), and temporary-file clean-up in storage.
- The production smoke test was checked against a deliberately broken policy, and carries its own check that the browser blocks an inline style, so "no violations" means something.
- The webhook notice adapter was run for real only against the receiver on this machine (`e2e-prod/notice-sink.ts`), by the production build. It has never delivered an email.
- A fresh clone of the repository type-checks, so nothing depends on an untracked file.
- Changed screens looked at in screenshots at 375 and 1440 wide: the code step, and the resume step with the AI off.

### Left out or not verified

- No email is sent to anyone yet. Production needs something at the webhook address to deliver codes (PENDING).
- The address logic has not run behind a real proxy; `TRUSTED_PROXY_HOPS` is covered by unit tests only.
- A handler that ignores its `AbortSignal` keeps running in the background after its time limit; the job is retried regardless, so handlers must stay safe to run twice.
- The CI workflow has still never run (no remote).

### Notes for later phases

- After pulling this, run `npm run db:migrate`. New migration files must be dated after every applied one, or the run stops.
- `registerJobHandler(kind, handler, { timeoutMs? })`; the handler is `(payload, { id, attempt, signal })`. `complete(id, workerId)`, `fail(id, workerId, error)`, `heartbeat(id, workerId)`.
- `requestSignInCode({ email, accountKind, ip, requestToken?, deviceToken? }) → { requestToken }`; `verifySignInCode({ email, code, requestToken, currentSessionToken? }) → { user, sessionToken, expiresAt, deviceToken }`. `clientAddress()` from `@/lib/auth` returns `string | null`.
- `readUpload(request, field, { maxBytes, tooBig })` replaces `assertBodyWithin` + `readUpload(request, field)`.
- `StoragePort.put(key, bytes, { contentType?, overwrite? })` refuses an existing key unless `overwrite`; `head(key) → { size, contentType } | null`.
- A new port adapter: add its name to the enum in `src/lib/config.ts` and a case in `src/ports/registry.ts`. Keep `off` in the enum; add the variable to `productionProblems` so `fake` stays refused in production. A feature whose port may be `off` must check `getConfig().adapters.<port>` and say so on screen (see `isResumeReadingOn` and `ResumeReadingOff`).
- Production-like test settings: `PRODUCTION_ENV` in `src/test/config.ts`. Browser tests read sign-in codes with `codeIn()` from `e2e/helpers.ts`.
- New development-only pages must check `getConfig().devToolsEnabled`.

