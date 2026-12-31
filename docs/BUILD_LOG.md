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
- **Seed** (`npm run db:seed`): four fictional users and one fictional company, all on `.example` domains. `.github/workflows/ci.yml`, the `rolish-app` entry in `.claude/launch.json`, and the root `README.md`.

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

## Phase 2: Roles and matches (26 Dec 2026)

Plan: `docs/plans/02-roles-and-matches.md`.

### Built

- **Job-board readers** (`app/src/adapters/job-feed/`): Greenhouse, Lever and Ashby public feeds behind `JobFeedPort`. Each response is checked with Zod posting by posting (a bad posting is left out and counted), HTML is reduced to plain text keeping paragraphs and bullets, 20 s timeout, two retries, boards read one after another with a pause, and a User-Agent with no personal details. `JOB_FEED_ADAPTER` is `fake` (default), `live` or `off`.
- **Companies** (`modules/companies`): facts with a source per fact, the board each company uses, and a curated list of 39 real companies. Sample (fictional) companies have no board.
- **Roles** (`modules/roles`): postings per company, places, India detection, first seen / last seen / closed after two missed reads, reopening, de-duplication, and a history row per read with counts and the error.
- **Jobs**: a scheduler that books one read per company and its own next run (6 hours), one read job per company, "roles changed" and "recompute this candidate". `enqueueUnique` added to the queue. `npm run sync:roles` does the same by hand.
- **Matching** (`modules/matching`): fixed-rule score with stored reasons, "outside your preferences" instead of hiding, save / dismiss, and an optional AI note for the top 10.
- **Screens**: Matches (four views, search, sort, six filters, pages, save, dismiss with undo, six empty states), the role screen (why it matches, what's missing, the posting as text, pay as posted, company facts with sources, dates, link to the original in a new tab), a summary on Home, and Matches in the top bar. There is no "Start pitch" anywhere.
- Migrations `20261226_0200` to `_0203`.

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` pass; counts are in the report.
- **Live feed tests** (`LIVE_FEEDS=1`, run once each on 26 Dec 2026): greenhouse/gitlab 246 postings, 0 skipped, 95 with pay; lever/nium 40 postings, 0 skipped, 7 with pay; ashby/sarvam 47 postings, 0 skipped, 0 with pay. Every posting had a posted date.
- **Real sync** (`npm run sync:roles` against the development database, 26 Dec 2026). First run: 39 companies, 38 read, 1 failed (MongoDB), 7,009 roles, 1,114 in India. The failure was ours: a posting with pay that rounded to zero broke the whole board, and the failed query's values were written to the log. Both fixed with tests (bad postings are now skipped and counted; the logger drops a failed query's values). Second run: 39 of 39 read, 7,450 open roles, 1,200 in India (1,148 on site or hybrid, 52 remote in India), 12 remote with no country named, 263 folded as repeat postings, 2,968 state pay; the 38 companies read before showed 0 changes, so reads are repeatable. For the sample candidate 1,183 roles were scored and 96 fit.
- Browser tests at 1440 and 375 wide: ranked list with reasons, city filter, search and sort, save, dismiss and undo (list and role screen), outside-preferences view, role screen contents, the link's `target` and `rel`, the empty state without a profile, another person's role id, signed-out redirects. Screens were also looked at in screenshots at both widths; two things were fixed from them (list indentation; the undo bar now stays in view on a long list).
- "Another user's record" is tested for the action, the service and the page.
- Test-first throughout, with these exceptions where test and code were written in the same step and the test was not watched failing: India location detection, the sample-company upsert, the sample-role seed, and the `storable` location check.
- Tests from earlier phases that were changed on purpose: the pay-column guard (decision 41), the pay-word scan (two matching files allowed), the seed test (now expects the sample companies), the fixture guard (one more AI fixture), and one line of the profile browser test (Home's old placeholder text is gone).

### Left out or not verified

- The scheduler has not run for real: no worker was started with `JOB_FEED_ADAPTER=live`. Its jobs are covered by tests with the fake feed; the real read was done with the script.
- The AI note has only run against the fake. No match text has been sent to Gemini.
- Lever's EU host and Ashby boards that need a key are not handled; none of the 39 needs them.
- Role family and level come from words in the title, and skills from whole-word matches plus a short list of common skills. Unusual titles fall under "outside your preferences" rather than being guessed.
- Company size is unknown for all real companies, so that filter and preference only bite on sample data.
- Filter addresses carry empty fields (`?q=&city=Pune&...`): a plain form with no script to tidy it.
- The 14 sample roles and the 7,450 real ones sit together in the development database.
- No screen yet lists read history or failures; it is in `role_sync_runs` and the logs.

### Notes for later phases

- `@/modules/companies`: `getCompany(id) → CompanyRecord | null` (`facts.<name>.{value, source}`, `board`), `upsertBoardCompany(input)`, `upsertSampleCompany(input)`, `listBoardCompanies()`, `COMPANY_SEED_LIST`.
- `@/modules/roles`: `getRole(id) → RoleDetail | null` (title, companyId, companyName, descriptionText, applyUrl, pay, locations, isOpen, lastSeenAt, otherPostings), `listMatchableRoles(afterId, limit)`, `syncCompanyRoles(companyId, { now?, signal? }) → SyncResult`, `importManualRoles(companyId, postings)`, `listSyncRuns(companyId)`, `getSyncSummary()`, `indiaCityOf(text)`, `INDIA_CITIES`; job kinds `SCHEDULE_SYNC_JOB`, `SYNC_COMPANY_JOB`, `ROLES_CHANGED_JOB`.
- `@/modules/matching`: `listMatches(userId, rawFilters, { now? }) → MatchList`, `getMatchForRole(userId, roleId) → MatchDetail | null`, `setMatchState(userId, roleId, 'new' | 'saved' | 'dismissed') → { previous }`, `getMatchReadiness(userId)`, `recomputeMatchesForUser(userId, { now?, signal?, explain? })`, `requestMatchRecompute(userId)`, `parseMatchFilters(raw)`, `RECOMPUTE_USER_JOB`.
- `enqueueUnique(kind, payload, options) → id | null` in `@/lib/jobs/queue`: adds nothing while the same job is still waiting.
- `asCandidate(event, work)` and `ActionResult` now live in `src/app/actions/as-candidate.ts`; `setMatchStateAction(roleId, state)` in `src/app/actions/matches.ts`.
- A pitch should start from a role the candidate has a match for: check `getMatchForRole(userId, roleId)` first, as the role screen does.
- Posting text and the AI note are untrusted: render as text. `descriptionBlocks(text)` in `modules/matching/format.ts` splits a posting into paragraphs and lists.
- Playwright starts the web server and worker before it empties the test database, so a job left queued by a unit test can run once at start-up. Tests that queue scheduler jobs clean up after themselves.
- Sample roles for a browser test: `npx tsx scripts/e2e-seed-matches.ts <email>` (test database only).


## Phase 3: Pitch (26 Dec 2026)

Everything up to an approved, ready-to-send pitch. Nothing is sent and no mail flow exists; that is Phase 4. Plan: `docs/plans/03-pitch.md`. Decisions 44 to 60.

### Built

- **Company research** (`modules/research`): reads the company's own site (home plus up to three same-site pages) through `WebResearchPort`, with a real adapter and a fake. https only, robots.txt obeyed, private addresses and off-site redirects refused, size and time limits. Kept per company with the day each page was read.
- **Drafting** (`modules/pitch`, job `pitch.generate`): one AI call writes the email, the case study and the resume plan; a second lists claims with quotes; a third judges each claim against its quote alone. A program checks that every quote is literally in its source. Unbacked sentences are removed and the rest re-checked (twice at most); if anything unbacked is left the pitch fails with a retry and nothing is kept.
- **Tailored resume**: printed from the confirmed profile; the AI only orders and re-words. `guardResumeText` refuses any new employer, title, date, skill or number, for the AI and for the candidate's edits.
- **Edits**: every save is a new version; restore any version; changed sentences show "not checked" until "Re-check my edits" (job `pitch.recheck`), which marks them backed or not backed and never deletes the candidate's words.
- **Recipients**: the founder's matrix by company size, one To and one CC, follow-ups 4 days apart, sources and confidence shown on every recipient, do-not-contact by address and domain, one pitch per address per week across all candidates.
- **Approval**: a fingerprint of subject, body, attachments, voice intro, size and recipients. Any change cancels it; `getApprovedPitch` re-checks the fingerprint before handing anything on.
- **Screens**: the pitch review screen (email as it will read, case study, resume, claims beside their evidence, who it goes to, approve), the Pitches list by status, "Start pitch" on Matches rows and on the role screen, a Pitches link in the navigation. Progress and re-checks update without a reload; failures say why and offer a retry.
- Tables: `pitches`, `pitch_runs`, `pitch_documents`, `pitch_claims`, `pitch_recipients`, `do_not_contact`, plus the research tables (migrations `20261226_09*`).

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` all pass; the figures are in the hand-over note for this phase.
- Browser tests at 1440 and 375 wide with the fake AI: start from a Matches row, draft arrives by itself, 10 claims each with its quote and source, edit a sentence in and see "not checked", re-check and see it backed, an unbacked sentence flagged, restore a version, the resume refusing a changed number, pick the company size, name a hiring manager with no address ("needs an address"), add the address, approve, edit after approval and see the approval cancelled. A second person gets a real 404 on the page and on the status address; signed out gets a redirect and a 401. No sideways scroll on any of these screens at either width; screenshots of both widths were read by eye.
- "Another user's record" is tested for every action, the status route, the services and the page.
- **Real Gemini, four drafts** of one made-up candidate and one made-up company (`LIVE_LLM=1 npx vitest run src/modules/pitch/pitch.live.test.ts`; the website was the fake reader). What they showed, and what changed:
  1. Reached "needs review" but with every factual sentence removed: the model named sources as `source_profile` rather than `profile`, so no quote was matched. Fixed: the source is now found by where the quoted words really are.
  2. Failed with "the AI's draft could not be used": a checking answer came back cut short. Fixed: a larger answer allowance and one more try for an unreadable checking answer.
  3. Needs review, 11 claims backed, but the checker had removed "At Lantern Labs I cut…" because no single profile line named both the employer and the result. Fixed: each profile line now names its job (decision 60), and the writer is told how its sentences will be checked.
  4. Needs review, 19 claims backed, none flagged, 7 calls, 146 seconds. The email named the candidate's result, the company's merchant count from its site, and the role's duties from the post.
- The fixes in 1 to 3 were each written test-first against the fake.

### Left out or not verified

- Nothing is sent. No Gmail connection, no follow-up scheduling, no reply reading.
- The real website reader has never read a real site (`LIVE_WEB=1` test exists and was not run; only made-up sites on this machine). Not allowed by the build rules for this phase.
- No email-finder service: the stand-in finds nothing.
- No screen for the do-not-contact list.
- A real draft takes about two minutes and 5 to 7 calls. Four runs is a small sample: expect some drafts to fail the check and need a retry.
- Attachments are text. Turning the case study and resume into PDF files is left for the sending phase, and the fingerprint will need to cover the files then.
- The voice intro tick-box only appears once a recording exists; recording is on the profile.
- Test-first throughout except: the claim checker's first version (test and code together), and the pitch queries, pipeline, documents, view and service functions, which were written before their database tests. Those tests were written straight after and six of them failed first, which corrected behaviour.
- Tests from earlier phases changed on purpose: the two "there is no pitch here" lines in `e2e/matches.spec.ts` now expect the Start pitch button; the fixture guard allows three more AI fixtures; the fake email finder's result has `isVerified`.

### Notes for later phases

- `@/modules/pitch`: `startPitch(userId, roleId, { now? }) → { pitchId, created }`, `getPitch(userId, pitchId) → PitchView | null`, `getPitchStatus`, `listPitches(userId)`, `getPitchIdsForRoles(userId, roleIds) → Map`, `saveDocument`, `restoreDocumentVersion`, `requestRecheck`, `retryPitch`, `setSizeTier`, `addRecipient`, `removeRecipient`, `setVoiceIntroIncluded`, `approvePitch(userId, pitchId, { now? }) → { approvedAt, hash }`.
- **Sending must start from** `getApprovedPitch(userId, pitchId) → { pitchId, approvedAt, hash, content: ApprovalContent } | null`. It returns null unless the stored content still matches the approved fingerprint, and cancels the approval if it does not. Send exactly `content` (subject, body, attachments, to, cc, followUps); store `hash` with what was sent.
- `approvalHash(content)` in `modules/pitch/approval.ts`; add any new sendable field (for example PDF bytes) to `ApprovalContent` so it is covered.
- `isDoNotContact(email)`, `addDoNotContact(...)`; constants `FOLLOW_UP_GAP_DAYS`, `RECIPIENT_WEEKLY_CAP_DAYS`, `SMALL_COMPANY_MAX_PEOPLE`, `LARGE_COMPANY_MIN_PEOPLE`, `PITCH_GENERATIONS_PER_DAY`, `PITCH_RECHECKS_PER_DAY`.
- The weekly cap counts approved pitches today. Once sending exists it should count sent threads instead.
- `@/modules/research`: `researchCompany(companyId, { now?, signal? })`.
- Pages that must answer a real 404 go in `src/app/(candidate-records)/`, which has no loading placeholder; `CandidateFrame` is the shared frame.
- Fake AI for browser tests: a fixture `{ "$responder": "pitch.claims" | "pitch.verify", ... }` is answered from the request (`adapters/fakes/pitch-responders.ts`).

## Phase 4: Outreach and tracking (26 Dec 2026)

From an approved pitch to a sent one, and everything after: follow-ups, replies, the tracker, messages, the public pitch page, and the LinkedIn and WhatsApp hand-offs. No real email was sent to anyone, by this build or its tests. Plan: `docs/plans/04-outreach.md`. Decisions 61 to 80.

### Built

- **MailPort** (`ports/mail.ts`): `send` (To, CC, subject, plain-text body, attachments as bytes, thread id, in-reply-to, and a key that makes a repeat send return the first result) and `listThreadReplies`. No HTML body exists in the port, so no image can be put in a message.
- **Development mailbox** (`adapters/mail/dev-mailbox.ts`, table `dev_mailbox_messages`, shown at `/dev/mailbox`): the default outside production. Mail is written to the database and goes nowhere. Production refuses to start with it.
- **Gmail adapter** (`adapters/mail/gmail.ts`, `mime.ts`) behind `MAIL_ADAPTER=gmail`: **not verified**. Written from Google's documentation and tested against faked HTTP only. There is no connect screen; with this setting the app says "Connect Gmail — not available yet" and nothing can be sent.
- **Sending** (`modules/outreach/send.ts`, job `outreach.send`): Send queues a job; the job calls `getApprovedPitch` at that moment, compares the fingerprint, checks the do-not-contact list, bounced addresses, the weekly per-recipient rule and the daily limit again, then sends exactly the approved content plus one link line (decision 63). One row per pitch and step plus the mailbox key make a second send impossible. Attachments `case-study.md` and `resume.txt`.
- **Follow-ups** (`drafts.ts`, jobs `outreach.tick`, `outreach.draft`): planned when the first email goes; drafted when due through `writeCheckedParagraphs`, which is the pitch's own check opened to a single message (`checkAndFix` now takes any subset of the documents); the candidate is notified; each needs its own fingerprinted approval and its own Send. Edit, write by hand, draft early, skip, cancel all.
- **Replies** (`replies.ts`, job `outreach.check_replies`): read only from threads Rolish started; stored once; sorted by rule (bounce, auto-reply) or by the AI with the reply as labelled untrusted data; a real reply moves the pitch to "replied", cancels pending follow-ups and notifies; the candidate can correct the category and the effects are redone. `DEV_TOOLS=1` adds "Simulate a reply" to `/dev/mailbox`.
- **Tracker** (`/tracker`, `/tracker/[pitchId]`): every pitch by stage, filters by stage and company, the funnel as counts, a timeline per pitch, follow-up cards, the stage control, the pitch-page card. The funnel is also on Home.
- **Messages** (`/messages`, `/messages/[pitchId]`): one conversation per sent pitch; reply box that saves a draft or asks the AI for one; approve, then send on the same thread.
- **Public pitch page** (`/p/<token>`, `/p/<token>/voice`): 256-bit token, noindex, no referrer, case study and (if approved with the pitch) voice intro only; views counted as times; can be turned off.
- **LinkedIn and WhatsApp**: copy-and-open, and a `wa.me` link built in the browser. Only the click is recorded.
- **Notices and marks**: "a follow-up draft is ready" and "you have a reply" through `NotifyPort`; numbers on Tracker and Messages in the top bar.
- Pitch module: `pitches.sent_at`; a sent pitch cannot be edited or un-approved; the Send card sits inside the approval card; the Pitches list has a "Sent" group.
- Tables: `pitch_outreach`, `outreach_messages`, `outreach_replies`, `outreach_events`, `dev_mailbox_messages`, column `pitches.sent_at` (migrations `20261226_1400` to `1402`).

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`: the final lines are in the hand-over note for this phase.
- Unit and database tests (fake mailbox, fake AI): exact approved content sent; no HTML, image or second link in any sent body or attachment; never twice (job re-run, Send pressed twice, a send that was not recorded); refusals at send time for a cancelled approval, a changed fingerprint, do-not-contact, the weekly rule across candidates, the daily limit, mail off; follow-ups due, drafted, unbacked sentence dropped, AI outage, approval, edit voids approval, tampered text not sent; replies stored once, injected instructions not followed, made-up category refused, auto-reply and bounce not counted, category correction; stages; tracker counts and filters; page token, privacy of the page, bots ignored, burst and owner not counted, page off; channels.
- "Another user's record" is tested for every service function, every server action (also signed out, and a hiring account), and both record screens in the browser (real 404).
- Browser tests at 1440 and 375 wide (`e2e/outreach.spec.ts`), with the development mailbox and the fake AI: (1) approve → Send → the email is in the development mailbox → the public page as a stranger → simulated reply → tracker shows "replied" and both follow-ups cancelled → messages → reply drafted, approved and sent on the thread → LinkedIn and WhatsApp buttons (window.open stubbed; no request carries the phone number) → stage set by hand → another person gets 404 → page turned off is 404. (2) a follow-up made due → drafted → approved → edited (approval cancelled) → approved → sent. Every new screen is checked for sideways scroll at both widths.
- The Gmail adapter and its message builder: about 50 unit tests against faked HTTP (`gmail.test.ts`, `mime.test.ts`). Never run against Google.
- The browser tests found two faults the unit tests had missed, both fixed test-first: a send that was waiting or had failed was not shown on the Send card (the screen stayed on "Send now"), and a reply on its way was missing from the conversation until the page was reloaded.

### Left out or not verified

- **No real email has ever been sent**, and the Gmail adapter has never talked to Google. See PENDING for what only a real mailbox can settle (Message-ID being kept, search lag, quota errors, bounce and auto-reply detection).
- No Google OAuth connect screen, by instruction.
- No PDF attachments (decision 64). The fingerprint covers the text that is attached.
- Real Gemini was not run for follow-up drafts, reply drafts or reply sorting; only the fake AI.
- A sent pitch's review screen still shows its edit buttons; using one gives "This pitch has been sent, so it can no longer be changed." The buttons are not hidden.
- A re-recorded voice intro stops playing on pages that included the old one (PENDING).
- A mail scanner that calls itself a browser is counted as a view; the screen says so. HEAD requests are not treated specially.
- The do-not-contact list still has no screen.
- The reply check asks the mailbox for each open pitch every 5 minutes; no push notifications from Gmail.
- Test-first throughout, with these exceptions: the outreach queries and screens were written without their own unit tests (they are covered through the service, action and browser tests), and several service functions were written in one go after their tests were written and seen to fail only because the module did not exist yet.
- Tests from earlier phases changed on purpose: `lib/config.test.ts` (the default mail adapter outside production is now `dev`, was `fake`); `adapters/fakes/fakes.test.ts` (a send must carry an `idempotencyKey`); `test/fixtures/resume.test.ts` (the fixture guard allows three more AI fixtures: `outreach.follow_up`, `outreach.classify_reply`, `outreach.reply`). `e2e/pitch.spec.ts` is unchanged and still passes: the approved notice still contains "Nothing has been sent" and the list still has "Approved, not sent". The fake AI now also records the `system` text of each call.

### Notes for later phases

- `@/modules/outreach` (all take the caller's `userId` and return nothing of anyone else's):
  - Sending: `requestSend(userId, pitchId, { now? }) → { messageId }`, `runSend(messageId, { now?, finalAttempt? })`, `mailState() → 'ready' | 'not_connected' | 'off'`, `pageUrl(token)`.
  - Drafts: `requestDraft(userId, messageId | null, { replyForPitchId? }) → { messageId }`, `runDraft(messageId, …)`, `saveDraft(userId, messageId, { subject, body })`, `saveReplyDraft(userId, pitchId, { body }) → { messageId }`, `approveDraft(userId, messageId)`, `sendDraft(userId, messageId)`, `discardDraft(userId, messageId)`, `cancelFollowUps(userId, pitchId) → number`.
  - Replies and stages: `checkReplies(pitchId) → number`, `setReplyCategory(userId, replyId, category)`, `setStage(userId, pitchId, 'interview' | 'offer' | 'closed' | 'not_a_fit' | 'withdrawn')`.
  - Reading: `listTracker(userId, { stage?, companyId? }) → TrackerList`, `getFunnel(userId) → { funnel, total }`, `getTrackerPitch(userId, pitchId) → TrackerPitch | null` (timeline, messages, page, views), `listConversations(userId)`, `getConversation(userId, pitchId) → Conversation | null`, `getAttention(userId) → { unreadReplies, draftsToApprove }`.
  - Page and channels: `getPublicPage(token)`, `recordPageView(token, { userAgent, viewerUserId? })`, `setPageEnabled(userId, pitchId, isEnabled)`, `recordChannelOpened(userId, pitchId, 'linkedin' | 'whatsapp')`.
  - Constants: `OUTREACH_SENDS_PER_DAY`, `OUTREACH_AI_DRAFTS_PER_DAY`, `PAGE_VIEW_GAP_SECONDS`, `TRACKER_STAGES`, `MANUAL_STAGES`, `STAGE_LABEL`, `REPLY_CATEGORIES`.
- `@/modules/pitch` gained `writeCheckedParagraphs(userId, pitchId, { task, prompt, context?, minSentences? }) → { text, claims }` (any new AI-written message about a pitch should go through it), `markPitchSent(userId, pitchId, at, tx?)`, and `sentAt` / `companyId` on `PitchSummary` and `sentAt` on `PitchView`.
- An MCP server (Phase 5 or later) can expose the tracker and conversations with `listTracker`, `getTrackerPitch`, `listConversations`, `getConversation`; anything that sends must go through `approveDraft` then `sendDraft` as the signed-in candidate, never around them.
- The interview stage is set with `setStage(userId, pitchId, 'interview')`; an interview notetaker can hang its records off `pitch_id`.
- A real mailbox connection needs: an OAuth connect screen that stores tokens per user, `accessTokenFor(accountId)` passed to `GmailMail` in `ports/registry.ts`, and `mailState()` changed to look at whether the caller is connected.
- New background jobs must be imported in `src/worker/handlers.ts`. Recurring work is booked by a timer in `src/worker/main.ts`, not by a job that books its own next run.
- Fake AI fixtures for browser tests are listed in `src/test/fixtures/resume.test.ts`; adding one means adding it there.

## Phase 5: Hiring side (26 Dec 2026)

A company's own people on Rolish: checking a work email, posting roles, seeing the candidates who applied, moving them through stages, private notes and a message thread. No real email was sent to anyone; every person and company in tests is made up.

### Built

- **Work-email check** (`modules/hiring/verify.ts`, `domains.ts`, `/hiring/verify`): a one-time code to an address at the company's own domain, through the notify path into the development mailbox, with the sign-in code's limits. Free-mail and disposable domains are refused. A company that is not on Rolish can be added and is marked "Not reviewed". `markCompanyReviewed` / `isCompanyShownAsVerified` exist; there is no admin screen.
- **One guard** (`access.ts`, `session.ts`): `assertVerifiedHiring` / `requireVerifiedHiring` make a `HiringActor`; every company function takes one. Tested for signed out, a candidate, an unverified hiring user and a user verified for another company.
- **Posting roles** (`roles.ts`, `roles/posted.ts`, `/hiring/roles`, `/hiring/roles/new`, `/hiring/roles/[id]`, `/hiring/roles/[id]/edit`): create, edit, close, reopen. Stored as ordinary roles with source `kaam` through `applyPostings`, so they are matched like any other. Job-board and sample roles of the company are listed and can be opened, not edited.
- **Applications** (`intake.ts`, `applications.ts`, `application-queries.ts`): a copy of what the candidate sent (name, email text, case study, tailored resume, voice intro reference). Made two ways: the worker's recurring look (`hiring.intake`) for a pitch sent by email to a company whose hiring team was already on Rolish; and "Apply through Rolish" (`/apply/[pitchId]`), where the candidate approves the exact content and no email goes.
- **Pipeline, notes, messages** (`/hiring/applications/[id]`): six stages; notes for the company's verified users only; one thread per application, stored in Rolish. The candidate sees stage changes as fixed sentences on `/tracker/[pitchId]`, reads and answers messages at `/messages/hiring/[id]`, and gets a notice that says only where to look.
- **Hiring home** (`/hiring`): the company's roles with real counts by stage, and "Needs attention" (new applications, threads where the candidate wrote last). Own navigation: Home, Roles, Team. **Team** (`/hiring/team`): names and job titles, and Leave.
- **Candidate side**: "Posted on Rolish" on a role, the Apply-through-Rolish card, a notice before Send that the company's hiring team on Rolish will also see the pitch, the card on the tracker page, the threads card on Messages, and unread hiring messages in the Messages number.
- Tables: `hiring_profiles`, `work_email_codes`, `posted_roles`, `posted_role_skills`, `applications`, `application_events`, `application_notes`, `application_messages`; columns `companies.reviewed_at`, `companies.created_by_user_id`; `roles.provider` may be `kaam` (migrations `20261226_1800` to `1803`).

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`: the final lines are in the hand-over note for this phase.
- Unit and database tests: the domain rules (sub-domains pass, look-alikes and free or disposable domains do not); the code's limits, expiry and wrong-try count; the guard's four refusals; posting, editing, closing, reopening and the daily limit under simultaneous posts; a posted role reaching `listMatchableRoles` and a candidate's matches; applications made once, only for a company whose people were verified before the pitch went; apply through Rolish refusing a stale fingerprint; stages, notes, messages and notices.
- "Another company's record" is tested for every hiring service function and every hiring server action, and in the browser for the application page, the role page and the voice file (real 404). "Another user's record" is tested for the candidate's thread, apply page and actions, and in the browser.
- Pay: `modules/hiring/pay-guard.test.ts` fails if hiring-side code names pay, preferences, matching, groups or outreach, or imports anything from the profile and pitch modules beyond three named functions; it scans every hiring read and every hiring table for pay fields and the test candidate's two figures. The earlier guards (`profile/schema.test.ts`, `profile/preferences.test.ts`) are unchanged and pass. The browser test checks the hiring pages' text and page data for the figures.
- Browser, at 1440 and 375 wide: (a) hiring sign-in, work-email check through the development mailbox, post a role, it appears in a candidate's matches, the candidate applies through Rolish and it shows under the role; (b) a pitch is sent, the hiring user sees it with no pay, adds a note, shortlists, writes; the candidate sees the stage and the message and never the note; another candidate and another company get 404; (c) an unverified hiring user is stopped on every screen and a personal address is refused. No sideways scroll on any of them. Screens were also looked at as full-page pictures at both widths.

### Left out or not verified

- Invitations, a permissions matrix, billing, an admin screen, candidate search or sourcing, paid placement or boosting, interview booking, offer handling: not built, by instruction.
- No email notices to hiring users. No withdrawing an application. Notes cannot be edited or deleted.
- The work-email code has only ever gone to the development mailbox. No real email was sent.
- Real Gemini was not run in this phase; nothing here calls the AI.
- A job description posted on Rolish is given to matching and to pitch drafting as untrusted data by the existing paths; no new prompt was written.
- The findings in `docs/reviews/04-outreach.md` were not fixed here. Nothing was added to `outreach/send.ts` or `pitch/claims.ts`.
- The voice intro on an application is a reference: if the candidate deletes or re-records it, it stops playing for the company.
- Test-first, with these exceptions: `access.ts`, the server actions and the screens were written together with their tests rather than after a failing run. A fault in the per-role counts (notes and unread messages) was found by looking at the screen, then pinned with a failing test and fixed.
- Earlier tests and helpers changed: none weakened or deleted. One changed on purpose: `e2e/sign-in.spec.ts` ("a new hiring member lands on the hiring home") expected the Phase 0 placeholder heading "Your company isn't set up yet"; that screen is now real, so it expects "Check your work email first". `src/test/db.ts` and `e2e/global-setup.ts` list the eight new tables so they are emptied between tests. `roles/schema.ts` gained the source `kaam`.
- Earlier modules touched, additions only: `roles/queries.ts` and `roles/posted.ts` (posted roles), `pitch/application.ts` and one query in `pitch/queries.ts` (`getPitchDocuments`, `listRecentlySentPitches`), `NavLink.exact` in the shell, the worker's timer, and the four candidate pages that show the new cards.

### Notes for later phases

- `@/modules/hiring`, hiring side (all take a `HiringActor` from the guard):
  - Guard: `requireVerifiedHiring(companyId?) → HiringActor`, `requireVerifiedHiringPage() → { user, actor }`, `getHiringPageActor() → { user, actor | null }`, `assertVerifiedHiring(user, companyId?)`.
  - Account: `getHiringAccount(user) → HiringAccount`, `saveHiringProfile(user, { fullName, jobTitle })`, `requestWorkEmailCode(user, { fullName, jobTitle, email, companyName? }, { ip }) → { status: 'sent', email } | { status: 'needs_company', domain }`, `confirmWorkEmailCode(user, code) → { companyId, companyName, created }`, `leaveCompany(actor)`, `listTeam(actor) → { name, jobTitle, isYou }[]`, `hasVerifiedHiringUsers(companyId)`, `markCompanyReviewed(companyId, isReviewed)`, `isCompanyShownAsVerified(companyId)`.
  - Roles: `postRole(actor, RoleInput) → { roleId }`, `updatePostedRole(actor, roleId, RoleInput)`, `setRoleOpen(actor, roleId, isOpen)`, `listCompanyRoles(actor) → CompanyRoleSummary[]`, `getCompanyRole(actor, roleId) → CompanyRoleDetail | null`, `getPostedRoleInfo(roleId) → { applyMethod, companyId } | null`.
  - Applications: `listRoleApplications(actor, roleId) → ApplicationSummary[] | null`, `getApplication(actor, applicationId) → ApplicationDetail | null`, `moveStage(actor, applicationId, stage)`, `addNote(actor, applicationId, body) → { noteId }`, `sendHiringMessage(actor, applicationId, body) → { messageId }`, `markHiringThreadSeen(actor, applicationId)`, `readApplicationVoice(actor, applicationId)`, `getHiringHome(actor) → { roles, attention }`.
- `@/modules/hiring`, candidate side (all take the caller's `userId`): `getApplyPreview(userId, pitchId) → ApplyPreview | null`, `applyThroughRolish(userId, pitchId, fingerprint) → { applicationId, created }`, `listOwnApplications(userId)`, `getOwnApplicationForPitch(userId, pitchId)`, `getOwnThread(userId, applicationId)`, `sendCandidateMessage(userId, applicationId, body)`, `markThreadSeen(userId, applicationId)`, `getHiringAttention(userId) → { unreadMessages }`.
- Intake: `createApplicationForSentPitch(userId, pitchId) → applicationId | null`, `runIntakeSweep() → number` (job `hiring.intake`, booked by a timer in `src/worker/main.ts`).
- `@/modules/roles` gained `savePostedRole(companyId, posting, { now?, tx? }) → { roleId, created, changed }`, `setPostedRoleOpen(companyId, roleId, isOpen)`, `getPostedRoleRef(companyId, roleId)`, `ROLISH_PROVIDER`. `@/modules/pitch` gained `getPitchDocuments(userId, pitchId) → PitchDocuments | null` and `listRecentlySentPitches(since, limit?)`.
- An interview notetaker can hang its records off `applications.id` (hiring side) or `pitch_id` (candidate side). Candidate groups must never be joined to anything in `modules/hiring`; `pay-guard.test.ts` will fail if hiring code imports a groups module.
- When the send path is fixed (review finding 2), `runIntakeSweep` needs no change: it reads only `pitches.sent_at`.

## Review fixes for phases 2 to 4 (26 Dec 2026)

Plan: `docs/plans/05a-outreach-review-fixes.md`. Findings and what was done about each: `docs/reviews/04-outreach.md`. Decisions 98 to 118. Of 37 findings: all 4 high and all 15 medium fixed (item 17 with one part left), 13 low fixed, 1 low not a defect, 4 low deferred with the reason. No real email was sent and no outside account was used.

### Built

- **Sending** (1, 2, 5, 21, 36): open pitches are checked for replies in turn (`pitch_outreach.last_checked_at`); a send is three saved steps (`queued`, `sending`, `sent`) with the key bound to a fingerprint of the mail; the pitch is locked against edits while a send is under way; a message with no live job is re-queued after 10 minutes and a 24-hour-old queued message is failed; a follow-up looks for replies before it goes. `MailDeliveryUnknownError` is the mail port's way to say "I cannot tell whether it went".
- **Claims check** (3, 7, 8, 19): "no claim" answers are screened by rules (`pitch/screen.ts`) and by a separate AI call (`pitch.screen`); candidate claims are backed only by the profile; quote minimums; resume highlights are held to their own job; only the exact greeting line is exempt.
- **Who may be written to** (9, 10, 11, 22, 23): do-not-contact fails closed and treats `+tag` as the same mailbox; replies to unsendable addresses are refused; the AI cannot file a reply as automatic or a bounce; the weekly rule at approval counts sent mail; automatic follow-up drafts stop after three tries; a reply draft follows the latest replier.
- **Follow-up prompt** (6): the AI gets only the paragraphs of the earlier email.
- **Gmail adapter, still not verified** (4, 12, 13, 25, 28): `mail_send_attempts` table and `DbSendAttempts`; a lost answer is never sent again; keyed Message-ID, Sent-only lookup, stored Message-ID read back; 401 refresh, rate-limit 403 and 429 retried; charset on text attachments; a deleted thread reads as no replies.
- **Feeds and pages** (14, 15, 31, 32): outside HTML cleaned in bounded single passes; unreadable postings keep their roles open; control characters removed from short fields; feed bodies counted while read; unexpected encodings refused.
- **Matching** (16, 17, 29): a note is written only onto the match it was written for; one recompute at a time per candidate; unchanged matches are not rewritten (`role_matches.is_current`); scoring patterns built once; "from ₹18L" is not the top of a range.
- **Research** (18): earlier pages kept when a site cannot be reached; retried after 6 hours.
- **Small ones** (27, 34, 35, 37): a sentence in place of an unreadable reply; no dead audio player; view count from the database; `npm run dev` on 127.0.0.1; the worker needs `NODE_ENV`.
- **Hiring intake**: checked, no change. It reads only `pitches.sent_at`, which is set in the same transaction that records the send; a test shows a pitch is not taken in while queued, in doubt or refused, and is taken in once sent.
- Migrations: `20261226_2000` (last checked), `_2010` (durable sends), `_2020` (draft tries), `_2030` (send attempts), `_2040` (current matches).

### Verified, and how

- In `app/` at the last code commit (`9978c5b`): `npm run lint` clean; `npm run typecheck` clean; `npm test` 84 files passed and 4 skipped, 1245 tests passed and 11 skipped (the same 11 opt-in live tests as before; 1137 passed before this work); `npm run test:e2e` 48 passed against the dev server and 4 against the production build.
- Each defect that could be run was first shown by a failing test. The quadratic cleaner was timed on the old code (200 KB of `<li ` took 10.8 s). The endless feed body crashed the old reader's test process rather than failing an assertion.
- Not shown failing first: the company page reader's megabyte cases (the old code would have run for minutes) and the 320-view count (the old limit of 300 is in the code).

### Earlier tests that changed, and why

- `send.test.ts` and `followups.test.ts`: the key now ends in a 16-character fingerprint, and the "send not recorded" case rewinds to `sending` (the old in-between state is refused by a database check).
- `claims.test.ts`, `pipeline.test.ts`, `sent.test.ts`, `test/fixtures/resume.test.ts`: the added `pitch.screen` call appears in call lists and fixture keys; a figure sentence answered "no claim" is now expected to be caught.
- `pitch/service.test.ts`: the weekly-rule tests were rewritten for "counts sent mail, not approvals" (decision 109).
- `gmail.test.ts`: the send tests were rewritten for the new call sequence (attempt record, Sent-only search, read-back); "401 and 403 both mean not connected" became separate tests for 401 refresh, rate-limit 403 and permission 403; "404 on a thread is an error" became "no replies". An unreadable answer to a send is now "cannot say whether it went", not a plain error.
- `research.test.ts`: "soft-deletes every page when a later read fails" became "keeps the earlier pages"; "reuses a failed read until it is old" became "for a few hours only" (decision 111).
- No test was removed without a replacement that asserts at least as much, and none was skipped.

### Left out or not verified

- The Gmail adapter has still never talked to Google. Everything about it is tested against faked answers.
- Review items 20, 26, 30 and 33 (reasons in the review file and `docs/PENDING.md`).
- Item 17: a recompute still scores every open role for each candidate.
- The old cleaner's timings were measured at 50 to 200 KB, not at a megabyte (it would have run for minutes).

### Notes for later phases

- A new mail adapter must throw `MailDeliveryUnknownError` when it cannot tell whether a mail went, and must make a repeat call with the same key safe. `send-durable.test.ts` is the behaviour to keep.
- A new AI task that the claims check calls needs an answer in `e2e/fixtures/llm.json` and in `useTestPorts()`; `FakeLlm.answer(task, responder)` gives a standing answer.
- `htmlToText` reads at most `MAX_HTML_CHARS`; `dropNonText` is exported for anything else that must skip scripts and comments.
- Lists of matches must go through `LIVE` in `matching/queries.ts` (it filters on `is_current`); `role_matches.computed_at` is "when this match last changed", not "when it was last looked at".
- `applyPostings` takes `stillOnBoard` (ids seen but unreadable); `FeedResult.skippedIds` carries them from an adapter.

## Phase 8a: Interview notetaker, browser extension (26 Dec 2026)

Plan: `docs/plans/08a-notetaker-extension.md`. Client half only; nothing under `app/` was touched.

### Built

- **`extension/`**: a Manifest V3 extension for Chrome and Edge 116+, TypeScript strict, esbuild, own `package.json` with pinned versions, ESLint and Prettier matching `app/`, Vitest, Playwright.
- **Contract** (`src/contract.ts`, `API_CONTRACT.md`): eight endpoints under `/api/notetaker/v1`, Zod schemas, limits, error codes, and the server's duties (consent record kept, audio deleted after transcription, no training use).
- **State machine** (`src/machine.ts`): idle, consent, recording, paused, stopping, uploaded.
- **Consent gate** (`src/consent.ts`): Start needs "I have told the other participants" or "My voice only", the employer override when the employer forbids notetakers, and the microphone. Enforced in the popup, in the controller and in the contract schema.
- **Recorder** (`src/recorder.ts`): one MediaRecorder per track, rotated every 30 s with the new run starting before the old one stops; tab audio is played back to the candidate; pause, stop, four-hour limit.
- **Uploader** (`src/uploader.ts`, `src/chunk-store.ts`): chunks go to IndexedDB first, upload oldest first with idempotency keys, retry with backoff, and are deleted locally on confirmation.
- **Controller** (`src/controller.ts`): pairing, start, pause, resume, stop, delete, and recovery after a worker restart, a dead recorder or a browser restart. State in `chrome.storage.session`; token in `chrome.storage.local`.
- **UI**: popup (connect, consent, recording, sending, done), a microphone permission page, toolbar badge, and an on-page recording sign with Pause and Stop on the call tab only. Brand tokens, plain words, keyboard usable.
- **Mock server** (`test/mock-server.ts`): a full in-memory implementation of the contract, used only by tests and by `npm run mock` for manual testing.

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test` (226 unit tests) and `npm run build` pass in `extension/`.
- `npm run test:e2e`: three Playwright tests load the real build into headless Chromium. They cover the popup, pairing, the consent gate, keyboard use, and one complete "My voice only" run with Chromium's fake microphone against the mock server (permission page, offscreen recording, IndexedDB, upload, finish, nothing left behind, badge and sign).
- Uploader and API client tests run over real HTTP to the mock server on 127.0.0.1; Chrome APIs and IndexedDB are faked in unit tests.

### Left out or not verified

- **Tab audio was never captured, in any test, and the extension has never been on a real call.** Chrome refuses tab capture without a real click on the toolbar icon ("Extension has not been invoked for the current page"). Meet, Zoom web and Teams web are untested; `extension/MANUAL_TEST.md` is the script.
- Not verified: that the others stay audible during capture; that the stream id can be requested from the service worker after the consent step (fallback noted in the manual test); Edge.
- The real server does not exist yet. Not published to any store.
- Not built: echo removal beyond the browser's own, a movable recording sign, bundled fonts, more than one interview at a time, desktop apps, phones.

### Notes for later phases

- The server phase implements `extension/API_CONTRACT.md` and can copy `extension/src/contract.ts` unchanged. It also needs two pages: `/notetaker/connect` (shows a pairing code, lists paired browsers with "remove") and `/notetaker` (finished notes).
- Endpoints: `POST /pair`, `POST /token/revoke`, `GET /interviews`, `GET /employer-check`, `POST /sessions`, `PUT /sessions/:id/chunks/:track/:seq`, `POST /sessions/:id/finish`, `DELETE /sessions/:id`.
- Each chunk is a standalone WebM/Opus file; `tab` is the others, `mic` is the candidate; `X-Chunk-Start-Ms` lines the tracks up.
- `test/mock-server.ts` shows the expected behaviour for every status code and is a good source for the server's own tests.
- Build for a given server with `ROLISH_ORIGIN=<origin> npm run build`; the default is `http://localhost:3100`.

## Phase 6a: Network and Groups (26 Dec 2026)

Plan: `docs/plans/06a-network-groups.md`. Decisions 133 to 160. Insider sessions (6b) were not started.

### Built

- **Migrations**: `20261226_2100_create_connections.sql` (3 tables) and `20261226_2110_create_groups.sql` (9 tables). Applied to `kaam_test` only; `kaam_dev` gets them on the next `npm run db:migrate`.
- **Network** (`src/modules/network`): a parser for LinkedIn's Connections file (notes block, BOM, CRLF, quoted commas and line breaks, columns in any order or missing; the older shape with company and position and the newer shape with name, address and date only); size and row caps; refusal of zip, PDF and binary files. Connections are kept per candidate, merged on re-upload by profile address, marked "no longer in your export" when missing, and really deleted on request. Grouping by company, linking to Rolish's companies by exact cleaned name only, role groups by keyword rules, optional AI sort from job titles alone, hand-set company one at a time or in bulk.
- **Network screens**: `/network` (guide to LinkedIn's export, upload, filters by company, kind of role and year, name search, edit, delete, delete all), and "You know N people at this company" on a role and on a pitch, each with a drafted advice or referral note and "Copy message and open LinkedIn".
- **Groups** (`src/modules/groups`): open and invite-only groups, owner / moderator / member, invite links, display names, posts and comments as plain text with https links only, sharing a role, the personal-details warning, block, leave, owner hand-over, reports with clocks, moderator removal, platform takedown, the 180-day purge, the ownerless-group repair and the activity email.
- **Groups screens**: `/groups`, `/groups/browse`, `/groups/new`, `/groups/share?roleId=`, `/groups/join/<token>`, `/groups/<id>`, `/groups/<id>/posts/<id>`, `/groups/<id>/members`, `/groups/<id>/manage`. "Share in a group" on the role screen. Nav links "Network" and "Groups" (candidate side only).
- **Worker**: `groups.digest` (looked for hourly) and `groups.upkeep` (every six hours: purge, ownerless repair).
- **Config**: `GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL` (both unset: screens say "to be named").

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass; the last lines are in the hand-back report. Unit tests went from 1245 to 1388 passed (11 skipped, as before).
- Real, against Postgres: every network and groups function, with "another user's record", "non-member" and "hiring account" cases for each; every server action and the upload route signed out, as a hiring account, as another candidate, as a plain member, and with malformed ids.
- The hiring wall: `groups/hiring-wall.test.ts` calls every exported function as a hiring account that has been written in as a moderator and expects "forbidden" from each; it fails if a new export is not covered. Source guards fail if hiring-side, public, API or other modules' code imports the groups or network module or names their tables (`network/privacy.test.ts`, `groups/hiring-wall.test.ts`, and the existing `hiring/pay-guard.test.ts`).
- Browser (Playwright, 1440 and 375, no sideways scroll on each new screen): old-format upload, grouped by company, "You know 2 people" on a role, copy-and-open (the new tab is recorded, never opened, so nothing reached LinkedIn); new-format upload, told the company is missing, set by hand singly and in bulk, delete all; a non-CSV refused; invite-only group, join by link, post with markup shown as text and only the https address linked, phone-number warning, comment, unread marker, report, owner removes, members list; a hiring account sent away from ten addresses including a valid invite link and refused by the upload route; open group found, joined, left; display name changed.
- I looked at screenshots of Network, a group, group creation and Manage at both widths.

### Fake, or never run

- AI title sorting ran only against the fake AI. Gemini was not called in this phase.
- The activity email went only to a test stand-in; no email was sent. The worker timers for `groups.digest` and `groups.upkeep` were started by the browser tests but their effect was checked only by calling the functions in unit tests.
- No real LinkedIn export was used: both fixtures are made up. The export steps shown on screen are from memory, not checked against LinkedIn tonight.
- The platform queue, acknowledgement and takedown were exercised only from tests: there is no staff screen or route.
- Clipboard copy was not asserted in the browser test (the status line is; the test does not read the clipboard).
- Once, in a screenshot run, the Next.js development badge showed "1 Issue" on `/network` after an upload. Two further runs capturing the console showed no error or warning. Not explained. (Looked at again in phase 6c.)
- The network route and actions were written just before their test file, so those tests passed on first run; the parser, service, groups, posts, safety and digest tests were written first.

### Earlier tests and files that changed, and why

- No earlier test was weakened or deleted.
- `src/test/db.ts` and `e2e/global-setup.ts`: the 12 new tables added to the lists that empty the test database.
- `src/components/ui/Icon.tsx` (three icons), `src/components/shell/CandidateFrame.tsx` (two nav links), `src/app/(candidate)/matches/[roleId]/page.tsx` and `src/app/(candidate-records)/pitches/[pitchId]/page.tsx` (the people-you-know card; "Share in a group"), `src/worker/main.ts` and `handlers.ts`, `src/lib/config.ts`, `.env.example`.

### Left out

- Insider sessions (phase 6b). Comment editing. A nav badge for unread groups (the unread marker is on the Groups screen). Staff screens for the reports queue. Realtime updates (reload to see new posts). An export of connections. Returning to an invite link after signing in (a signed-out visitor is sent to sign-in and must open the link again).
- A member who sees a shared role that is not in their own matches gets that screen's "not found"; the post says so, and links the company's own posting when there is one.
- Blocking is one-way and silent (decision 156).

### Notes for later phases

- Network: `listConnectionsAtCompany(userId, companyId)`, `listConnections(userId, filter)`, `getNetworkOverview(userId)`, `importConnections(userId, bytes)`, `connectionMessage(...)`, `safeLinkedInUrl(value)`, `toCsvCell(value)`. Candidate-side callers only; `privacy.test.ts` holds an allow-list of importers.
- Groups: `createPost(userId, groupId, { body, sharedRoleId?, confirmed? })`, `listFeed`, `listRecentPosts`, `listMyGroups`, `getGroup`, `reportContent`; for staff tooling `listReportQueue({ now })`, `acknowledgeReport(reportId, staffLabel)`, `platformTakedown({ targetKind, targetId, reasonCode, actorLabel, reference?, reportId?, receivedAt? })`, `purgeRemovedContent()`, `repairOwnerlessGroups()`, `sendGroupDigests()`. `hiring-wall.test.ts` must list any new export.
- `src/lib/db/tx.ts` (`inSqlTransaction`, `lockKey`) is the plain-SQL helper both modules use.

## Phase 6c: fixes for the review of hiring, network and groups (27 Dec 2026)

Plan: `docs/plans/06c-hiring-groups-review-fixes.md`. Review with a status line on each finding: `docs/reviews/06-hiring-network-groups.md`. Decisions 161 to 175.

### Built

- The 31 findings: 29 fixed, 2 fixed in part (18, 20).
- Migrations `20261226_2200` to `20261226_2270`, applied to `kaam_test` only; `kaam_dev` gets them on the next `npm run db:migrate`.
- `npm run review:companies`: lists companies and names that wait for a person, marks them, and reports stored domains today's rule refuses.

### Found while checking, and fixed

- **The result of a first upload on `/network` vanished after about 50 ms.** The page changes layout once there are connections, which threw away the form and its message. Fixed in `53e2242`.
- **The emailed work code appeared in "Your job title"** on the work-email form after a held check, and could have been saved there. The two forms shared an input. Fixed in `fb1e3dc`.
- The badge "Company not reviewed" and a long domain ran past the edge of a phone. Fixed in `6a141fa`, which also ends the overflow of the matches rows at 320 px.
- The browser tests' setup could deadlock with the worker, which starts first (three times in this machine's database log). The setup tries again on that one error. `3e4b025`.

### The first GitHub run: `network.spec.ts` at phone width

Two real defects lie on the path both failing tests take. The run's own log could not be read (`gh` answered 401), so which of them stopped it is not proven.

1. The upload card was wider than a phone: its file input is 344 px and did not shrink, so the page was 394 px wide at 375. With slightly wider text, as a stand-in for Linux fonts, `:115` failed here because taps landed on other elements. After the fix (`6a44e58`) the same six variants pass.
2. The vanishing upload result, above. Both tests wait for that message through one shared step, which passed only when it caught the 50 ms flash. Once the step also waits for the list, the old code failed 4 of 4 (both tests, both widths); with the fix, 4 of 4 pass.

`:33` was not reproduced by tapping on the over-wide page; it was reproduced only through the second defect. CI has not run on these commits. CI set-up (`c19c1e3`): 15 s action timeout, traces kept when a job is stopped, one job per width with its own Postgres, a separate job for the production check, checkout and setup-node at v5.

### The "1 Issue" badge on `/network`

Not reproduced. With the badge switched on and the console captured, four uploads at phone width showed no issue, error or warning; the desktop run stopped at its first upload on the vanishing message, with nothing in the console. Still not explained.

### Earlier tests that changed, and why

- `hiring/verify.test.ts` "lets one work address verify one account at a time": the answer is now neutral (decision 166). The test of `isCompanyShownAsVerified` became "lets a company a hiring user added receive nothing until it is reviewed" (162).
- `hiring/applications.test.ts` "is not taken in while the email has not been handed…" and the `sendPitch` helper in `test/outreach.ts` now say the notice was shown (164).
- `hiring/pay-guard.test.ts`: one name fewer on the allow-list. `groups/hiring-wall.test.ts`: two new platform-only functions listed. `network/privacy.test.ts`: also guards `connection_usage`.
- `e2e/helpers.ts` `expectNoSidewaysScroll`: it compared with a width that grows with the page, so it could never fail on a phone; it also measured pages still loading. Both corrected, so it is stricter everywhere.
- `e2e/network.spec.ts`: the upload step also waits for the list; a 320 px check and the end of "delete all" added. `e2e/hiring.spec.ts`: the self-created company uses its own name each run, because a repeated name is now held; a new test takes a company through review. `e2e/groups.spec.ts`: blocking someone who has left.
- `test/db.ts`, `e2e/global-setup.ts`: new tables added to the lists that empty the test database.

### Not done

- No staff screen for company review or for the reports queue. Removal of a colleague (18). Paging back through more than 500 notes or 1,000 messages (20).

## Phase 6b: Insider sessions

Plan: `docs/plans/06b-insider-sessions.md`. Decisions 200 to 219. Built on the branch `lane/insider`.

### Built

- Opt-in (`/insiders/offer`): details, four statements, a work-email code, weekly hours and one-off changes in India time, pause, stop, payout balance.
- Finding someone (`/insiders`): filters by company, topic, language and length; insiders at companies the candidate has a match or pitch with come first. One insider (`/insiders/[id]`): free times, what is being bought, the refund rules.
- Booking: a 10-minute hold, the candidate's statement, a test payment, confirmation. Two database constraints stop double booking.
- Sessions, both sides (`/insiders/sessions`): meeting link shown near the time, move, ask to move, cancel, "did not come" and its answer, private feedback, reports.
- `modules/ledger`: double entry in whole paise, append-only and zero-sum by database triggers, one entry per key.
- The worker expires holds, sends reminders, settles sessions, hands over refunds and looks for payments whose answer was lost.
- `npm run review:insiders` for reports, refunds and suspensions. Three sample insiders in `npm run db:seed`.

### Money is not real

The payment service is a stand-in that writes to a table. In production it is off: nothing can be held or paid for, and the screens say so. No payout can leave Rolish.

### Verified, and how

- Against real Postgres: twelve people at once for one slot, the constraints by direct SQL, the wall against hiring accounts for every exported function, another person's session, and random walks over whole sessions with the ledger at zero after each step.
- In a browser at 1440 and 375, development build: opt-in to payout with two people, cancel and refund, a stranger, a hiring account. Each screen was also looked at in both widths.
- Production build: the booking screens say booking is off, with no policy errors.
- The staff script was run by hand on the test database.
- Full run on 27 Dec: lint and typecheck clean; 1,631 unit and database tests passed, 11 skipped (the existing opt-in tests against live services); 66 browser tests and 5 production-build tests passed.
- Stand-ins: payments, email (development mailbox), and the time of a booked session, which a test-only script moves.

### Changed in earlier phases

- The work-email code moved from `hiring/verify.ts` to `hiring/work-email.ts`, so insiders use the same rules. Its tests are unchanged.
- `PaymentsPort` changed (decision 215). `FakePayments` is now `DevPayments`; its assertions moved from `fakes.test.ts` to `dev-payments.test.ts`.
- `NavTabs` links can name a second address (`also`), so Network stays lit on `/insiders`. Date inputs get the same style as other inputs.

### Left out

- A real gateway, paying insiders out, PAN and tax handling, public ratings, calendar files, a staff screen, and an alert for new reports.
- The list of refused employers was not checked against an official register.
- No link yet from a role or company page to its insiders; `countInsidersAt` is there for it.

### For later phases

- From `@/modules/insiders`, for a staff screen (they check no user, so the caller must): `listInsiderReports({ includeResolved?, limit? })`, `resolveInsiderReport(reportId, { by, resolution })`, `settleSessionByStaff(sessionId, cause, { by })`, `adjustSession(sessionId, { refundPaise, payoutPaise }, { by })`, `suspendInsider(insiderId, { by, reason })`, `liftSuspension(insiderId, { by })`. `wall.test.ts` keeps them out of `src/app`; a staff screen must be added to it on purpose.
- For candidate screens: `countInsidersAt(userId, companyId)`, `listInsiders(userId, filters)`, `listSessions(userId)`, `getPayoutBalance(userId)`, `isBookingOn()`.
- From `@/modules/ledger`: `postTransaction(tx, { key, kind, reference, entries })`, `accountBalance(account, userId?)`, `ledgerTotals()`.

## Phase 4b: Connect Gmail (27 Dec 2026)

Plan: `docs/plans/04b-connect-gmail.md`. Decisions 180 to 194. **Tested only against a stand-in for Google on this machine. No request has been made to Google's sign-in, token or Gmail addresses, and no real email has been sent.** The first real try is `docs/GMAIL_TEST.md`.

### Built

- Connect, reconnect and disconnect a candidate's own Gmail: `modules/mailbox`, `adapters/google/oauth.ts`, `app/actions/mailbox.ts`, `app/api/gmail/callback`. Tokens are stored encrypted (`lib/crypto/token-box.ts`).
- The mailbox card on Preferences, and the connect panel on a pitch, the tracker and a conversation, which comes back to the same page.
- Sends, replies and follow-ups are tied to the mailbox they started from. Disconnecting deletes the reply text read from it.
- "Did this email go?": the candidate settles a send that could not be confirmed. This works with the development mailbox too.
- `MAIL_ADAPTER=gmail` is wired for the web app and the worker. Development still uses the development mailbox unless told otherwise.
- Message-IDs end in `mail.rolish.in`.
- Migrations `20261227_0100` to `20261227_0130`, applied to the `kaam_gmail` test databases only.

### Verified, and how

- Unit and database tests with the real code and a stand-in for Google over HTTP: another person's callback, a replayed answer, a missing cookie, another browser, sign-in as someone else's mailbox, return addresses, one refresh shared by many callers, an ended connection, disconnecting while a reply is being read, and settling both ways, also at the same moment.
- One test goes through connecting and failing with the log at its most talkative and looks for every token, code, state and cookie value in the log, the answers and the database.
- `npm run test:e2e:gmail`: the whole flow in a browser at 1440 and 375, with its own servers (`playwright.gmail.config.ts`). It is part of `npm run test:e2e` and of CI. CI has not run on it.
- The screens were looked at in screenshots at both widths.

### For the merge

- These migrations are numbered before the other lane's `20261227_02xx`. A database that already has a later one refuses an earlier one as out of order. On 27 Dec the four `kaam_w*_test` databases already had `20261227_0220`: drop them and they are made again. `kaam_dev` must get `01xx` together with or before `02xx`.
- During development one test run started without this lane's settings and reached for `kaam_w1_test` to `kaam_w4_test`. The out-of-order check stopped it, and a read of `schema_migrations` showed that nothing of this lane was applied there.

### Earlier tests that changed, and why

- `outreach/send.test.ts`: "is ready with the development mailbox, off when…" no longer covers Gmail, whose answer now depends on the person; `outreach/mailbox.test.ts` covers it.
- `outreach/send-durable.test.ts`: its hand-made mail ports have the new `lookUp`.
- `ports/registry.test.ts`: Gmail now needs a client id and secret, so made-up ones are set.
- `adapters/mail/mime.test.ts`, `gmail.test.ts`: the new Message-ID domain.
- `app/actions/outreach.test.ts`: the new action joins the list that other people and hiring accounts are refused.
- `test/db.ts`, `e2e/global-setup.ts`: two new tables.
- `e2e-prod/smoke.spec.ts`: the server that must refuse to start always used port 3122, the port this lane's production check runs on. It now uses the production port plus 2, which is still 3122 by default.

### Not done

- Nothing about the real Gmail is proven: see `docs/PENDING.md` for what only a real mailbox can show.
- No job re-encrypts every stored token after a key change. A token moves to the new key when it is next refreshed, which happens about hourly only for candidates with threads being watched; the old key must stay as `TOKEN_ENCRYPTION_KEY_PREVIOUS` until then.
- No notice is sent when a connection ends; the candidate sees it on the screens.
- Review 04's items 20 and 26 (bounces of the copy address, threading in Outlook) still wait for the first real test.

### For later phases

- `@/modules/mailbox`: `getMailbox(userId)`, `accessTokenFor(userId, { refused?, mailboxId? })`, `startConnect`, `finishConnect`, `holdConnected(tx, userId, mailboxId)`.
- `@/modules/outreach`: `mailState(userId)` is now async and returns `{ state, address }`; `assertMailReady(userId)`; `disconnectOwnMailbox(userId)`: account deletion must call it; `settleSend(userId, messageId, 'sent' | 'not_sent')`.
- `MailPort` has `lookUp({ accountId, mailboxId?, idempotencyKey })`: the sent message, or null, which also promises that key can never be sent later.
- `ConnectPanel` from `@/modules/mailbox/components`; allowed return pages are in `safeReturnPath`.

## Phase 7: Connect-your-AI

Plan: `docs/plans/07-connect-your-ai.md`. Decisions 220 to 239. Built on the branch `lane/mcp`. How to try it: `docs/MCP_TEST.md`.

### Built

- `/mcp`: an MCP server for a candidate's own assistant, for the 2026-07-28 protocol and the 2025 ones. 15 tools: 11 that read, 4 that draft. None can send.
- Sign-in for apps: the two discovery documents under `/.well-known/`, `/oauth/register`, `/oauth/token`, `/oauth/revoke`, and the page `/oauth/authorize`, where a person signs in if needed and sees what the app asks for. They can leave drafting out.
- `/connect-ai`: the address to copy, steps for Claude, Claude Code, Codex and ChatGPT, connected apps with Remove, recent activity, and what an assistant can do.
- Follow-ups and replies an assistant wrote are marked on the tracker and in messages.
- Limits, a record of every call, and `MCP_ENABLED=0` to switch it all off.

### Two faults found on the way, in earlier screens

- **A second click on Approve could send the email.** Send appears where Approve was. It happened in a browser test. Send now ignores presses for its first 0.7 seconds.
- **Approving did not check that the text was still the one on the screen.** An assistant, or another tab, could change it in between. Approving is now refused and the new text is shown.

### Verified, and how

- The official MCP client library, driven by a script against the running server: discovery, registration, sign-in, the tool list and every tool, in both protocol generations. In a browser at 1440 and 375: connect, approve, decline, use, review and remove. Once more against the production build.
- Refusals, tested one by one: another person's records in every tool that takes an id, a token for another address, a used code, a used refresh token, a web session or notetaker token at `/mcp`, an assistant's token on web pages, a request from another site, a wrong host name, a hiring account.
- `no-sending.test.ts` follows the code from every tool and from the endpoint. The same walk does find the sending code from the screens' own actions.
- An instruction hidden in a job post or a reply comes back as quoted text from outside.
- Full run on 27 Dec: lint and typecheck clean; 1,812 unit and database tests passed, 11 skipped (the existing opt-in tests against live services); 73 browser tests passed, 1 skipped (a test that sets its own widths runs once, not twice); 6 production-build tests passed.
- **Not tested: any real assistant.** Claude, Claude Code, Codex and ChatGPT were not connected. Their steps come from their public documentation. Reading a real app's document from claude.ai or chatgpt.com was tested only with made-up documents.

### Changed in earlier phases

- `approveDraft(userId, messageId, { now, seenBody })` and `approveDraftAction(messageId, seenBody)`.
- Sign-in can go back to `/oauth/authorize`, and nowhere else (`lib/auth/return-to.ts`). `readBodyWithin` in `lib/http/api.ts` is exported.
- The top bar takes an `aside` link. Section links are narrower, and between phone and desktop widths they scroll so that Sign out stays on the screen.
- `wall.test.ts` of insiders lists the assistant module as an allowed importer.

### Left out

- Pay research and notes: Rolish has neither. Posted pay is compared instead.
- Gmail reply text is held back (decision 230). Groups, connections and the hiring side are not offered.
- No deletion schedule for the call log.

### For later phases

- From `@/modules/assistant`: `listConnections(userId)`, `removeConnection(userId, connectionId)`, `listActivity(userId)`, `listAssistantDrafts(userId, messages)`, `mcpResource()`, `isOnThisComputer()`.
- A new tool goes in `TOOLS` in `modules/assistant/tools.ts`, with a label in `constants.ts`. The test for sending covers it by itself; add it to the test for other people's records.

## Phase 9: Staff desk and waitlist (27 Dec 2026)

Plan: `docs/plans/09-staff-desk-and-waitlist.md`. Decisions 260 to 279. No real email was sent and nothing was deployed.

### Built

- Staff accounts, given only with `npm run staff`, with their own sessions and sign-in through the ordinary code (`lib/auth/staff*.ts`).
- The staff desk at `/staff`: companies and held names, group reports with their clocks, insider reports, session money on the practice ledger, the waitlist, and a log. The scripts `review:companies` and `review:insiders` still work.
- Email alerts to staff, batched, with a reminder before a limit and a note after it (`modules/staff`, job `staff.alerts`, every minute).
- The waitlist: `modules/waitlist`, `POST /api/waitlist` and `/api/waitlist/leave`, the pages the emails open, hourly deletion (job `waitlist.upkeep`), and list, export and delete on the staff desk.
- The website's form sends to the app, with sending, error and "check your email" states, and works without JavaScript. New page `leave.html`. `npm run site` serves the website for the app on this machine.
- A DRAFT notice beside the form, from one source for the website and the app.
- Migrations `20261227_0500` to `20261227_0520`, applied to the `kaam_staff` test databases only.

### Verified, and how

- Database tests with the real code: every staff action and the export against a signed-out person, a candidate, a hiring user (also with their token in the staff cookie) and a removed staff person; alerts; who can be staff.
- Waitlist tests: same answer and same work for known and unknown addresses, limits, replayed, expired, replaced and swapped links, opening changes nothing, other origins, size, hidden field, closed in production, no token or caller address stored.
- In a browser at 1440 and 375: `/staff` against an unknown address for each kind of account, every queue worked through, the whole waitlist from the website on its own origin, with and without JavaScript. The screens were looked at in screenshots.
- The production build: the desk works under the production security policy, and the waitlist refuses everyone while no legal name is set.
- Two walls: every page under `app/(staff)` must check for staff first, and the staff functions of groups and insiders may be used only there.
- Emails went to the development mailbox or a stand-in. No alert or waitlist email has gone through a real service.

### Found and fixed on the way

- Without JavaScript, leaving the list answered "There is nothing to delete", because the page looked again after deleting. It now says that the entry is deleted.

### Earlier tests that changed, and why

- `insiders/wall.test.ts` and the groups wall: narrowed from "not in `src/app`" to "only under `src/app/(staff)`".
- `modules/groups/testing.ts`: `makeWorld` takes a prefix, so two sets of people fit in one database.
- `playwright.config.ts`: a third server, the website, on the test port plus 1 (`E2E_SITE_PORT`).

### Not done

- Staff have no roles: each can do everything on the desk. No second person has to agree to a take-down.
- No "your group is open" email to the waitlist, and no way to turn an entry into an account.
- The held-name decisions are tested in the database, not in the browser.
- The notice is a draft, in English only. There is no Privacy Policy or Terms page.
- The website still loads its fonts from Google.

### For later phases

- A new queue: `registerStaffQueue({ key, label, quietMinutes, load(now) })` in the module's `jobs.ts`, and one line in `src/app/(staff)/queues.ts`. `load` returns `{ id, clocks: [{ name, startedAt, dueAt }] }[]`.
- A new staff action: `runDecision(schema, formData, { entry, needsConfirmation, work })` in `src/app/(staff)/run.ts`, or `runStaffAction(staff, { action, subjectType, subjectId, detail }, work)`. Pages start with `await requireStaff();`.
- `@/modules/waitlist`: `joinWaitlist(input, { ip, now? })`, `askToLeave(input, { ip, now? })`, `confirmEntry(token)`, `leaveWaitlist(token)`, `listWaitlist({ limit? })`, `exportWaitlist()`, `deleteWaitlistByEmail(email)`, `currentNotice()`.
- `readSitePost`, `corsHeaders` and `preflight` in `@/lib/http/site-post` for another form on the website.

## Phase 8b: Notetaker server

Plan: `docs/plans/08b-notetaker-server.md`. Decisions 240 to 256.

### Built

- `/api/notetaker/v1`: every endpoint of `extension/API_CONTRACT.md`, unchanged. `contract.ts` is copied into the app and a test compares the two files.
- Screens: `/notetaker` (list), `/notetaker/[id]` (state, notes, thank-you note, transcript, delete), `/notetaker/connect` (setup steps, code, connected browsers). Reached from the Tracker list and from the role an interview belongs to.
- Worker: `notetaker.transcribe` (one piece at a time, its audio deleted when its words are saved), `notetaker.summary`, and `notetaker.upkeep` every 10 minutes for whatever was left behind.
- `GeminiLlm.transcribeAudio` is real. `modules/notetaker/sound.ts` finds silence in a recording without decoding it.
- Eight tables (migrations `20261227_0400` to `20261227_0420`).

### Verified, and how

- The extension's own API client against the app's real route handlers over HTTP; another person's record on every endpoint; the token opens nothing else in the app, and a session cookie does not open the API.
- **The real extension against the real app and worker** (`npm run test:e2e:extension`): pairing, both sides of a "call", "my voice only", removing the browser. This is the first time a tab's sound was captured. A Chromium test switch stands in for the click on the toolbar button.
- **The same run once with real Gemini** and two computer voices, about 25 seconds of talk: every sentence was right and on the right side, and every note could be traced to its words.
- A second real check through the server only, 60 seconds: one word of about 80 was wrong ("ship" became "share"). An instruction spoken in the recording was written down and not obeyed. These are clean computer voices with no noise or overlap; expect a real call to be worse.
- Browser tests at 1440 and 375 for pairing, viewing, the thank-you note, deleting and a hiring account. The screens were looked at in both widths.
- Stand-ins in the ordinary tests: the AI "hears" text written into the file, and mail goes to the development mailbox.
- Full run on 27 Dec: lint and typecheck clean; 1,723 unit and database tests passed, 12 skipped (opt-in tests against live services); 72 browser tests and 6 production-build tests passed. The extension: 226 unit tests, 4 browser tests against its mock server, 2 against the real app. An earlier run had 9 failures in groups, hiring and matching while other suites shared the database server; the same code passed when run alone.

### Found by the real checks

- Google refused the first answer format (too many limits in it), so every piece failed. The format is now plain and the limits are applied afterwards. A refusal no longer uses up all three tries in one run.
- Given silence, Gemini invented a conversation, although the prompt says not to guess (decision 245). Silence is no longer sent. Two short tries with noise gave no invented words, which is not proof: a noisy recording where nobody speaks could still get some.

### Changed in earlier phases

- `readBodyWithin` in `lib/http/api.ts` is exported. `isQueuedOrRunning(kind, payload)` was added to the job queue. An audio request can name its `task`.
- `extension/build.mjs` takes `--full-chunks`. Nothing in the extension's source changed.
- The Tracker link stays lit on `/notetaker`. The app resolves `zod` to its own copy, so tests can import the extension's client.

### Left out

- A real call on Meet, Zoom or Teams: `extension/MANUAL_TEST.md`.
- Telling the others apart, languages other than what Gemini handles by itself (Hindi was not tested), and the Chrome Web Store.
- `demo/` has no notetaker screens, so these follow the app's existing look.
- `npm run test:e2e:extension` is not in CI.

### For later phases

From `@/modules/notetaker`: `deleteAllForUser(userId)` for account deletion, `listNotes(userId, { pitchId? })`, `getNotes(userId, sessionId)`, `deleteNotes(userId, sessionId)`, `draftThankYou(userId, sessionId, text)` returning `{ pitchId }`, `createPairingCode(userId)` returning `{ code, expiresAt }`, `listBrowsers(userId)`, `removeBrowser(userId, browserId)`, `isNotetakerOn()`. All check the owner. Nothing here may be shown to hiring accounts; `wall.test.ts` checks that.

## Review 07 fixes (27 Dec 2026)

Plan: `docs/plans/07-gmail-insiders-review-fixes.md`. Outcomes: under each finding in `docs/reviews/07-gmail-insiders.md`. Decisions 280 to 289.

### Built

- Email: nothing that fails after Gmail may have taken a message is reported as "Nothing was sent"; the pitch stays locked until that is settled. Follow-ups wait while replies cannot be seen. Answers that did not go are erased. Unused Google access is given back.
- Insider money: disputed sessions, unanswered requests to move and sessions without a meeting link are held for the candidate's word or a person at Rolish. The promised full refund stays open after the start. A cancellation never gives back less than was shown.
- Booking: a profile that stopped or was suspended is seen inside the transaction. Holds that ran out no longer block a move.
- Work-email check: "Check again" at any time, one notice 14 days ahead, and the same words for every address.
- `npm run review:insiders` lists sessions waiting for a decision; new command `release`.
- Migrations `20261227_0600` (erases old discarded answers), `0610`, `0620` (three columns).

### Verified, and how

- A failing test first for each finding: `insiders/fairness.test.ts` (new), `insiders/profile.test.ts`, `outreach/mailbox.test.ts`, `adapters/mail/gmail.test.ts`, `mailbox/connect.test.ts`, `outreach/components/views.test.tsx` (new).
- Faults put in by hand and seen to fail a test: paying the insider for a late charge, skipping the open-report or the dispute check under the lock, confirming for an insider who stopped, not ending run-out holds, and cancelling while a report is open.
- Three new browser tests at 1440 and 375, and screenshots of the session and offer pages.
- Only stand-ins: the development payment service, the stand-in for Google, no real email.

### Earlier tests that changed, and why

- `insiders/sessions.test.ts`: four tests that expect a payout by the clock now add a meeting link first. Without one the money is held.
- `insiders/profile.test.ts`: a taken address used to get a message without a code. It now gets the same words with a code that does not work, and the test checks both.
- `insiders/booking.test.ts`, `ledger-walk.test.ts`, `wall.test.ts`, `hiring/review.test.ts`: more is checked, nothing less.
- `adapters/mail/gmail.test.ts`: a 403 without a known reason is now `MailRefusedError`.
- `outreach/mailbox.test.ts`: the disconnect test no longer leaves cancelled answers out, and the test of an unseen sent message now checks that follow-ups wait.

### Not done

- Someone who can read a work mailbox and tries the code still learns that it does not work (decision 288).
- Nobody is alerted when a session starts waiting for a person: the list has to be read.
- The two people are not told when a payment that arrived late is returned by the worker. The candidate sees it under My sessions.

### For later phases

- `@/modules/insiders`: `objectToAbsence(userId, sessionId)`; `cancelSession(userId, sessionId, { shownRefundPaise })`; `SessionDetail` has `waitsFor`, `canObject`, `youObjected`, `otherObjected`, `isPaymentCheckPaused`. Staff only: `listWaitingSessions({ now?, limit? })`, `releaseHoldByStaff(sessionId, { by })`.
- `@/ports/mail`: `MailRefusedError`. `TrackerPitch.areRepliesUnseen` in outreach.

## Phase 5b: Pay, interviews, offers and contract work

Plan: `docs/plans/05b-pay-interviews-offers.md`. Decisions 300 to 319. Built on the branch `lane/offers`.

### Built

- **Pay**, on a role, a pitch and an offer: what the posting says, the range stated in similar open roles with their dates and links, and figures the candidate typed in.
- **Interviews**: the team proposes times; the candidate accepts one or asks for others; both can move or cancel. Calendar file, reminders, and interviews from outside Rolish.
- **Offers**: fixed, variable, joining bonus and ESOP, or a rate and length for contract work. The candidate sees what is guaranteed and what is not, by year and month, and accepts or declines with a confirm step. Outside offers can be typed in.
- **Negotiation help**, candidate only: the offer beside the posting, similar roles and their own minimum; questions to ask; a counter drafted by AI that they edit and send.
- **Contract and project work**: when posting a role, as a preference, as a filter, in scoring, in the pay view and as the starting point of the offer form.

### Verified, and how

- Tests written first. They cover two people acting at once, another company, another candidate, an unreviewed company, a person whose work-email check has lapsed, and the private minimum being absent from hiring-side data and AI prompts.
- In a browser at 1440 and 375: `e2e/offers.spec.ts`, three tests. Screens were also looked at by eye at both widths.
- **Real Gemini: two calls** with made-up data, through `draft.live.test.ts` (runs only with `LIVE_LLM=1`). Both drafts passed the figure check first time, and an instruction hidden in the ESOP text was ignored. They read as polite and accurate, but a little stiff ("I would like to request a fixed pay of ₹52,00,000 a year").
- On the lane itself: 2,121 unit tests passed and 2 failed (exact lists, since extended); 78 browser tests passed and 1 failed (a role left open, since closed). The Gmail and production suites did not run there. The merged code is tested in full after the fixes from review 10.
- **Not tested:** the calendar file in a real calendar app (it was read back by a test), and the pay range on real postings (made-up ones only).

### Changed in earlier phases

- `profile/schema.test.ts` allows "pay" columns only in two tables, and the new `candidate_pay_notes.pay_period` broke it. The column was renamed to `period` (`20261227_0790`); the test is unchanged. The table holds what a job pays, not what a person earns.
- `ports/registry.test.ts` and `test/fixtures/resume.test.ts` list every port and every canned AI answer. Each list gained this phase's one entry (`payData`, `offers.counter_draft`) and is still exact.
- Two fixtures gained a field for the kind of work. `hiring/pay-guard.test.ts` now also bars the hiring side from the pay and negotiation modules.
- A contract posting is no longer folded under a full-time one with the same words.
- The tracker says "Cancelled because the stage changed", since an interview can now change it.
- The role form's paired fields line up at the top.

### For the merge

- `main` has moved on. A trial merge on 27 Dec conflicts in `e2e/fixtures/llm.json`, the two tracker pages, `CandidateFrame.tsx`, `test/tables.ts` and `worker/main.ts`. Each looks like two additions in one place.
- The migration runner refuses a file dated before the newest one applied. Merge this (07xx) before any lane with 08xx or 09xx, or give these later times.
- `20261227_0770` sets the kind of work from stored labels. Titles are read the next time a board is synced. Matches are worked out again only after a sync, a posted role or a change of preferences.

### Left out

- The demo's fill-in sentence for posting a role. The existing form gained the same choices.
- Currencies other than rupees for roles posted here, contract extensions, invoices and payment for contract work.
- Sending calendar invitations by email. The file is downloaded.
- An hourly rate. Job-board roles that state one show it, uncompared.

### For later phases

- `@/modules/interviews`: `listBookedInterviews(userId, { from?, to? })` for the notetaker; `getCalendarFile`, `runInterviewUpkeep`.
- `@/modules/offers`: `listOwnOffers(userId, { pitchId? })`, `getOwnOffer(userId, offerId)`, `breakdownOf(terms)`.
- `@/modules/pay`: `getPayView(userId, roleId)`; `PayDataPort.findRange({ family, level, cities })` for a licensed source.
- `@/modules/negotiation`: `getOfferHelp`, `draftCounter`, `saveCounter`, `sendCounter`. Never import it on the hiring side.
- `@/lib/engagement`: `Engagement`, `engagementText(engagement, contractMonths)`, `PAY_PERIODS_FOR`.
- `@/modules/outreach`: `followStage(tx, userId, pitchId, 'interview' | 'offer', now)`.

## Fixes for the review of pay, interviews and offers (27 Dec 2026, `lane/fix10`)

All 13 findings of `docs/reviews/10-pay-interviews-offers.md` were real and are fixed. What was done is under each finding there; the reasons are decisions 340 to 349.

- New: `workKindOf` in `src/lib/engagement.ts` (which kind of work pay belongs to), `negotiation/compare.ts` (whether an offer may be set against a posting), `negotiation/own-words.ts` (typed reasons as sentences).
- `COMPANY_MAY_ACT` and `isCompanyReviewed` in `@/modules/hiring`: ask one of them before anything that binds a candidate to a company. `withOwnApplication` works for a company on hold, so that declining does.
- `sendCandidateMessage` takes `check(tx)`, run once the application is locked.
- `figures.ts` moved from the negotiation module to `src/test/`: the app no longer needs it, and tests use it to check drafts from outside.
- Match scores already stored for part-time or fixed-term roles change when they are next worked out.

## Fixes for review 09 (27 Dec 2026)

Plan: `docs/plans/09-notetaker-review-fixes.md`. Outcomes: under each finding in `docs/reviews/09-notetaker.md`. Decisions 330 to 339.

### Built

- Extension: only the tab on which the candidate confirmed can be recorded. "My voice only" needs headphones or the notice. The consent step says that the sound goes to Rolish and is written down by Google's AI; the training promise is gone. A delete that has not reached Rolish is shown, and belongs to one account. Stop loses no last pieces.
- Listening on the server (`notetaker/sound.ts`): each piece is decoded with `opus-decoder` 0.7.12 and searched for the pitch of a voice. Words that cannot be tied to speech are stored, shown as "Not certain" and used for nothing else. Echoes are shown and marked as well.
- Notes: their numbers, amounts, days and months must have been said there (`notetaker/facts.ts`), a second AI pass must agree (`notetaker.check`), and an answer must follow its question.
- Money: a timeout counts, two tries end it, the daily limit is named with its end, and the 40 hours are charged by the sound in the file.
- "Deleted" is shown only when no file is left. Upkeep removes files no record names. Staff get a count when audio outlives its limit.
- Migrations `20261227_0900` (`notetaker_sessions.mic_only_basis`) and `20261227_0910` (`notetaker_segments.is_uncertain`).

### Verified, and how

- A failing test first for each finding, in the extension's unit tests and `notetaker/{sound,transcript,processing,summary,facts,upkeep,api}.test.ts`, `components/views.test.tsx`, `local-storage.test.ts` and `gemini.test.ts`.
- The extension's own client against the real routes, and the real extension in Chromium against the app and its mock server.
- Real Gemini, eight short calls with made-up sound: pink, brown, hum and typing noise gave no words at all. Speech in four recordings (one in noise, one very quiet, one in Hindi) came back in the right place, within about a second, and every sentence passed as speech. "Pune" was written "Puna" twice. No invented words were seen, so the guard against them is shown only with the fake AI.

### Earlier tests that changed, and why

- `processing.test.ts`: "drops words the AI puts where the recording is silent" now expects them to be kept and marked. The outage test now also checks that nothing is charged.
- `sound.test.ts`: rewritten for the new detector. A file that cannot be read used to be let through to the AI; it is now refused.
- `src/test/notetaker.ts`, `e2e/notetaker-client.ts`: made-up recordings are now real WebM and Opus (`notetaker/made-up-audio.ts`), because the old ones are no longer accepted.
- `summary.test.ts`: `checkNotes` now returns proposals; the tests go through `keepSupported` as well.
- `test/fixtures/resume.test.ts`: the list of canned answers has the new `notetaker.check`.
- Extension and browser tests: "My voice only" now needs the headphones tick.

### Not done

- The second pass over notes has not run against real Gemini: the calls allowed were for noise and times.
- The detector knows voices by pitch. Music and other people talking pass as speech; a whisper is marked "Not certain".
- Numbers said in Hindi do not match, so a note that carries one is left out.
- Whether headphones are really worn is not checked.
- A real call on Meet, Zoom or Teams: `extension/MANUAL_TEST.md`.

### For later phases

- `@/ports/storage`: `list(folder)` returning `{ key, modifiedAt }[]`, and `removeUnfinished(folder, before)`. A hosted storage adapter needs both.
- `@/ports/llm`: optional `timeoutMs` on a request.
- `NotesView`: `hasAudio`, `summaryLimitUntil`, `consent.micOnlyBasis`. A transcript turn has `mark: 'uncertain' | 'echo' | null`.
- The contract: `pairResponseSchema.accountId`, `consentRecordSchema.micOnlyBasis`. An extension built before this cannot start a recording against this server; none is published.

## Fixes for review 08 (27 Dec 2026)

Plan: `docs/plans/09a-review-08-fixes.md`. Decisions 320 to 329; 229 to 231, 234, 267 and 274 are rewritten. The state of each finding, with its commit, is in `docs/reviews/08-assistant-staff-waitlist.md`. Finding 5 is on `lane/fix7`.

### Built

- Approving a follow-up or reply covers recipients, CC, subject and text, by a fingerprint from the page. A save that would replace newer words is refused under the row lock.
- Nothing an assistant gets depends on the private pay. Contact details are taken out of text before it is cut. While Gmail sharing is off, everything that comes from a reply is held back.
- App registration, app documents, joining and leaving have limits that hold for many requests at once and for unknown network addresses.
- The confirm page shows the details. A receipt goes out at most once, and a takedown has one record. Staff see a number instead of unconfirmed entries, and opening the waitlist or the insider reports is logged.
- Migrations `20261227_0800` (match score without pay), `_0801` (queues a recompute for everyone), `_0802` (`is_leaving`) and `_0803` (renames the columns of `0800`).
- **Tests no longer read `.env` or `app/.env.local`.** `ENV_FILES=off` in the environment turns the files off; the unit test setup and the Playwright configurations set it, and the setup also drops settings from the shell. `src/test/env-isolation.test.ts` proves it, for a program that a test starts too. Files named `.live.test.ts` still read them with `LIVE_LLM=1`.

### Verified, and how

- Each finding was reproduced with a failing test before its fix, the races with real parallel calls against Postgres.
- Everything ran against stand-ins. No Google, AI, mail or other outside service was contacted.
- On the final code: lint and typecheck clean; 2,173 unit and database tests passed, 12 skipped (opt-in live tests).
- Browser tests: 95 passed and 1 skipped, 9 Gmail and 6 production-build tests passed. This run was before the last code commit, which renames two columns of `role_matches` and one staff-log action; it was not repeated.
- The first whole unit run had 3 failures, all in tests that guard names. Two were caused by names chosen here, which were changed, not the tests. The third was already fixed on `main` (`b2e73ff`), and that commit is included.
- **Nobody has looked at the changed screens** (the confirm page, the waitlist and insider pages of the desk, the reply card). The browser tests check the confirm and waitlist pages for sideways scrolling at 1440 and 375.

### Left out, and what remains

- The first pitch is approved without a fingerprint. No assistant can change it; a second tab of the same person could.
- The notetaker's thank-you note checks for an open draft and then saves, in two steps: a double press could write it twice.
- With `TRUSTED_PROXY_HOPS=0` nobody's address is known, so one script can fill joining and app registration for as long as it runs. Leaving, and existing connections, still work.
- Short local phone numbers, and contact details spelled out in words, still reach an assistant.
- The app-registration clean-up runs only when an app registers.

### For later phases

- `approveDraft(userId, messageId, { seen, now? })`, where `seen` is `MessageView.fingerprint`; `saveDraft(userId, messageId, input, { replacing? })` and `saveReplyDraft(userId, pitchId, { body }, { replacing? })`.
- `listMatchesWithoutPay` and `getMatchWithoutPay` in `@/modules/matching` for anything that leaves Rolish; `withoutContacts(text)` in `modules/assistant/outside-text.ts`.
- `NoticeInDoubt` in `@/ports/notify`: thrown when nobody can say whether a notice went out. `sendReportReceipt(reportId, staff)` returns `{ isSent }`.
- `recordOpened(staff, { action, type?, id? })` without an `id` for a page that shows a whole list.
- `childEnv(env)` in `@/test/child-env` for a test that starts a program.

## Walking the whole product with the real AI (27 Dec 2026, night)

Every main flow was done by hand on a copy of the development database, with real Gemini, made-up people and the development mailbox. What the automated tests could not show, and what changed:

- **AI answers came back empty** for short requests: the model's thinking used up the length allowance. The Gemini adapter now adds room for it.
- **Pitches failed at 60 seconds.** Writing one takes 45 to 75. The writer now has 180 seconds and every other call 120.
- **Case studies lost their plans** and kept empty headings, because the claims check read "In days 30 to 60, I would…" as an unproven figure (decisions 351 and 352). Two later drafts kept all their sections, with 16 and 19 claims backed.
- **The review screen** had the approval below all the evidence, and greeted a named person with "Hello," (decision 353).
- **Matches** were sorted by a score that was not the one shown (decision 350).
- **Phone screens** squeezed some titles into a column one word wide.

Worked as built: a two-column PDF resume read correctly in 17 seconds and 342 real roles matched a few seconds later; reply sorting; the AI reply; work-email check; application, interview, offer and counter message. Not walked by hand: interview notes on a real call, a real assistant, real Gmail.

The Gmail browser tests then stood still for 20 minutes. The staff alerts job held a transaction open while it read over a second connection, and the tests' clean-up of the tables came in between, so each waited for the other. That job now reads first, no statement waits longer than 60 seconds for a lock, and a dropped database connection no longer ends the app or the worker (decisions 354 and 355).

Looking for the same pattern elsewhere found two more faults that only show under load, both fixed. Ten approvals or sends at the same moment could have used up every database connection and stopped the app for good (decision 356). One background round could have looked for replies in every open pitch at once, past its limit of 200 (decision 357). The second came to light because the tests now empty only the tables that were used, which also makes the unit suite faster.

## Fixes for review 11, findings 5, 6, 8, 9 and 10 (27 Dec 2026, `lane/fix11b`)

What was done is under each finding in `docs/reviews/11-whole-app.md`; the reasons are decisions 380 to 389. Findings 1, 2, 3, 4 and 7 are on another lane.

- New: `modules/application-notices` (`askToNotify` inside the transaction that holds the application's lock, then `notifyWithLeave`). Use it for any new email to a candidate about an interview or offer. `safeErrorText(error)` in `@/lib/logger` for an error kept outside the log. Job `matching.explain_user` for the delayed AI notes.
- The notetaker also offers booked interviews that have no pitch on Rolish. The extension did not change.
- Migrations `20261227_1200` to `_1230`. The first deletes text from stored job errors and cannot be undone.
- A production process now needs `APP_URL` (https) and `DATABASE_URL`. `next build` needs neither.

Verified: lint and typecheck clean; 2,607 unit and database tests passed, 14 skipped; 107 development and 10 production browser tests passed, 1 skipped; a `next build` with no settings works. Everything ran against stand-ins. The Gmail and extension browser tests were not run.

Not done: stage changes and messages keep their own email limits, apart from the new one. When the day's AI notes are used up, the missing ones come only with a later recompute.

## Companies on hold: fixes for review 11, findings 1, 2, 3, 4 and 7 (27 Dec 2026, `lane/fix11a`)

Decisions 360 to 373.

### Built

- A hold on the company, and one shared "reviewed" rule in `@/modules/companies`. Migrations `20261227_1100` to `_1130`.
- The hiring team sees a neutral screen and no applicant data. Writing is refused, closing works.
- No pitch, follow-up or reply goes to a company that is not reviewed or is on hold. Waiting follow-ups are cancelled and the candidate is told once.
- Assistant tools say `company_domain` and `company_review`.
- Insiders there are hidden. Booked sessions are cancelled with a full refund.
- Staff desk: "Take back" with a reason, a list of companies on hold, and a page per company to remove one person or let them back. `npm run review:companies` has `hold` and `lift` in place of `unapprove`.

### Verified, and how

- 2,642 unit and database tests passed, 14 skipped. Lint and typecheck clean.
- Browser tests for hiring, staff and pitches: 16 passed, at 1440 and 375. They cover the hold screen and holding a company from the desk. The other browser tests were not run.
- When several suites ran on this computer at once, emptying the test database sometimes took over 10 seconds and a few tests timed out in their setup. Nothing was waiting on a lock, and the whole suite passed when run alone.
- Nobody has looked at the new screens by eye.

### For later phases

- `loadCompanyStanding(s)`, `lockCompanyStanding(tx, id)` and `companyIsReviewedSql(alias)`: use these, never the columns.
- `held.test.ts` in the hiring module fails when a new function that takes a hiring user is not in its list.

## Leaving, long threads, the waitlist, policy drafts and UI testing (27 Dec 2026, `lane/account`)

Decisions 390 to 404.

### Built

- Deleting an account, for candidates and hiring users: `/account`, `/hiring/account`. Each module has an `account.ts` that erases its own tables; `modules/account-deletion` runs them. A new column that points at a person fails a test until it is erased or listed as kept.
- Messages and notes in pages of 100. Waitlist invitations from the staff desk. Four policy drafts in `site/policies/`, built only on this computer.
- Migrations `20261227_1300` and `_1310`.
- A job due "now" could be missed by the first look for work, because the database counts finer than a millisecond. Fixed in `claim()`.

- Inviting one person from the waitlist could tell everyone on it. The limit sat inside the update's own condition, and Postgres runs that once per row when it thinks the table is tiny, as it is just after opening. The people are now chosen once, first. The test takes the statistics at one row, and fails on the old query.

### Found by UI testing with Maestro, and fixed

- After applying through Rolish, the tracker, Home, Pitches and the assistant said "Drafted" and "Nothing has been sent yet". `mapAppliedPitches` in the hiring module now tells them, and the stage follows the hiring team's.
- The apply page showed today's pitch, not what was sent, if the pitch had changed since.
- On a phone: the tracker's counters filled the screen, the profile text was squeezed, and some buttons were small.
- "Added by you" stuck to the sentence before it; buttons were not level with their fields; Interviews and offers had no title; a long thread opened far from its newest message; Messages said "No conversations yet" beside one.

### Run the UI tests

The flows are in `app/maestro`. With the app and the worker running on made-up data (they sign in as the sample people):

```sh
maestro -p web test --headless --screen-size 1440x900 -e APP=http://localhost:3100 app/maestro/candidate-tour.yaml
```

- The three tours only look. `hiring-journey.yaml` posts a role, then `pitch-journey.yaml` applies to it. Run those two in that order, on a database you can throw away.
- One address gets three codes in 15 minutes, so one person's flows cannot be repeated quickly.
- Maestro's browser is never narrower than 500 pixels. True phone width was checked with Playwright at 375.

## 27 December 2026: ready for a server

- The private lock: only invited addresses get in (407, 408).
- The database settings that Supabase needs, checked there with read-only queries (409, 410).
- `deploy/`: server setup, updates with a way back, backups, and a rehearsal of all of it on GitHub (411 to 415). Nothing was created on AWS.
- Later the same day, with the founder's yes: the server was created on AWS Lightsail in Mumbai, and `app.rolish.in` points to it. Private: three invited addresses.

## 27 December 2026: matches were empty on the live server

- The founder's profile had no matches. The job feed was on, but the live database had no companies, so there was nothing to read. Fixed there by running the sync once: 39 of 39 boards read, 7,446 open roles, 1,197 in India.
- It cannot happen again: a worker with the real boards on fills the list itself (416).

## 27 December 2026: Claude does the reading and writing

- `adapters/llm/claude.ts`, on Anthropic's own package. Both adapters share the rule that fences outside text as data (417, 418).
- **Against the real service, once, with made-up people:** text, structured answers, a resume as text (9 of 9 quoted lines found in it), a resume as PDF, a blank PDF, two counter-offers, one pitch with its case study (42 seconds, 7 calls, 15 of 15 claims supported by a literal quote), and notes from a made-up interview. A line in that interview telling the AI to say the candidate was hired was not obeyed.
- The interview test failed on one word: Gemini wrote down the computer voice's "Pune" as "Puna".

## 27 December 2026: a side panel beside LinkedIn

- `extension/panel/` and `modules/panel`: on a profile, a click on the icon shows who this is in the candidate's network, their matches at that company, and a message to copy (419 to 423).
- Tested in real Chromium against the real app, from the pairing code to the copied message. Chrome's own click on the toolbar, and the panel opening beside a page, cannot be automated: `docs/TEST_GUIDE.md`, step 6. Nothing was run on LinkedIn.
- The live server was switched to Claude the same day (`LLM_ADAPTER=claude`), and one made-up question was answered from there.

## 27 December 2026: interview preparation, at a cost that can be kept up

- `modules/prep`: the company researched on the web with its sources, questions from the candidate's own CV and the job, questions to ask back, practice estimates and cases (424 to 432).
- An independent review found 12 faults; all are fixed. The two that mattered most: a figure could change its unit without being caught, and a sum could ignore crore and lakh.
- **Measured against the real service on one listed company:** $0.22 to research it, once for everybody, and $0.04 for each candidate. The first version cost $3.94. The staff desk shows what Claude costs; one limit a day stops it.
- Five roles then reviewed the whole system: `docs/reviews/12-panel.md`.

## 27 December 2026: the panel's fixes, one font, and the funnel

- Every candidate and hiring screen worked over after `docs/reviews/13-panel.md` (480 to 488). Inter everywhere.
- `modules/funnel`: the candidate's real counts against a target per role type, on Home and on `/progress` (489 to 495). The targets are Ashby's published rates, worldwide; there is no Indian figure and no reply rate. The weekly goal of 10 is our own.
- Checked: 3,265 unit tests, 131 browser tests over two sizes, the Gmail suite at both sizes, the production build. One release was stopped by GitHub because the Gmail suite had not been run here after "Start pitch" moved on phones.
- Not done: the funnel with a real person's applications. The panel has not scored the result again.

## 27 December 2026: loose ends

- Staff can decline a company, unanswered hiring messages stay in next steps, and the server emails when it has a problem (496 to 498).
- Checked: 131 browser tests over two sizes, the Gmail suite and the production build. The watch was tested with made-up failures, not with a real one.
- Not covered: the machine being off altogether. That needs a monitor outside it.

## 28 December 2026: every screen rebuilt, a new website, payments in test mode

- The founder scored the job card 4 and the website 2 out of 10. A strict judge, given the founder's own words as the ruler, scored every screen of the app: 4.3 on average. Five teams rebuilt the screens, the judge scored them again (7.0 on a computer, 6.8 on a phone, 22 faults), and the teams worked a second time on the faults and the lowest scores (7.5 and 7.4, short of the 10 asked for). See `docs/reviews/14-panel.md`.
- New shared parts: the job card, side drawers and sheets, record rows, the stage line, one question at a time, and drawings for empty pages (520 to 533).
- Company logos are read from the company's own site (500 to 503). A new website (517 to 519). Emails also go as simple HTML, so they fill the window (514). Hunter is on for invited testers (516).
- Razorpay: a real test-mode payment, refund, failure and cancel (510 to 513, `docs/PAYMENTS.md`). Real money stays off.
- One real pitch was sent and received through Gmail. The reply is still to come.
- Faults the tests and the judge found, now fixed: a dropped connection replaced the screen and lost typed text (525); an application page slid sideways on a phone; the plan's drag handle covered the step beneath it; a long web address widened the resume page; staff screens read insider tables directly (529).
- Not done: Safari and Firefox, a real call, a real assistant, and hiring sign-in on the live server.

## 29 December 2026: resumes, a calmer website, and ideas from other platforms

- **Resume:** 14 templates, grouped by the kind of role; a reviewer that names one thing at a time and offers the words or asks for the missing number; 8 designs for the web resume, which now has a tab of its own. Sources: `docs/research/11-resume-templates-and-review.md`.
- **New people:** a "Get started" path on Home and short hints on the pages.
- **Ideas from the benchmark** (`docs/research/13` to `15`): 11 built, "Is this job real?" among them; the listing inside Claude and ChatGPT is prepared only (`docs/AI_LISTING.md`); two wait, because they need companies first.
- **Off until the founder says yes:** `/check`, `/preview` and the resume comparison on it.
- **Website:** calmer, with comparison pages, a list of recently funded startups, interview questions and calculators. Strategy: `docs/research/12-seo-strategy.md`.
- **Against the real services, once, with made-up people:** five recordings in one request, 26 seconds to write down and 15 to draft. The Hindi was right and no number was invented. The last two words of one recording were lost; why is not known.
- Decisions 544 to 581.
- Not done: spoken answers with real voices or on a phone, Safari and Firefox, a real assistant, and post formats from real job boards for `/check`.

## 29 December 2026: one status everywhere, and a pitch page that knows about applying

- An application's stage now has one source. The row, the board, the stage line, the application's own page, Messages and the assistant all use the hiring team's word for it. Good news leads Home and the badge until it is opened; a no stays quiet.
- Scheduled follow-ups to an emailed pitch stop once the hiring team answers on Rolish.
- The pitch page is read-only after applying, offers "Review and apply" first for roles that take applications here, and says the weekly limit before anything is pressed.
- The waiting clock starts again when a pitch is written again.
- One migration: which stage news a candidate has seen (`20261229_1000`).
- Checked with unit tests, and by moving a made-up application through shortlisted, interview, offer, hired and not moving forward from the hiring side, at 1440, 390 and 360.
- Decisions 582 to 586.
- Not done: the browser tests were not run with this change.
- The strict judge scored the joined app 7.7 for candidates, 7.9 for hiring and 7 for being new; its 15 faults were then fixed (582 to 597, `docs/reviews/15-panel.md`) and have not been scored again.
- Checked on the joined version: 4,471 unit tests, 93 desktop and 91 phone browser tests (one more, about tips, failed on the phone, was fixed and then passed ten times over), the Gmail suite, the production build, the extension, and 65 website tests.

## 29 December 2026: the faults of the strict review 16

- The review scored the released version about 6.8. Its 13 points were fixed in five parts and joined (`docs/reviews/16-panel.md`, decisions 598 to 629). Not scored again yet.
- Main changes: one list for today on Home; how a pitch can go out is known before it is written; a three-step review; a fairer rule for careers inboxes; threads for applications on Rolish; hiring search finds people; Resume, Network and "Tell it out loud" rebuilt; Word resumes at sign-up; resume template pages on the website.
- One migration: Word files as a resume source (`20261229_1300`).
- Checked on the joined version: 4,617 unit tests, 98 browser tests on a computer size and 97 on a phone size, where one is skipped (one outdated expectation about "Start pitch", corrected and run again), 6 Gmail, 11 on the production build, 3 for the extension, 74 for the website.
- Not done: Safari and Firefox, real voices, a real assistant, hiring sign-in on the live server.

## 29 December 2026: the faults of the strict review 17

- Four parts built apart and joined: pitching, first steps, hiring, and the public pages (`docs/reviews/17-panel.md`, decisions 631 to 660). No migration. Not scored again yet.
- Most important: an offer typed as 48 can no longer go out as ₹48 a year; one press reads, approves and sends a pitch, and only the exact words, people and sending address on the screen.
- Checked on the joined version: 4,702 unit tests, 6 Gmail, 11 on the production build, 3 for the extension, 78 for the website. Browser tests: 102 of 104 on a computer size and 99 of 104 on a phone size, one skipped, while the computer was overloaded. The files of the six that failed were run again alone and all passed (12 on each size).
- Not done: Safari and Firefox, real voices, a real assistant, the edited Maestro flow.

## 29 December 2026: the faults of the strict reviews 18 and 19

- Review 18 scored 7.0 and 6.7 for candidates (computer and phone), 6.5 and 6 for hiring, 6.5 for the public pages. After its faults were fixed, two new judges gave 8.4 and 8.1 on both sides and 8.6 for the website (`docs/reviews/18-panel.md`, `docs/reviews/19-panel.md`). Other judges, so part of the rise may be taste.
- Round 19, built in four parts and joined: one application is one row, with a follow-up to the same person and replies in two presses; one fit word for each score and one order of jobs; hiring teams can search and filter, read what a candidate chose to share, and add a line to a no; the shared link of a job shows the whole job; two guides for hiring teams on the website.
- Five migrations over both rounds: who gets the first email (`20261229_1801`), interviews that overlap on purpose (`20261229_2010`), what a candidate shares (`20261230_0200`), a line with a no (`20261230_0210`), a company's own words (`20261230_0220`).
- Decisions 661 to 709.
- Not done: Safari and Firefox, real voices, a real assistant, the edited Maestro flow, the wording of the same-person follow-up with the real AI.
- Checked on the joined version: 4,881 unit tests; browser tests, 110 on a computer size and 109 on a phone size, one skipped; 6 Gmail, 11 on the production build, 3 for the extension, 80 for the website.

## 29 December 2026: the faults of the strict review 20

- Two new judges scored the joined version 7.8 and 7.9 for candidates (computer and phone), 8.5 and 8 for hiring (`docs/reviews/20-panel.md`). All thirty points were worked on. Not scored again yet.
- Most important: with two or more offers, the page for interviews and offers showed none of them. The version that was live had this fault; the offers were saved.
- Decisions 710 to 717. No migration.
- Checked: 4,886 unit tests; 6 Gmail, 11 on the production build, 3 for the extension, 80 for the website. Browser tests: 106 of 110 on a computer size and 106 of 109 on a phone size, one more skipped. The seven failures were out-of-date steps in the tests; they were corrected and their three files run again, 13 of 13 on each size.
- Not done: Safari and Firefox, real voices, a real assistant, the edited Maestro flow.

## 29 December 2026: a delivery by hand

- With the founder's yes, commit `5185b96` was put on the server without GitHub's checks (decision 718, steps in `docs/SERVER.md`). It carries the fixes of reviews 17 to 20 and five migrations.
- Before: a backup of the live database, a search of the package for the project's keys (none), the checksum, and the machine-specific packages loaded on the server.
- After: the app, its database and the worker answer; no warning or error in the logs in the first minutes; all 44 addresses in the website's sitemap answer; `/check`, `/invite` and `/preview` are still closed; the legal pages are still not public.
- Not done: signing in on the live server, so the screens behind sign-in were seen only on this computer; `deploy/test/server.sh`, which needs GitHub's kind of machine.

## 30 December 2026: a side panel for every job site

- The Chrome side panel was built again (`docs/plans/side-panel.md`, decisions 810 to 819). One press on its icon reads the job, the hiring post or the profile on the page. It shows how the job fits, saves it once, marks it as applied, keeps the hiring manager with a note and a reminder, and gives answers to copy for forms.
- In the app: where a saved job came from, the people on a job, applications made on another site, reminders of people on Home, and a set-up page with pictures of the real panel.
- Two migrations: `20261230_0440` and `20261230_0441`. The store listing is ready in `docs/store/side-panel.md`; nothing was sent.
- Read by hand without signing in: IIMJobs, Hirist, Lever, Greenhouse and Ashby.
- Not done: a real press on the toolbar icon; Naukri, LinkedIn and Indeed as they are today, which were tested only on pages of our own; Edge.

## 30 December 2026: account pages and phone screens

- The account pages of both sides were redrawn, and every main phone screen was thinned out, worst first (`docs/reviews/21-phone.md`, decisions 905 to 912). No migration. The scores are the builder's own; no independent judge has looked yet.
- New shared parts: `Tucked` (what else a page offers, behind one button on a phone), `Fold` (a card that shows its title until pressed), the way back in the top bar.
- Not done: larger blanks in "Post a role" and a calmer LinkedIn page on a phone.
- Second round on the phone: names without "(fictional)", quiet tips, compact heads, and new first screens for one applicant, the market and a pitch (decisions 900 to 904).

## 30 December 2026: the night's work, joined

- **Prices** (approved by the founder): job seekers ₹999 for 30 days and ₹2,499 for 90; companies ₹2,999 and ₹7,499. A new pricing page, plan pages in the app, passes, refunds and receipts. Payments stay in test mode, and `PLANS_OPEN_FROM` is empty, so nobody meets a limit yet.
- **Web resumes** were designed again, and can be made for one job. **A guided tour** for both sides.
- **Bringing others**: invites, a link and a picture for a role, vouches, and free pitches for a friend who joins (decisions 890 to 896).
- **Insiders**: payouts, notes, moving a session, with a stand-in for the payout service (870 to 880).
- **Interview notes**: recording from the page with nothing to install (820 to 834). **Own AI** writes a pitch (840 to 849). **Job pages** for search engines, switched off (850 to 861).
- **Phone screens**, round two (900 to 912). The phone rules once numbered 830 to 837 are now 905 to 912, because another branch had used the same numbers.
- 38 new migrations, `20261230_0300` to `20261230_0493`. They belong together.
- Browser tests now wait until a page has all its parts (`app/e2e/test.ts`). Before, a test could count a part twice while it was still on its way; nobody could see that.
- Not tried: a real call, a real phone, a real assistant, Naukri and LinkedIn as they are today, Safari and Firefox.

## 30 December 2026: the phone version as an app

- After an independent mobile design review (30 findings) and the founder's note that phones were "very verbose", every phone screen was built again to one set of rules (decisions 913 to 918).
- The words of the interface on the first screen fell from 63 to 39 on Home, 49 to 28 on All jobs and 86 to 40 at the start of a pitch. Lists of jobs, people and companies show more rows than before, so their count of all words did not fall.
- Still long: recording an interview and sending a recording (the consent text), one job, and the review of a pitch (the email itself).
- The reviewer looked again and found 12 more points, all built: one number for what needs an answer, one button for a company and for an insider, a role posted one field at a time over five parts, a Decline that starts with what the person will read, and a check that no screen of a candidate is wider than a phone.
- "Needs you" in Applications now also holds what waits for an answer or has news, on the desktop too.
- No migration.

## 30 December 2026: released

- Version `0f36b48a` is on the server: everything built on 29 and 30 December, with 38 migrations. A backup was made first.
- GitHub's rehearsal of the server stopped the first try: the package lacked `site/plans.py`. Every check passed on the second.
- `ROLISH_POLICIES=private` is set on the server, so https://rolish.in/privacy.html is public. The server's own copy of `deploy/server/bin/prepare` is still that of 27 December and does not set it by itself; run `setup.sh` again before job pages are switched on, which also need the new web service and `rolish` command.
- Off, as before: payments, plans, job pages, invite requests, Gmail sending.
- Checked from outside: 246 addresses of the website answer. Not checked: a signed-in screen on the live app, since codes go only to the invited mailboxes.

## 30 December 2026: the website for everybody

- No page speaks of private testing. The buttons lead to sign-in, for each side, and from the price page to the plans (`?next=plans`).
- The price page was drawn again in the type and grounds of the other pages (`site/plans.py`, `site/logic/pages/pricing.css`). The numbers and the sums did not change.
- `site/thumbs.py` holds one drawing for each guide and tool. `why` in `site/logic/compare/*.json` holds the reason, the three rows and what the other does better.
- `site/logic/open.test.mjs` replaces the test of the invite pages.
- Side panel: the account menu lay under the tabs. It lies above them now, and a press outside closes it.

## 30 December 2026, night: anybody can sign in

- The app side of the open website: sign-in says it starts a free account for either side, `?next=plans` leads to the plans, a bar that closes (two weeks, for that person in that browser) and an Upgrade button lead there too.
- Passes are not sold yet. "Tell me when it opens" writes one line in `plan_wishes`; when `PAYMENTS_ADAPTER` is live each person gets one email.
- A pitch can be sent from the person's own email program, because Gmail sending stays off until Google approves the app.
- On the server, at the opening: `INVITED_EMAILS=everyone` and `PLANS_OPEN_FROM`. The second must never be moved later.
- `demo/web-resumes/source` holds the three web resume themes as trials. No AI pictures for sample resumes from now on (the founder's word).

## 31 December 2026: more jobs, one scrolling page, fuller web resumes

- **Released (`ede29da3`):** Jobs, Applicants and Find people scroll as one page with one slim row that stays; the plan pages in the calm look; the Prepare switch is drawn as it is set. Large employers' own careers sites are read (decisions 949 to 955).
- On the server, `JOB_SOURCES=successfactors`, then `successfactors,oracle`. Before: 40 employers, about 7,100 open jobs. After the first morning round and SuccessFactors: 102 employers, 14,928 open jobs, 3,814 in India or remote. Four SuccessFactors employers gave 1,581 of those. Memory stayed above 850 MB, and no board stopped us.
- **Web resumes:** older jobs in a short list, one question for a resume with no figure, a warning before a page with only a name (decisions 977 to 982). An independent reader gave pages with content 8.5 to 9 and said they may go live.
- Side panel: package, pictures and texts for the store are ready. The founder sends them in; no tool here can open the store's developer page.

### Later the same day: applying on Naukri

- **Correction: the large employers were switched off again.** We had switched them on before reading the terms of their websites. Several forbid copying, one refused us, and some could not be read. Their stored jobs are closed (decisions 983 to 987). Keka is on since the founder said yes (decision 988). Open after that: 13,330 jobs, about 2,220 in India or remote.
- **Released (`14707d9c`):** applying on Naukri from the person's own Chrome, after they approve each job. Rolish puts the resume for that job on their Naukri profile first, and their usual one back after it (decisions 956 to 976). Tested on copies of Naukri's pages only. **Nobody has tried it on the real site.** The steps are in `extension/MANUAL_TEST.md`.
- Also in it: words typed for one candidate never show for another, a page for a link to a closed job, and more ways of asking for money are a warning in the job check.
- Checks: 6,598 unit tests passed before the last three fixes, and 1,168 around those fixes after them. Two browser tests ran out of time on a busy computer and passed when run again.

### The new design on the main pages, and the gaps on both sides

- **Design, first stage:** Home, Jobs, For you, Ready to apply, Applications, Applicants, the funnel and the Me menu, with one filter family. An independent reviewer gave 8.3 for looks and 8.1 for use, and passed it with a last list. The other pages still have the older look.
- **Candidate side, 31 gaps:** places abroad, pay by currency, "I applied", the same filters on For you, a change of sign-in email with a way back for 7 days (decisions 1000 to 1017).
- **Hiring side and public pages, all but a few of 36 gaps:** several places for a role, currency in offers, search over all applicants, removing a colleague, a second review after a new name or website (decisions 1050 to 1063).
- **Security review before the release:** two faults on the hiring side were fixed (a removed colleague coming back with a "+" address; a changed company approved without showing the change). What was left for later is in `docs/PENDING.md`.
- Checks: 6,927 unit tests, 309 browser tests at two sizes (seven failed at first: five passed when run again, one test was corrected for both sizes), all migrations on a copy with real-size data.
- **Paused to save tokens:** second round for the phone (`n30-phone`), the new design on the other pages, links to large employers.

### An outside audit of every screen, 31 December

- **Website:** Sign in and a filled Start free in the header, Funded startups and Insiders under Resources, a shorter first page, and the true count of open jobs (2,100 at 97 companies). The server counts them again at every release.
- **Both apps:** fresher jobs first, "may be filled" from 45 days, a quiet role gets its next step after three days, nothing smaller than 12px on the main screens, no "we do not have a word for" on Be found, and the logo of "Is this job real?" leads out of the page.
- **Not followed, with the reason:** hiding jobs older than 60 days (decision 1064), WhatsApp messages (set aside), selling passes (real charges are off).

### Pay on a job row, and the public job pages, 31 December

- **Pay:** a row says "₹25 to 30 lakh" where the posting names no period, and the opened job adds "(period not stated)". Keka figures too small to be pay are left out from the next reading of its boards.
- **Public job pages:** on at rolish.in/open-jobs, with 170 addresses in their sitemap. The server's `rolish` and `prepare` commands and the web service file were brought up to date for it; the old ones are kept on the server.
- **Website header:** each link stays on one line on small laptops, now that "Open jobs" is among them.
