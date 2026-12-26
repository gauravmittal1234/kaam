# Review of Connect Gmail and insider sessions at commit c67f27f — findings to fix

Read-only review, 27 Dec 2026. The source of both features was read, then the findings marked "Reproduced" were run as small throwaway tests against a separate database (`kaam_review_test`, dropped afterwards) and the repository's own stand-in for Google. The existing tests for the mailbox, Gmail adapter and insiders were also run (263 passed), and 11 deliberate faults were put into the code in memory to see whether those tests notice: 9 were caught, 2 were not (finding 15). No server, worker or browser was started, Google was never contacted and no email was sent. Findings without the mark come from tracing the code. Paths are relative to the repository root.

Commits covered: b11b35a, 4a7ea33, bfdab7e, 9247828, 103c735, 756c4a0, ef8453d (Connect Gmail) and 23c7724, 518aa7d, 31f9ce2, 64e87aa, af74a92, 677599a, fdfd0cb, 8000ac0 (insider sessions).

Status: FIXED on `lane/fix7`, 27 Dec 2026. All 15 findings were judged real. The outcome is under each one; tests named there were seen failing first.

Counts: 0 high, 6 medium, 9 low. No critical finding. I found no path by which one person reads another's mailbox, session, meeting link, feedback or earnings, and none by which a hiring account reaches an insider. The money findings (1, 2, 3) cost nobody anything while payments are off; fix them before payments go live.

## High

None.

## Medium

1. **An insider who says they cannot come is still paid in full if the candidate does not react.** `app/src/modules/insiders/upkeep.ts:90-96,98-113`, `app/src/modules/insiders/sessions.ts:356-375,387-388`. Settlement never looks at `move_requested_at`. Reproduced: status `completed`, no refund, payout ₹420.
   - Scenario: Ira is ill and presses "Ask to move it" two hours before. Asha does not see the email. An hour before, both get "Your session starts on ..." with no word of the request (`upkeep.ts:70-87`). Nobody comes. After the start Asha can no longer cancel for the promised full refund. 24 hours after the end the session settles as having taken place: Asha loses ₹600 and Ira is paid for a session they declined. Asha must know to press "Ira did not come" to avoid it.
   - The same default pays an insider who never added a meeting link, although nobody could join.
   - Fix: if a move request is unanswered at the start, settle as cancelled by the insider. Hold a session that has no meeting link for a person to look at. Say in the reminder that a move was asked for.
   - Tests: `sessions.test.ts:165` covers a request answered by moving or cancelling, never one left unanswered.
   - **Outcome:** Fixed in 2b9d659. Held for a person instead of settled as cancelled by the insider: the two may have met after all. The candidate keeps the full refund after the start, and both reminders name the request. No meeting link is held too (decisions 284, 285). `fairness.test.ts`.

2. **"That is not right, I was there" does not record an objection, so closing the report settles against the person who objected.** `app/src/modules/insiders/components/SessionControls.tsx:143-152`, `app/src/modules/insiders/staff.ts:116-125`, `app/src/modules/insiders/upkeep.ts:89-96`. The button only opens a report of kind `absence`. Staff are stopped from closing a report only when both sides pressed "did not come". Reproduced.
   - Scenario A: Ira says Asha did not come. Asha presses the button and is told a person will look and nothing is settled until then. A staff member agrees with Asha and closes the report as "action taken" without settling first. The next run, within a minute, settles it as `candidate_no_show`: no refund, full payout, and the page says "You did not come."
   - Scenario B: the button is hidden while any report on the session is open (`app/src/app/(candidate-records)/insiders/sessions/[sessionId]/page.tsx:201`). Ira claims absence and also files an unrelated report. Asha sees no way to object there. When that report is closed after 24 hours, the session settles at once as Ira said. Reproduced.
   - Related, by reading: feedback saying the session took place is also ignored when the insider claimed absence (`app/src/modules/insiders/after.ts:66-67`). It then settles as "You did not come".
   - Fix: store the objection on the session, treat claim plus objection (or feedback) as disputed in `undisputedCause`, and refuse to close an absence report until its session is settled. Hide the button only once this person has objected.
   - Tests: the only dispute test (`sessions.test.ts:236`) uses two opposite claims, which is not what the button does.
   - **Outcome:** Fixed in 2b9d659. The objection is stored on the session (`objectToAbsence`), and feedback after an absence claim counts as one (decision 286).

3. **The refund shown before cancelling can differ from the refund given.** `app/src/app/(candidate-records)/insiders/sessions/[sessionId]/page.tsx:239-246`, `app/src/modules/insiders/sessions.ts:377-392`. The amount is worked out when the page loads, and the cancel request carries no expected amount. Reproduced: shown ₹600, given ₹300.
   - Scenario: Asha opens the page 24 hours and 5 minutes before the start, reads "You get ₹600 of ₹600 back", and confirms six minutes later. Half is kept, with no warning.
   - Fix: send the amount that was shown; if the policy now gives less, change nothing and show the new amount.
   - **Outcome:** Fixed in 2b9d659. The shown amount is sent and checked (decision 287).

