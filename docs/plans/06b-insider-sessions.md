# Phase 6b: Insider sessions

A candidate books a paid conversation with someone who works at a company. Rolish is the seller, the insider is paid a payout, and all money is a test ledger. Decisions 200 to 219. Research: `research_notes/Technical feasibility/insider_sessions.md`.

## Shape

| Part | Where |
|---|---|
| Ledger (double entry, integer paise, append-only) | `src/modules/ledger`: `postTransaction(tx, { key, kind, reference, entries })`, `accountBalance`, `ledgerTotals` |
| Test payments | `src/adapters/payments/dev-payments.ts` behind `PaymentsPort` (`charge` idempotent by reference, `findCharge`, partial `refund` idempotent by reference). Rows in `dev_payments`, because the web server and the worker are two processes |
| Work-email code | taken out of `hiring/verify.ts` into `hiring/work-email.ts`, exported from the module's index, used by both sides |
| Insiders | `src/modules/insiders`: `constants`, `employers` (excluded employers), `schedule` (India time, slots), `policy` (refunds), `access` (who may see whom), `profile`, `browse`, `booking`, `sessions`, `money`, `after`, `staff`, `upkeep`, `jobs`, `queries` |
| Screens | `/insiders`, `/insiders/offer`, `/insiders/sessions` in `(candidate)`; `/insiders/[insiderId]`, `/insiders/sessions/[sessionId]` in `(candidate-records)`; reached from Network, as in the demo |
| Staff | `npm run review:insiders` |

## Session states

`held` (slot kept 10 minutes) → `confirmed` (paid) → `completed`, `cancelled`, `candidate_no_show` or `insider_no_show`; `held` → `expired`.
Every way out of `confirmed` goes through one function that reads `policy.ts`, posts one ledger transaction with the key `session:<id>:settle`, and sets the state in the same database transaction.

Money: a payment is `gateway +price / unearned −price`. Settling moves `unearned` to `revenue` and `refunds_due`, and books `insider_cost / insider_payable`. The worker then hands each refund to the payments port and posts `refunds_due / gateway`.

Payment is three steps (mark started, charge, confirm). If the hold ran out in between, the charge is recorded and refunded in full; the worker looks for charges whose answer was lost.

## Tasks, each test-first

1. `hiring/work-email.ts` extracted; all existing hiring tests unchanged and green.
2. Ledger: zero-sum per transaction (code and a deferred trigger), append-only trigger, idempotent key, different content under one key refused.
3. Payments port and test adapter.
4. Pure rules: `schedule.test.ts` (month end, leap day, year end, midnight in India against UTC, window edges, overlapping windows, one-off changes), `policy.test.ts` (each cause, exactly 24 hours, odd paise), `employers.test.ts`.
5. Profile and work email: agreements, excluded employers, personal sign-in address, lapse after 90 days, hash only.
6. Browse and access: same-employer wall, hiring wall (every export refuses a hiring account; no hiring-side import), matched companies.
7. Booking: hold, constraint by direct SQL, twelve people at once for one slot, expiry, payment, late charge, payments off.
8. Session page: link times, move, cancel, no-show and answer, another person's session.
9. After: feedback, reports, payout balance, staff decisions.
10. Upkeep: expiry, reminders once, completion, refunds; random-walk property test over whole sessions with the ledger at zero after every step.
11. Screens, actions, seeds, script, browser tests at 1440 and 375, production check that booking is off.
