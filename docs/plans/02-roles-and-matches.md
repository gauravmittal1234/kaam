# Phase 2: Roles and matches

Goal: real open roles from public career-page feeds, linked to companies, scored against each candidate's confirmed profile and preferences, with every score explained, and two candidate screens (Matches, role detail).

## Decisions fixed here

- **Feeds.** Three adapters behind `JobFeedPort`, chosen by `JOB_FEED_ADAPTER=live`: Greenhouse (`boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true&pay_transparency=true`), Lever (`api.lever.co/v0/postings/{site}?mode=json`), Ashby (`api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true`). Endpoints checked against each provider's docs and live responses on 26 Dec 2026. Responses are Zod-validated per posting: one bad posting is dropped and counted, a bad envelope fails the sync. HTML becomes plain text with paragraphs and bullets kept. 20 s timeout, two retries on 429/5xx/network, one request at a time with a pause, a User-Agent naming only the product.
- **Companies** reuse the existing `companies` table (new columns), so the hiring side and the role feed share one company record later. Each fact has a row in `company_fact_sources`. Funding stage and size stay null unless publicly certain.
- **Reading often (31 Dec 2026).** `JOB_SYNC_HOURS` (1 to 24, default 6). Each board's `ETag` or `Last-Modified` is kept in `board_stamps` and sent back: 304 means "all seen, nothing changed". A stamp is not used for more than a day, nor after `READING_RULES` is raised. Each board system has its own worker lane and is read one board at a time, a second apart. Matching runs once when the round is over (`roles.round_done`), at most an hour after the first change. Readings older than 30 days go, but for the newest good one of each company.
- **SmartRecruiters** has a reader and is off (`SMARTRECRUITERS_ENABLED`): its robots.txt keeps out every client but one, and its docs speak of customers with a key. Its list has no descriptions, so each new or changed job costs one request, 300 at most in one go.
- **A new board system:** a line in `src/lib/job-boards.ts`, a reader in `src/adapters/job-feed/` with a line in `live.ts` (`paged.ts` does the pages, the details and stopping early), and its name in two database checks. Read its robots.txt first.
- **Refused postings.** One that asks for money, ID or bank details (`src/lib/posting-signs.ts`, rules only) is not shown and is kept in `refused_postings`.
- **Titles used in India** (`src/lib/title-words.ts`): the names of one job stand together, for matching and for search.
- **Roles** are never deleted. A role missing from two successful syncs in a row, and not seen for 12 hours, is closed; if it reappears it reopens. A failed fetch counts as no sync. Postings by one company with the same title and the same description are grouped: one is shown, the others hang off it with their locations.
- **India.** Each role gets `india_fit`: `india`, `remote_india`, `remote_unclear` (remote, no country named) or `elsewhere`. Only the first three are scored; the rest are stored and counted.
- **Matching** is deterministic: title and role family 35, skills 20, seniority 15, location 15, industry 5, company stage 5, size 5, pay 10. A dimension with nothing to compare (no preference, or the company fact is unknown) is left out of the total rather than guessed. Role family, location and pay are hard preferences: failing one marks the match "outside your preferences"; it is still stored and can be listed. Reasons and gaps are stored with the match. An optional AI note for the top 10 goes through `LlmPort` with the posting as a delimited data section; it can move the rank by at most 10 points and never changes the stored reasons.
- **Recompute** runs as a job when the profile, preferences or roles change. Pages only read.
- Pay: only what the posting states. Compared with the candidate's minimum only when it is in rupees per year or per month.

## Tasks (test first)

| # | Task | Files | Tests |
|---|---|---|---|
| 1 | Port shape, HTML to text, HTTP helper | `ports/job-feed.ts`, `adapters/job-feed/{html-to-text,http}.ts` | entities, scripts dropped, lists, paragraphs; timeout, retry bounds, User-Agent |
| 2 | Three adapters and the router | `adapters/job-feed/{greenhouse,lever,ashby,live}.ts`, `fixtures/*.json`, config and registry | fixture responses normalised; missing fields tolerated; bad posting dropped; bad envelope fails; `*.live.test.ts` behind `LIVE_FEEDS=1` |
| 3 | Tables | `drizzle/20261226_02xx_*.sql`, module `schema.ts` files, `test/db.ts`, `e2e/global-setup.ts` | constraint tests |
| 4 | Companies | `modules/companies/*` | upsert by board, facts with sources, seed list shape (domains, enums, unique boards) |
| 5 | Roles: location detection, sync, close and reopen, de-duplication, history | `modules/roles/*` | India detection table; sync idempotent; two misses close; failure isolates; duplicates grouped |
| 6 | Scoring | `modules/matching/score.ts` | each dimension, hard preferences, unknown facts left out, pay only in rupees |
| 7 | Recompute, states, AI note, jobs | `modules/matching/{recompute,explain,queries,jobs}.ts`, `lib/jobs/queue.ts` (`enqueueUnique`) | stored reasons, saved and dismissed survive recompute, AI note bounded and data delimited, another user's match untouched |
| 8 | Scheduler, `npm run sync:roles` | `modules/roles/jobs.ts`, `scripts/sync-roles.ts` | scheduler enqueues one job per company; one failing company does not stop the rest |
| 9 | Screens and actions | `app/(candidate)/matches/**`, `app/actions/matches.ts`, `modules/matching/components/*`, top bar, home | action tests (signed out, hiring, other user's record); Playwright: ranked list, filter, save, dismiss and undo, detail, empty states, 375 and 1440 |
| 10 | Seed, docs, real sync run | `scripts/seed-data.ts`, `docs/*` | seed twice without duplicates |

## Interfaces later phases rely on

- `@/modules/companies`: `getCompany(id)`, `getCompanyFacts(id)`, `upsertBoardCompany(input)`, `listBoardCompanies()`.
- `@/modules/roles`: `getRole(id)`, `syncCompanyRoles(companyId)`, `getSyncSummary()`, `SYNC_COMPANY_JOB`, `SCHEDULE_SYNC_JOB`.
- `@/modules/matching`: `listMatches(userId, filters)`, `getMatchForRole(userId, roleId)`, `setMatchState(userId, roleId, state)`, `recomputeMatchesForUser(userId)`, `requestMatchRecompute(userId)`, `RECOMPUTE_USER_JOB`.

## Left for later phases

Pitches and the "Start pitch" button, market pay estimates, people at the company, hiring-side role posting.
