# Review of Phase 0 (at commit 23d4297) — findings to fix

Status: ALL TEN FIXED (26 Dec 2026). Each line below says what was done and in which commit. A scan of the Phase 1 code for the same kinds of defect follows at the end.

Every fix was made test-first: a test that failed because of the defect, then the change. Plan: `docs/plans/01a-foundation-review-fixes.md`.

## High
1. **Storage adapter is not in git.** `app/.gitignore:4` (`storage/`) also matches `app/src/adapters/storage/`; `local-storage.ts` and its test are untracked while `app/src/ports/registry.ts` imports them. A fresh clone or CI cannot build. Fix: anchor ignore rules to `/storage/` in both `.gitignore` files and commit the files.
   - **FIXED in `0b57266`** (before this pass). Verified: both files are tracked (`git ls-files app/src/adapters/storage`), `git check-ignore` no longer matches them, both ignore files use anchored rules (`/app/storage/`, `/storage/`), and a fresh clone of the repository type-checks.
2. **Sign-in codes can be brute-forced.** `app/src/lib/auth/service.ts:24-26,75`, `codes.ts:5-7`. Only 5 attempts per code and 5 codes per email per 15 min → 2,400 guesses a day against 1,000,000. Fix: cap failed attempts per email across codes (e.g. 10 a day, then lockout window), and/or lengthen the code.
   - **FIXED in `c867ff3`.** Both alternatives were taken. Codes are 8 digits (a hundred million values), typed as two groups of four. Wrong guesses are counted per email across codes: after 10 in 24 hours every code for that email allows one try instead of five until those guesses are a day old. A code can also only be tried from the browser that asked for it. Designed together with item 4; the trade-off is in `docs/DECISIONS.md`, decision 14.

## Medium
3. **Rate limits bypassable.** (a) `service.ts:65-82` counts run outside the insert transaction with no lock → parallel requests all pass; serialise per email with `pg_advisory_xact_lock(hashtext(email))` inside the transaction. (b) `app/src/lib/auth/index.ts:63-66` trusts the first `X-Forwarded-For` entry, which the client controls; take the address from the trusted proxy hop (configurable number of trusted proxies). (c) With no header every caller shares the `unknown` bucket → 20 requests lock sign-in for everyone.
   - **FIXED in `c867ff3`.** (a) Counting and inserting share one transaction under `pg_advisory_xact_lock`, per email and per address (always taken in that order); verification takes the per-email lock too. Tests fire 12 and 26 requests at once and get exactly the cap. (b) New `TRUSTED_PROXY_HOPS` setting (default 0): the address is that many entries from the right of `X-Forwarded-For`; with 0 the header is ignored. IPv6 callers are bucketed by /64. (c) An unknown caller has no address at all: nothing is stored and no per-address limit applies, so there is no shared bucket to fill. Production must state `TRUSTED_PROXY_HOPS` explicitly (`88e3d9a`).
4. **Anyone can lock a known email out of sign-in.** `service.ts:87-90,153-165`: a new request kills the live code; five wrong guesses lock the newest. Design so a third party's requests/guesses cannot invalidate the real user's most recent code beyond what the per-email caps in (2) require; document the trade-off.
   - **FIXED in `c867ff3`.** Each code is tied to the requesting browser by a random token in an httpOnly cookie (only its hash is stored). A request from elsewhere no longer cancels the owner's code, and a guess from elsewhere is never checked against it, so it cannot use up its tries. The per-email cap from (2) slows sign-in rather than switching it off, so it cannot be used as a lock. One address can take at most 3 of an email's 5 codes per 15 minutes, and a browser that has signed in as that email before has its own allowance. What remains possible, and why it was accepted, is written in decision 14.