4. **Follow-ups still go out for a pitch whose replies Rolish cannot see.** `app/src/modules/outreach/send.ts:128-143,509-539,601-615`, `app/src/modules/outreach/replies.ts:177-186`. When the candidate settles a send with "It is in my Sent folder" and Gmail does not show it, the message has no thread id. Follow-ups are planned as usual. The check before a follow-up skips a message with no thread, finds no reply and lets it go. Decision 184 says a follow-up must not go out while replies cannot be seen. Reproduced: a reply was in the mailbox and the follow-up was sent.
   - Scenario: Priya answers "Yes, let us talk". Rolish does not know. A few days later it drafts a follow-up to Priya's colleague; the candidate approves and sends it. The tracker's follow-up section does not mention the problem: the only warning (`OutreachViews.tsx:174`) is on the pitch page.
   - Fix: look the message up again by its Message-ID later, since search can lag, and store the thread when found. Until then do not plan follow-ups, or ask "Did anyone reply?" before each send.
   - Tests: `app/src/modules/outreach/mailbox.test.ts:290` expects follow-ups to exist in this state and stops there.
   - **Outcome:** Fixed in af387f9. Follow-ups wait, and the message is looked up again (decision 280).

5. **A database failure just after Gmail accepts an email is reported as "Nothing was sent".** `app/src/adapters/mail/gmail.ts:378,424-437`, `app/src/modules/outreach/send.ts:675-695`. `finish` runs after the post and outside the block that turns doubt into `MailDeliveryUnknownError`. `runSend` reads any other error as proof that the mailbox does not have the message, clears the key and unlocks the pitch. Reproduced: two emails to the same person.
   - Scenario: the database connection drops for a moment on the last try. Priya has the email. The candidate reads "The mailbox did not accept the message. Nothing was sent. Try again.", changes the subject, approves and sends. New text means a new key, so Priya gets a second pitch.
   - With unchanged text the old attempt is found and no second copy goes. The false sentence remains until then.
   - Fix: once Gmail has answered 2xx, never throw a plain error. Return the ids and only log that the attempt could not be marked finished, or throw `MailDeliveryUnknownError`.
   - Tests: make `attempts.finish` fail once and expect the message to stay in doubt or become sent.
   - **Outcome:** Fixed in 4a7bd9b. Whatever fails after the post leaves the message sent or in doubt, and an edited message is refused until that is settled (decision 281). `mailbox.test.ts` covers a failure at each step.

6. **An answer the candidate discarded survives disconnecting, with the other person's name and address.** `app/src/modules/outreach/queries.ts:626-640`, `app/src/modules/outreach/drafts.ts:554-560`. Removing a reply draft sets it to `cancelled` and keeps its text, `to_email` and `to_name`. Disconnect erases only drafts that are still pending or queued. Decision 185 says the sender, address and unsent answers go. Reproduced: `priya@tidewater.example`, `Priya Example` and the draft text were still stored.
   - Fix: include `cancelled` and `failed` replies that never went, or blank a reply draft when it is discarded. Clean existing rows in a migration.
   - Tests: the disconnect test leaves these rows out on purpose (`app/src/modules/outreach/mailbox.test.ts:152`, `status <> 'cancelled'`), so it hides the fault.
   - **Outcome:** Fixed in af387f9. Erased on discard and on disconnect, with a migration for old rows (decision 282). The test no longer leaves these rows out.

## Low

7. **A time offered for a move can be refused although nobody has it.** `app/src/modules/insiders/sessions.ts:308-344`. An unpaid hold that ran out is ignored when times are listed, but the database constraint still counts it. `holdSlot` ends such holds first; `moveSession` does not. Reproduced: "That time has just been taken". It clears when the worker next runs, or never if the worker is down. Fix: call `expireUnpaidHolds` in `moveSession` too.
   - **Outcome:** Fixed in 2b9d659. Only holds that ran out are ended; the candidate's own live hold elsewhere stays.
8. **A booking can complete with an insider who has just stopped or been suspended.** `app/src/modules/insiders/booking.ts:135,144-168,246-257`, `app/src/modules/insiders/sessions.ts:422-443`. The insider is checked before the transaction and never again, and paying does not check. A hold written just after `cancelAllOf` swept the holds can be paid and confirmed. Paying for such a hold was reproduced by restoring one; the race itself is reasoned from the order of the steps. Fix: read the profile again inside the hold and pay transactions.
   - **Outcome:** Fixed in 2b9d659. The profile is read and locked again inside the hold and pay transactions, and before a payment confirms a session. A payment that arrives then goes back in full.
9. **"Nothing was connected" is not true at Google when a box was left unticked.** `app/src/modules/mailbox/connect.ts:152-155`, `app/src/modules/mailbox/components/MailboxViews.tsx:56-61`. Rolish drops the tokens but does not give the access back, so Google still lists Rolish with, for example, permission to read all mail. Fix: revoke, but only when this Google account is not someone's live connection, since revoking ends that too; otherwise tell the person where to remove it.
   - **Outcome:** Fixed in 73bc3bb. Given back when it is not a live connection, otherwise the screen says where to remove it (decision 283).
