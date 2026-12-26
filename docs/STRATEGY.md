# Rolish build strategy

Written 25 Dec 2026, before the overnight build. The product was called "Kaam" until 27 Dec 2026, when the founder chose **Rolish** (rolish.in). "kaam" remains only in stored values and past migrations (decision 176).

## Goal

A working, tested, locally runnable two-sided hiring platform that matches the demo (`demo/index.html`) and the feasibility findings (`research_notes/Technical feasibility/`). Correct beats complete: a feature is either built and verified, or listed as not built. No half-wired screens.

## How the night is run

1. This document fixes the architecture, the rules and the phase order.
2. Each phase gets its own plan in `docs/plans/NN-<name>.md`, written just before the phase starts, then implemented test-first.
3. Each phase ends with: all tests green, lint and type-check clean, one or more commits, and an entry in `docs/BUILD_LOG.md`.
4. A fresh reviewer checks the code at milestones (after phases 0, 4, 7 and at the end).
5. Anything needing the founder goes in `docs/PENDING.md`. Any product decision taken on the founder's behalf goes in `docs/DECISIONS.md`. Nobody stops to ask.

## Architecture

One TypeScript application, one Postgres database. A monolith is the right size for one team and one night; module boundaries are kept strict so parts can be split out later.

| Concern | Choice | Why |
|---|---|---|
| App | Next.js (App Router), React, TypeScript strict | One language end to end; server actions and route handlers cover API needs |
| Database | PostgreSQL 16 (local, already installed), Drizzle ORM, SQL migrations checked in | Typed queries, reviewable migrations |
| Validation | Zod at every boundary (forms, route handlers, AI output, external feeds) | External data is never trusted |
| Styling | Plain CSS with the demo's design tokens (Ink and Marigold) in `src/styles/tokens.css`, CSS modules per component | Keeps the reviewed design; no new visual language |
| Auth | Email one-time code, server sessions in Postgres, httpOnly cookies | No outside account needed; Google sign-in slots in later |
| Background work | A `jobs` table polled by a worker (`npm run worker`) | No extra infrastructure |
| Realtime (groups, messages) | Server-sent events fed by Postgres `LISTEN/NOTIFY` | No paid chat vendor needed at this scale |
| Tests | Vitest (unit and database integration; each worker has its own database, `kaam_w1_test` to `kaam_w4_test`), Playwright (end-to-end) | |
| Hygiene | ESLint, Prettier, `tsc --noEmit`, conventional commits, CI workflow file | |

### Layout

```
app/                     the Next.js application (all product code lives here)
  src/app/               routes: (candidate)/, (hiring)/, (public)/, api/
  src/modules/<name>/    one folder per domain: schema.ts, service.ts, queries.ts, *.test.ts, components/
  src/ports/             interfaces to the outside world
  src/adapters/          implementations of ports: real and fake
  src/lib/               db, auth/session, config, logger, errors, jobs
  src/styles/            tokens.css, base.css
  drizzle/               SQL migrations
  e2e/                   Playwright specs
extension/               Chrome extension for the interview notetaker (if that route is chosen)
docs/                    strategy, plans, decisions, pending, build log
```

Rules for modules: routes call services; services call queries and ports; only `queries.ts` touches the database; modules import each other only through their `index.ts`.

### Ports and adapters

Every outside service sits behind an interface, with a fake adapter that is the default in development and tests. A real adapter is only called "working" if it was exercised tonight.

| Port | Real adapter | Tonight |
|---|---|---|
| `LlmPort` (text, structured output, PDF, audio) | Google Gemini (key in `.env`) | Real, verified |
| `JobFeedPort` | Greenhouse, Lever, Ashby public job-board feeds | Real, verified (no key needed) |
| `MailPort` (send, list thread replies) | Gmail API | Built with a Connect Gmail screen, NOT yet tried with Google (`docs/GMAIL_TEST.md`). Default is the dev mailbox (stored in the database, with a simulated-reply tool) |
| `EmailFinderPort` | Anymail Finder | Written, NOT verified: needs a key. Default fake |
| `PaymentsPort` | none | Fake ledger only; real gateway waits on company registration and the lawyer |
| `StoragePort` | local disk (`storage/`) | Real for dev; S3-compatible later |
| `NotifyPort` (email/WhatsApp notices to our own users) | none | Dev mailbox only |

## Product rules (binding on every phase)

- Rolish sends only email, only from the candidate's own mailbox, only after the candidate approves that exact message. This holds for the web app, the worker and Connect-your-AI.
- Follow-ups are drafted, never sent automatically.
- LinkedIn: Rolish drafts, the candidate copies and opens LinkedIn and sends. Rolish never signs in to LinkedIn and never reads it.
- WhatsApp: Rolish never messages a hiring manager. It can prepare a link that opens the candidate's own WhatsApp with text filled in.
- The candidate's minimum pay is never shown to hiring teams, and never leaves the server in any hiring-side response.
- Hiring teams cannot see candidate groups.
- "Verified" means a work-email check passed, nothing else.
- Referrals are never sold.
- Every factual claim in a pitch is tied to a resume line or a web source and checked by a second pass; the candidate's own edits are marked "not checked".
- Inbox reading: only threads Rolish started; deleted on disconnect; never used to train models.
- No fabricated testimonials, logos or statistics anywhere. No personal data in URLs. Secrets only in `.env`.
- Text from outside (job posts, email replies, group posts, resumes) is untrusted: it is shown escaped, validated before storage, and never treated as instructions to the AI. AI prompts keep it in clearly delimited data sections, and AI output is schema-validated.

## Phases

| # | Phase | Result |
|---|---|---|
| 0 | Foundation | Scaffold, tokens, database, auth, app shell for both sides, jobs table, CI, seed data |
| 1 | Candidate profile | Onboarding, resume upload and AI parsing with candidate confirmation, preferences (incl. private minimum pay), own-voice intro recording |
| 2 | Roles and matches | Companies and roles from public feeds, matching and scoring, Matches screen with filters, role detail, pay research |
| 3 | Pitch | Company research, sourced claims, verifier pass, case study, tailored resume, recipient matrix, approval |
| 4 | Outreach and tracking | Approved send through `MailPort`, staged follow-up drafts, reply ingestion, tracker and funnel, messages, LinkedIn copy-and-open, WhatsApp link, hosted pitch page with link-view counts |
| 5 | Hiring side | Work-email verification, post a role, applicants and screening, threads inside Rolish, interview booking, offers; negotiation help for candidates |
| 6 | Network, groups, insider sessions | Connections import and sorting, text-only groups with report and takedown tools, session booking on the fake ledger |
| 7 | Connect-your-AI | Remote MCP server with per-user sign-in; read tools and draft-only tools; no send tool |
| 8 | Interview notetaker | Capture on the candidate's computer, transcript and summary into the tracker |
| 9 | Website | Waitlist form stored in our database with confirm-by-email; policy pages listed as pending |
| 10 | Hardening | End-to-end runs, review fixes, security pass, README, morning summary |

Phases run in order because each builds on the last. If the night ends early, the stopping point is the end of a phase, never the middle.

## Definition of done for a phase

- `npm run lint`, `npm run typecheck`, `npm test` all pass, and the phase's Playwright specs pass.
- New tables have migrations, constraints and indexes; no query is built by string concatenation.
- Every server action and route handler checks the session and the caller's right to the specific record.
- Empty, loading and error states exist for each new screen; phone width (375) and desktop (1440) both checked.
- `docs/BUILD_LOG.md` says what was built, what was verified and how, and what was left out.
