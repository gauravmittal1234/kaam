# Kaam

A two-sided hiring platform. "Kaam" is a working name; it lives in one config value (`APP_NAME`).

| Folder | What it is |
|---|---|
| `app/` | The product: a Next.js application with a Postgres database |
| `demo/` | The clickable single-file demo the product's look is taken from |
| `site/` | The marketing website |
| `docs/` | Build strategy, per-phase plans, decisions, pending items and the build log |
| `research_notes/`, `reports/` | Research behind the product |

Start with `docs/STRATEGY.md`. What has been built so far is in `docs/BUILD_LOG.md`.

## Set up

You need Node 20.9 or newer, npm, and PostgreSQL 16 running locally and accepting connections on `localhost` without a password for your user.

```sh
createdb kaam_dev
createdb kaam_test

cd app
npm install
npx playwright install chromium   # browser for the end-to-end tests
npm run db:migrate                # create the tables in kaam_dev
npm run db:seed                   # optional: fictional users, one fictional company, one finished candidate profile
```

### Configuration

The app reads, in rising order of precedence: the repository root `.env`, then `app/.env.local`, then the real environment. Both files are gitignored. `app/.env.example` lists every variable; all of them have working defaults for local development, so a fresh checkout runs with no configuration at all.

Secrets (for example `GEMINI_API_KEY`) go in the root `.env` only. Never commit them and never print them. In production `AUTH_SECRET` is required.

## Run

```sh
cd app
npm run dev      # http://localhost:3100
npm run worker   # background jobs, in a second terminal; resumes are read here
```

Reading resumes with AI is off by default (`LLM_ADAPTER=fake`): an uploaded resume ends in "did not work" and you type the profile in. To read resumes with Gemini, put `LLM_ADAPTER=gemini` in `app/.env.local`; `GEMINI_API_KEY` is taken from the root `.env`. This sends the resume to Google. `LIVE_LLM=1 npx vitest run src/adapters/llm/gemini.live.test.ts` runs the opt-in live check.

To sign in locally:

1. Open http://localhost:3100 and enter any email. After `npm run db:seed` these exist: `asha.sample@candidates.example` (candidate) and `meera.demo@lanternlabs.example` (hiring member). A new email creates a new account.
2. No email is sent in development. Open http://localhost:3100/dev/mailbox, copy the 6-digit code, and enter it.

`/dev/mailbox` does not exist in a production build.

## Test

```sh
cd app
npm run lint        # ESLint and Prettier
npm run typecheck   # tsc --noEmit
npm test            # Vitest: unit tests and database tests against kaam_test
npm run test:e2e    # Playwright: starts its own dev server on port 3110 against kaam_test
```

The tests empty `kaam_test` as they go and refuse to run against a database whose name does not end in `_test`. They never touch `kaam_dev`.

## How the code is laid out

```
app/
  src/app/           routes: (public)/, (candidate)/, (hiring)/, dev/, actions/
  src/modules/       one folder per domain: schema, service, queries, tests, components
  src/ports/         interfaces to outside services, and the registry that picks adapters
  src/adapters/      implementations of ports: real and fake
  src/lib/           config, db, auth, jobs, logger, errors, audit, security headers
  src/components/    ui/ primitives and the shell (top bar)
  src/styles/        tokens.css and base.css, ported from the demo
  drizzle/           SQL migrations, named YYYYMMDD_HHMM_description.sql
  scripts/           migrate and seed
  e2e/               Playwright specs
```

Rules: routes call services; services call queries and ports; only `queries.ts` files (and `src/lib`) touch the database; modules import each other only through their `index.ts`.

### Adding a migration

Add a new file to `app/drizzle/` named with the current UTC time. Start it with the comment header the existing files use, and end it with the `INSERT INTO schema_migrations` line for its own file name. Never edit a migration that has been applied: the runner compares checksums and will refuse. Then mirror the change in `src/lib/db/schema.ts` (or the module's `schema.ts`).

### Adding a real adapter

Write it in `src/adapters/`, add its name to the matching list in `src/lib/config.ts`, and add a case in `src/ports/registry.ts`. The fake stays the default.
