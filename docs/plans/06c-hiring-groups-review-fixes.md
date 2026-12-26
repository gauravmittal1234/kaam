# Plan 06c: fixes for the review of the hiring side, network and groups

Source: `docs/reviews/06-hiring-network-groups.md` (2 high, 10 medium, 19 low). Each finding
is a claim: reproduced with a failing test first, or recorded as wrong with the evidence.

| Step | Findings | Where | Test first |
| --- | --- | --- | --- |
| 1 | 1, 19, 22 | `hiring/domains.ts` (packages `tldts`, `email-providers`, `disposable-email-domains-js`), `lib/web-link.ts`, `hiring/queries.ts` | two strangers under one shared ending; regional free mailbox; `github.io` hosts; `https://known@evil/x` |
| 2 | 2, 16, 17, 18 | `lib/company-name.ts` (moved from network), `hiring/verify.ts`, new `hiring/review.ts`, `scripts/review-companies.ts`, candidate role screens | a name already on Rolish is held; an unreviewed company receives nothing |
| 3 | 3, 4, 5, 14, 21 | `pitch/*`, `outreach/send.ts`, `hiring/intake.ts` | voice re-recorded before intake; check passed between page load and Send; 600 older pitches in front |
| 4 | 6, 7, 13 | `hiring/roles.ts`, `hiring/verify.ts`, `roles/*` | edit against close; two last people leaving together; same text in two cities |
| 5 | 15, 20 | `hiring/applications.ts` | |
| 6 | 9, 10, 11, 26, 27, 28 | `groups/safety*.ts`, `groups/posts.ts` | edit after report; urgent report closed by its author; takedown then purge |
| 7 | 12, 23, 24, 25 | `groups/*` | |
| 8 | 8, 29, 30 | `network/*` | delete-all against the limits |
| 9 | 31 | covered by the tests above, plus `hiring/session.ts` | |
| 10 | `/network` dev badge, both widths, docs | | |

## Migrations (dated after `20261226_2110`, additive)

- `companies`: nothing new. Reviewed means `created_by_user_id IS NULL OR reviewed_at IS NOT NULL`.
- `held_companies`: a proven work email whose company name is already taken.
- `pitches`: the approved name, the approved voice intro, and whether the notice was shown at Send.
- `hiring_profiles`: when the work email was last checked again.
- `group_reports`: the text as reported; platform handling separate from the group's.
- `connections`: a company can be "cleared by the candidate"; a table of upload and AI use that holds a person and a time only.
