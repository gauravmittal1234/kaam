# Phase 6a: Network and Groups

Two new modules, `network` and `groups`. Insider sessions are Phase 6b and are not touched.
Both are candidate-only; nothing here is reachable from the hiring side.

## Part A — Network (`src/modules/network`)

The candidate uploads the Connections CSV from their own LinkedIn data export. Rolish never
talks to LinkedIn.

### Tables (migration `20261226_2100_create_connections.sql`)

- `connection_imports`: one row per upload (format `with_company` or `names_only`, counts).
  The file itself is never stored.
- `connections`: per candidate. `match_key` (normalised profile URL, else name + connected
  date) is unique per candidate, so a re-upload merges. Name, profile URL, connected date,
  company and position when the file has them, `company_key` (normalised company name),
  `company_source` (`file` / `candidate`), `role_group` and its source, `is_in_latest_export`,
  `linkedin_opened_at`. No email column. Rows are really deleted on request.
- `connection_sort_runs`: one row per AI sort, for the daily limit.

### Files

| File | What |
|---|---|
| `constants.ts` | caps, role groups, formats |
| `parse.ts` | bytes → rows. BOM, CRLF, quotes, preamble, any column order, missing columns, both formats; refuses zip/PDF/binary; `toCsvCell` for any later export |
| `linkedin.ts` | `safeLinkedInUrl` (https, linkedin.com only), usable in the browser |
| `company-match.ts` | `companyKey(name)`: normalised exact plus a hand-kept alias list. Never fuzzy |
| `role-groups.ts` | rules from position text; optional AI sort (titles only, no names or URLs) |
| `message.ts` | drafted note / referral ask (program text, candidate edits before copying) |
| `queries.ts`, `service.ts`, `index.ts` | every function takes the caller's `userId` and filters on it |
| `components/` | upload with guide, list with filters, bulk company setter, copy-and-open, "You know N people" card |

Routes: `POST /api/network/connections` (upload through `readUpload`), page `/network`,
actions in `app/actions/network.ts`. The list is read through a server action so the name
search never appears in an address.

Company link to Rolish's companies is worked out when read (`listConnectionsAtCompany`), by
key equality, and only when exactly one Rolish company has that key.

### Tests

`parse.test.ts` (old-format and new-format fixtures, preamble, BOM, quotes, caps, non-CSV,
formula cells), `linkedin.test.ts`, `company-match.test.ts`, `role-groups.test.ts`,
`service.test.ts` (merge, missing marked, delete one / all, hand-set company survives a
re-upload, filters, another user's record for every function), `actions/network.test.ts`
(signed out, hiring user, another user's record), `route.test.ts`, `privacy.test.ts`
(hiring-side and public code cannot import the module; AI gets titles only; nothing logged).

## Part B — Groups (`src/modules/groups`)

### Tables (migration `20261226_2110_create_groups.sql`)

`group_profiles` (display name, digest setting), `groups`, `group_topics`, `group_members`
(role owner / moderator / member, read mark, left / removed), `group_invites` (SHA-256 of a
256-bit token, revocable, optional expiry), `group_posts`, `group_comments`, `group_reports`
(category, priority, acknowledgement and resolution times), `group_takedowns` (who, when,
why), `group_blocks`.

### Files

| File | What |
|---|---|
| `constants.ts` | caps, topics, report categories and their clocks, takedown reason codes |
| `text.ts` | `linkify` (https only), `findSensitivePatterns` (phone, email, Aadhaar-like, PAN-like) |
| `access.ts` | `assertCandidate` (refuses a hiring account by its stored kind), `requireMembership` |
| `groups.ts` | create, edit, browse open groups, join, invites, leave with owner transfer, roles, remove member, block |
| `posts.ts` | post, comment, edit, delete, share a role, feed, read mark |
| `safety.ts` | report, group report queue, moderator removal; platform queue, acknowledge, takedown, purge |
| `digest.ts`, `jobs.ts` | "new activity in your groups" notice; purge and ownerless-group repair |
| `components/` | home, browse, group, post, members, manage, join |

Pages: `/groups`, `/groups/browse`, `/groups/new` in `(candidate)`; `/groups/[groupId]`,
`…/posts/[postId]`, `…/members`, `…/manage`, `/groups/join/[token]` in `(candidate-records)`
(real 404 for a non-member). Actions in `app/actions/groups.ts`.

### Tests

`text.test.ts`, `groups.test.ts`, `posts.test.ts`, `safety.test.ts`, `digest.test.ts`,
`hiring-wall.test.ts` (every exported function refuses a hiring-kind id; hiring-side code
cannot import the module), `actions/groups.test.ts` (signed out, hiring, non-member for
every action).

## Browser tests (`e2e/network.spec.ts`, `e2e/groups.spec.ts`)

(a) old-format upload → grouped by company → "You know N people" on a role → copy and open;
new-format upload → told company is missing → set by hand. (b) invite-only group → second
candidate joins by link → post, comment, report, moderator removes. (c) a hiring user is
refused on every groups and network address and action. Sideways scroll at 375 and 1440.

## Order

1. Migrations, schema, test table lists. 2. Network pure functions, service, route, actions,
screens. 3. Groups pure functions, services, actions, screens. 4. Jobs and digest.
5. Browser tests, docs.
