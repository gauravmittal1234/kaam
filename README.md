# Rolish

A two-sided hiring platform. Until 27 Dec 2026 it was called "Kaam"; that word survives only in database names, stored values and past migrations.

| Folder | What it is |
|---|---|
| `app/` | The product: a Next.js application with a Postgres database |
| `extension/` | The Chrome and Edge extension that records an interview for notes |
| `demo/` | The clickable single-file demo the product's look is taken from |
| `site/` | The marketing website |
| `docs/` | Build strategy, per-phase plans, decisions, pending items and the build log |
| `research_notes/`, `reports/` | Research behind the product |

To try the product, follow `docs/TEST_GUIDE.md`. To work on it, start with `docs/STRATEGY.md`. What has been built so far is in `docs/BUILD_LOG.md`.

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

Secrets (for example `GEMINI_API_KEY`) go in the root `.env` only. Never commit them and never print them.

### Production

A production process (`next start`, or the worker with `NODE_ENV=production`) checks its configuration as it starts and stops with a plain list of what is wrong. The worker will not start at all without `NODE_ENV`: nothing sets it for the worker, and unset it would run as development. It needs:

- `APP_URL`: the `https` address people open. Links in emails and the assistant sign-in use it.
- `DATABASE_URL`: the Postgres database.
- `AUTH_SECRET` (at least 32 characters).
- `NOTIFY_ADAPTER=webhook` with `NOTIFY_WEBHOOK_URL` and `NOTIFY_WEBHOOK_SECRET`: sign-in codes are posted to that address for delivery. The development mailbox is refused, because it keeps codes readable in the database.
- `TRUSTED_PROXY_HOPS`: how many of your own proxies sit in front of the app (0 if none). Sign-in limits per network address rely on it.

To send from candidates' own Gmail, set `MAIL_ADAPTER=gmail` with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY`. To try it on this machine, see `docs/GMAIL_TEST.md`.

Test stand-ins (`fake` adapters, `FAKE_LLM_FIXTURES`, `DEV_TOOLS=1`) are refused. A service with no real adapter chosen is "off" and the screens that need it say so; for AI, set `LLM_ADAPTER=claude` with both AI keys.

## Run

```sh
cd app
npm run dev      # http://localhost:3100, reachable from this machine only
npm run worker   # background jobs, in a second terminal; resumes are read here
```

`npm run dev` listens on 127.0.0.1 because the development mailbox at `/dev/mailbox` shows sign-in codes without a sign-in. `npm run worker` sets `NODE_ENV=development` when it is not set.

Reading resumes with AI is off by default (`LLM_ADAPTER=fake`): an uploaded resume ends in "did not work" and you type the profile in. To use the real AI, put `LLM_ADAPTER=claude` in `app/.env.local`; `ANTHROPIC_API_KEY` and `GEMINI_API_KEY` are taken from the root `.env`. This sends resumes to Anthropic, and recordings to Google, because Claude does not take sound. (`LLM_ADAPTER=gemini` uses Gemini for everything.) `LIVE_LLM=1 npx vitest run src/adapters/llm/llm.live.test.ts` runs the opt-in live check.

To sign in locally:

1. Open http://localhost:3100 and enter any email. After `npm run db:seed` these exist: `asha.sample@candidates.example` (candidate) and `meera.demo@lanternlabs.example` (hiring member). A new email creates a new account.
2. No email is sent in development. Open http://localhost:3100/dev/mailbox, copy the 8-digit code, and enter it in the same browser that asked for it.

`/dev/mailbox` exists only when `DEV_TOOLS=1` is set, which `npm run dev` does. A production build refuses that setting and answers 404.

### The staff desk

`/staff` is for people who run Rolish: companies to review, group and insider reports, the waitlist, and a log of what was done. It answers 404 to everyone else. Access is given only from here:

```sh
cd app
npm run staff -- add desk@rolish.example "Desk Sample"
npm run staff -- list
npm run staff -- remove desk@rolish.example
```

Then sign in at `/sign-in` with that address, like anyone else. An address with a candidate or hiring account cannot be staff.

### The website with the app

`site/` is the public website: plain files made by `site/build.py`. Edit that file, not the `.html` files, and run `python3 site/build.py`. To try its forms, run the app and the worker as above and, in a third terminal:

```sh
cd app
npm run site     # http://localhost:3105, or SITE_URL; needs python3
```

It builds the site for this machine and serves it. It has forms only when `COMPANY_LEGAL_NAME` and `PRIVACY_CONTACT_EMAIL` are set (made-up values will do here); otherwise it is the private-testing site. The forms post to the app, and the emails arrive in `/dev/mailbox`. The app takes the forms from that one address only, so opening `start.html` as a file will not work.

## The server

`docs/SERVER.md` says what runs where, how an update goes live, and how to put a backup back. The files are in `deploy/`.

## Test

```sh
cd app
npm run lint        # ESLint and Prettier
npm run typecheck   # tsc --noEmit
npm test            # Vitest: unit tests and database tests against kaam_w1_test to kaam_w4_test, created on first run
npm run test:e2e    # Playwright, both parts below, against kaam_test
npm run test:e2e:dev   # the screens, on its own dev server (port 3110)
npm run test:e2e:prod  # builds the app and runs it as production (port 3120)
npm run test:e2e:extension  # the real extension against the app; run npm install in extension/ first
```

The tests empty these databases as they go and refuse to run against a database whose name does not end in `_test`. They never touch `kaam_dev`.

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
  scripts/           migrate, seed, and the staff scripts (staff, review:companies, review:insiders), the local website (site)
  e2e/               Playwright specs
```

Rules: routes call services; services call queries and ports; only `queries.ts` files (and `src/lib`) touch the database; modules import each other only through their `index.ts`.

### Adding a migration

Add a new file to `app/drizzle/` named with the current UTC time. Start it with the comment header the existing files use, and end it with the `INSERT INTO schema_migrations` line for its own file name. Never edit a migration that has been applied: the runner compares checksums and will refuse. Then mirror the change in `src/lib/db/schema.ts` (or the module's `schema.ts`).

### Adding a real adapter

Write it in `src/adapters/`, add its name to the matching list in `src/lib/config.ts`, and add a case in `src/ports/registry.ts`. The fake stays the default.