5. **Job ownership not checked; no heartbeat.** `app/src/lib/jobs/queue.ts:103,133,159`. `complete`/`fail` match only `id AND status='running'`; a job running over the lock timeout is re-claimed and can be completed by the wrong worker. Fix: `AND locked_by = $workerId` on both, plus heartbeat or per-kind timeout; a hung handler must not wedge the worker (`worker.ts:39`).
   - **FIXED in `3589486`.** Both alternatives were taken. `complete` and `fail` require `locked_by` to match and report when the lock was lost. A new `heartbeat` refreshes the lock every 30 seconds while a handler runs (a lock is stale after 5 minutes without one), and tells a worker that lost its job to stop. Each job kind has a time limit (default 10 minutes); a handler that passes it is failed and retried later, and the worker moves on. Handlers receive an `AbortSignal`. The Phase 1 resume-reading job was checked: it has a 5-minute limit (longer than the AI adapter's own worst case), passes the signal on, and no longer saves a result once told to stop.
6. **Production can start with development adapters.** `app/src/lib/config.ts:33-39,130`: `NOTIFY_ADAPTER` only accepts `dev`, so production would write plaintext codes to `dev_mail`. `/dev/mailbox` is gated only by `NODE_ENV`. Fix: refuse `dev`/`fake` adapters in production (fail at start with a clear message), and make dev tools an explicit opt-in flag that is rejected in production.
   - **FIXED in `88e3d9a`.** In production the dev mailbox, every fake adapter, `FAKE_LLM_FIXTURES` and `DEV_TOOLS=1` are refused, with every problem listed at once and no values printed. The web server (`src/instrumentation.ts`) and the worker check this as they start and exit with status 1. A real notice adapter was added (`webhook`), since without one production could never start. A service with no real adapter is "off" in production: every call to it fails, and for AI the resume step says so on screen (decision 25). `/dev/mailbox` needs `DEV_TOOLS=1`, which `npm run dev` and the browser tests set; local development works as before.

## Low
7. `worker.ts:71-74`: abort listener added each idle poll and never removed.
   - **FIXED in `3589486`.** The idle wait removes its listener when the timer fires. A test runs the loop idle and counts listeners.
8. `local-storage.ts:34-38`: `put` follows a symlink at the final path; `contentType` dropped; overwrite silent and non-atomic (write temp + rename).
   - **FIXED in `ad0aec6`.** `put` writes a temporary file and moves it into place, so a symlink at the final path is replaced, not followed, and readers never see half a file. Writing over an existing key is refused unless `overwrite` is passed. The content type is kept beside the file and returned by a new `head(key)`.
9. `app/src/lib/db/migrate.ts:44-55`: older-timestamp file applied out of order; applied file missing from disk unnoticed. Fail loudly on both.
   - **FIXED in `e0d160e`.** Both stop the run before anything is applied, naming the files. Note for whoever adds migrations: a new file must be dated after every file already applied to the database it runs against.
10. Test gaps: CI never runs `next build`; e2e uses `next dev`, so the production CSP is never exercised. Add a production-mode e2e smoke (build + start) covering sign-in under CSP and `/dev/mailbox` → 404; add tests for concurrent verify and concurrent code request.
    - **FIXED in `0b1f0be`** (smoke test and CI) and `c867ff3` (concurrency tests). `npm run test:e2e:prod` builds the app and starts it as production on port 3120: sign-in under the production policy with no console errors and nothing blocked, a check that the policy really does block an inline style, `/dev/mailbox` answering 404, and a refusal to start with development adapters. `npm run test:e2e` now runs it after the development-server tests, and CI runs both as separate steps. Concurrent wrong guesses, concurrent correct submissions and concurrent code requests each have a test.

## Note for Phase 5
`requireRole('hiring')` does not imply a verified work email; anyone can self-register as hiring. Hiring features must require verification.

Not changed here: it is a rule for Phase 5 to follow, not a defect in what exists.

## Phase 1 scan

Looked through `app/src/modules/profile`, `app/src/app/api`, `app/src/app/actions/profile.ts` and `app/src/adapters/llm` for the kinds of defect found above: ownership checks, rate limits, path safety, secrets in logs, and untrusted text reaching prompts or the page.

### Found and fixed (all in `b496a44`)

- **Upload size was checked against the declared length only.** `assertBodyWithin` read `Content-Length`; a chunked upload with no length was then read whole into memory by `request.formData()` before the 5 MB check ran. Both upload routes now read the body with a hard cap and drop it the moment it passes the limit (`readUpload` in `src/lib/http/api.ts`, which now takes the limit).
- **The ten-resumes-a-day limit could be passed by sending requests together** (the same fault as item 3a): the count ran before the insert with no lock. Fourteen at once all got through, each queuing an AI call, and several resumes were left waiting at once. The count, the replacing of the waiting resume and the insert now share one transaction under a per-candidate advisory lock.
- **Voice intros had no save limit, and two saves at once failed with a server error** (the one-live-recording index rejected the second). Saves are now taken one at a time per candidate and capped at 20 a day (decision 27).

Also from item 5, in `3589486`: the resume-reading job could be run twice at once after a slow attempt, and the slower run could overwrite the newer result. It now stops writing when told to stop.

### Checked and found sound

- **Ownership.** Every route and action takes the user id from the session, never from the browser. Reads of a resume or recording filter on the owner and answer 404 for anyone else; confirming a draft checks the resume belongs to the caller. Each has an "another user's record" test.
- **Path safety.** Storage keys are built from the numeric user id and random hex only; the uploader's file name is ignored; download names and content types are fixed by our code, with `nosniff`.
- **Secrets and personal data in logs.** The Gemini adapter logs sizes, timings and outcome only, and discards the provider's error text; the key travels only in a header. Log calls in this code pass error objects whose messages are our own fixed strings. The logger was also given the webhook secret to scrub.
- **Prompts.** Our instructions are constants. Resume text travels in a section fenced with a marker that is random per call, or as an attached document, and the model is told it is data. Output is schema-checked, cut to length, and each quoted line is checked against the resume text before it is kept.
- **The page.** No raw HTML insertion anywhere; all resume and AI text is rendered as text. The only link built from data uses a numeric id.

### Noted, not changed

- For a PDF, the text that quotes are checked against is itself transcribed by the same AI call. A PDF written to mislead the model could therefore make an invented line look sourced. The draft is still shown to the candidate, whose own resume it is, and nothing is used until they confirm it (decision 17), so this was left as is. Extracting PDF text without the AI would close it.
- `assertSameOrigin` compares `Origin` with `Host`. Behind a proxy that rewrites `Host` this would refuse genuine uploads (it fails closed). Check it when hosting is chosen.