10. **An unexplained 403 from Gmail says the mailbox is not connected while the screen shows it connected.** `app/src/adapters/mail/gmail.ts:544-556`, `app/src/modules/outreach/send.ts:681-687`. An unknown reason, such as a Workspace rule, throws `MailNotConnectedError` without marking the mailbox. The candidate reads "Your mailbox is not connected" and has nothing to press. Fix: treat an unknown 403 as a refusal with its own sentence.
   - **Outcome:** Fixed in 4a7bd9b. `MailRefusedError` with its own sentence.
11. **A send in doubt asks for a reconnect without offering one.** `app/src/modules/outreach/components/OutreachViews.tsx:188`, `app/src/modules/outreach/settle.ts:70-76`. On the pitch page the "Did this email go?" card replaces the whole send area, including the connect panel. If Google ended the connection, both answers fail with "Reconnect it, then answer again". Fix: show the connect panel with the card.
   - **Outcome:** Fixed in 73bc3bb. The connect panel is shown with the question.
12. **The work-email check cannot be renewed early or moved to a new employer.** `app/src/app/(candidate)/insiders/offer/page.tsx:86-90`. The form is hidden while the check is valid, so every insider drops out of the list after 90 days, and nothing tells them. Someone who changes job stays listed at the old company until then unless they stop, which cancels every booking. Fix: always offer "Check again", and send a neutral notice before the check ends.
   - **Outcome:** Fixed in 2b9d659. "Check again" is always there, and one notice goes 14 days ahead (decision 288).
13. **Mail to a work address can tell an employer that a colleague uses Rolish.** `app/src/modules/insiders/profile.ts:176-183`. Asking for a code for an address already checked sends that mailbox "it has already been confirmed by another account". Someone at the employer who can read staff mail, and has any candidate account with an insider profile started, can test addresses this way. It does not say "insider". Fix: send the same neutral text whether or not the address is taken.
   - **Outcome:** Fixed in 2b9d659. Same words, dead code (decision 288). The screen gave it away as well: after a reload it asked for the code only when the address was free. Fixed there and in the hiring flow, which shares the query.
14. **"With payments off, the time is kept" has no end.** `app/src/modules/insiders/upkeep.ts:51-54`. If payments are switched off while a payment is being checked, that slot stays blocked for both people and the page says "We are checking your payment" until they are switched on again. Fix: list such sessions for staff, and say on the page that checking is paused.
   - **Outcome:** Fixed in 2b9d659. Listed for staff, who can let the time go; the page says checking is paused (decision 289).
15. **Tests that would pass with the feature broken.**
    - `app/src/modules/insiders/booking.test.ts:245` checks that a late charge is refunded, but not that the insider gets nothing. With the late charge changed to pay the insider as well, all 110 insider tests still passed.
    - Nothing checks the report test under the lock in `settleIfDue` (`upkeep.ts:102`): removing it left every test green, because the list query filters too. The case it guards, a report arriving between the two, is untested.
    - The gaps named in findings 1, 2, 4 and 6.
   - **Outcome:** Fixed in 2b9d659. The late-charge test now fails when the insider is paid. Two new tests cover a report and an objection arriving between the list and the lock. Each was confirmed to fail with its fault put in. Gaps of 1 and 2 are covered in the same commit, those of 4 and 6 in af387f9.

## Looked at and found sound

- OAuth: the state is random, stored as a hash, works once for 10 minutes, and is bound to the person, the session and the browser cookie, with PKCE. A planted or replayed answer is refused. The way back is chosen from a fixed list and built from `APP_URL`, with `no-store` and `no-referrer`.
- Tokens are sealed and bound to the person and purpose, are not logged, and are erased on disconnect even when Google cannot be reached. Refreshes take turns on a row lock.
- Reading: only `threads.get` on stored thread ids of the connected mailbox. A reply being read during a disconnect is not kept.
- Sending: the approval and exact text are read again under the lock. A lost answer never causes a second post under the same key, and "It is not there" asks Gmail first. Faults put into these checks, the Sent-only search, the refused-token rule and the wrong-mailbox rule were all caught by tests.
- Every session function checks the kind of account and the side. A stranger gets "not found". Each side sees only a first name and their own money. The link reaches the candidate from 60 minutes before to 30 minutes after.
- Double booking is refused by the database on each side, and by a lock per person across the two sides.
- The ledger is append-only and sums to zero, with one key per event. Settlement happens once, and refunds are keyed, so a retry does not pay twice. A payment that arrives late goes back in full.
- Times: exactly 24 hours before counts as free, as worded. India time is a fixed offset, with no summer time to get wrong.
- Production refuses the stand-in payment service, and with payments off both holding and paying are refused.
- Hiring pages, public pages and the API do not import the insider module. The hiring work-email flow does not reveal that an address is an insider's.

## Not checked

- Anything against real Google: whether Gmail keeps our Message-ID, how long its search lags, and its real error reasons. `docs/GMAIL_TEST.md` is the first real test.
- Real payments, and the legal and tax points already in PENDING.
- The screens in a browser. Layout at 375 px was judged only from the styles and from the browser tests' sideways-scroll checks, which were read and not run.
- The browser tests and the full test suite were not run.
