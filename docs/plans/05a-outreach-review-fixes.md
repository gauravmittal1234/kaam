# Plan 05a: fixes for the review of Phases 2 to 4

Source: `docs/reviews/04-outreach.md` (4 high, 15 medium, 18 low). Each finding is checked
against the code first and reproduced with a failing test before any change. A finding that
is wrong is recorded as such with the evidence. One commit per finding or small group.

## Order and shape of the work

| Step | Findings | Files | Test first |
| --- | --- | --- | --- |
| 1 | 1 (reply checks stop at 200) | `outreach/tick.ts`, `outreach/queries.ts`, migration `last_checked_at` | 450 open pitches; every one is queued within three ticks |
| 2 | 5 (stuck "queued") | `lib/jobs/queue.ts` (`enqueueIn`), `outreach/send.ts`, `drafts.ts`, `tick.ts` | job is queued in the same transaction; a queued message with no live job is re-queued by the tick, and failed after a day |
| 3 | 2, 36, 21 (send record) | `outreach/send.ts`, `queries.ts`, `pitch/index.ts`, `pitch/documents.ts`, `ports/mail.ts`, migration (`sending` status, `send_key`, `send_hash`, `handed_at`, `pitches.send_locked_at`) | crash between mailbox and record; edit during send; re-approved text is a new key; a follow-up looks for a reply before it goes |
| 4 | 6 (follow-up prompt) | `outreach/drafts.ts` | the AI request holds no recipient name, candidate name or page link |
| 5 | 3, 7, 19 (evidence check) | `pitch/claims.ts`, `pitch/screen.ts` (new), `pitch/context.ts`, `pitch/text.ts`, fakes | job post tells the extractor "no claims": the invented sentence is removed; company quote cannot back a candidate claim; a "Hello …" line with a fact is checked |
| 6 | 8 (resume) | `pitch/resume.ts` | a highlight moved to another job is dropped; number words |
| 7 | 9, 10, 11, 20, 22, 23 | `pitch/people.ts`, `pitch/queries.ts`, `outreach/replies.ts`, `drafts.ts` | one test each |
| 8 | 4, 12, 13, 25 to 28 (Gmail) | `adapters/mail/gmail.ts`, `mime.ts`, `ports/mail.ts`, migration `mail_send_attempts` | timeout after Google accepted, then retry: one send; forged Message-ID in the inbox is ignored; 403 rate limit is retried |
| 9 | 14, 15, 31, 32 | `adapters/job-feed/*`, `adapters/web-research/*`, `roles/sync.ts` | 1 MB of unclosed `<script` finishes fast; skipped postings stay open |
| 10 | 16, 17, 29, 30 | `matching/*` | stale AI note is not written; unchanged rows are not rewritten; "from" pay |
| 11 | 18 | `research/*` | a failed read keeps the earlier pages and is retried after hours |
| 12 | 33, 34, 35, 37 | as named in the findings | one test each, or a one-line reason for deferring |
| 13 | hiring intake | `hiring/intake.ts` | intake does not copy a pitch whose mail never went |
| 14 | docs | merge `08a-notetaker-notes.md` into DECISIONS, PENDING, BUILD_LOG | none |

## Design notes for the four highs

1. **Fair rotation.** `pitch_outreach.last_checked_at`; the tick takes the 200 least
   recently checked (never checked first) and stamps them as it queues. With N open
   pitches each is reached every `ceil(N / 200)` ticks.
2. **Send in three committed steps.** (a) Under the message and pitch locks: check
   everything, store the idempotency key and the hash of the exact mail, set the message
   to `sending` and lock the pitch against edits. Commit. (b) Hand the mail to the mailbox
   outside any transaction, then record `handed_at` and the provider ids in their own
   statement. (c) Mark sent, publish the page, plan follow-ups. A retry resumes at the
   step that is missing and never repeats (a) on changed content. The key holds the
   content hash, so different text is never the same key. Only an error the mailbox
   states as "not accepted" ends as "failed, nothing was sent"; an unknown outcome stays
   `sending` and is checked again, never re-sent blind.
3. **No sentence unchecked.** Every sentence must come back from the extractor. A sentence
   it reports with no claim is screened twice: by rules in code (metrics, money, years,
   number words, the candidate's employers: these always need evidence) and by a separate
   AI call that sees the sentences only, never a source. Unless both clear it, it counts
   as "not reported on" and is removed (AI draft) or shown "not checked" (candidate text).
4. **Gmail.** A committed row per account and key before the request; Message-ID from a
   keyed hash; the look-up accepts only a message labelled SENT; a retry that finds an
   unfinished attempt and no message answers "unknown", which the sender treats as
   "check again later", never as "send again". Still marked not verified.

## Migrations

Dated after `20261226_1803`. Additive only.
