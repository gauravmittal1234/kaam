# Plan: fixes for review 07 (Connect Gmail and insider sessions)

Source: `docs/reviews/07-gmail-insiders.md`. Rule for money: while facts are disputed or an answer never came, hold it. Rule for email: never say "nothing was sent" unless that is certain.

1. Sending (5, 10): nothing that fails after the post may look like a refusal. An unknown 403 gets its own error.
2. Replies that cannot be seen (4) and answers that did not go (6): follow-ups wait and the message is looked up again; the text is erased, old rows by migration.
3. Google access (9) and the question about a send in doubt (11).
4. Insider money (1, 2, 3): one SQL expression, `WAITS_FOR` in `insiders/queries.ts`, says why a session does not settle by itself. The worker, the screens and the staff list all read it. Objections are columns on the session. Cancelling carries the amount shown.
5. Booking (7, 8): end holds that ran out before a move; lock the insider's profile inside each transaction that takes a slot or money.
6. Work-email check (12, 13) and holds that cannot be checked (14).
7. Weak tests (15): put the fault in, see the test fail, take it out.
