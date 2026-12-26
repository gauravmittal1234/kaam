# Phase 4 plan: outreach and tracking

Written 26 Dec 2026, before coding. Builds on `@/modules/pitch` (Phase 3). Everything here is candidate-side; no hiring-side route reads any of it.

## Shape

A new module `app/src/modules/outreach/` owns sending, follow-ups, replies, the tracker, messages, the hosted pitch page and the LinkedIn / WhatsApp helpers. It reaches pitches only through `@/modules/pitch`'s `index.ts`. The pitch module gains three things: a `sent_at` on a pitch (a sent pitch can no longer be edited and its approval can no longer be cancelled), `markPitchSent`, and `writeCheckedEmail`, which is the pitch pipeline's own draft-check-remove-recheck loop opened up for a single email so follow-ups and AI-assisted replies go through the same evidence check and not a second, weaker one.

## Data (hand-written SQL, dated after `20261226_0911`)

| File                                            | What                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20261226_1400_add_sent_at_to_pitches.sql`      | `pitches.sent_at`                                                                                                                                                                                                                                                                                                                                |
| `20261226_1401_create_outreach.sql`             | `pitch_outreach` (one row per sent pitch: stage, page token, page on/off, snapshot of what the page shows), `outreach_messages` (every outgoing email: first, follow-up, reply; its exact text, approval fingerprint, status, provider ids), `outreach_replies` (incoming: sender, time, text, class), `outreach_events` (timeline, append-only) |
| `20261226_1402_create_dev_mailbox_messages.sql` | the development mailbox for `MailPort`: sent mail and simulated replies                                                                                                                                                                                                                                                                          |

Rules held in the database: one first email per pitch and one message per pitch + step (unique index: the idempotency key); one reply row per provider message per person; a message is "sent" only with a time and provider ids; approved means a time and a fingerprint together; page token unique.

## Ports and adapters

- `MailPort` (`src/ports/mail.ts`): `send(mail)` gains `idempotencyKey`, `fromName`, `inReplyTo`, attachments as bytes, and returns `{ messageId, threadId, rfcMessageId }`. `listThreadReplies({ accountId, threadId, since })` returns replies with `fromName`, `isAutoSubmitted`, `isBounce` hints. Text only: there is no HTML body field at all, so no image can be put in a mail.
- `adapters/mail/dev-mailbox.ts` (default outside production, `MAIL_ADAPTER=dev`): stores in `dev_mailbox_messages`; the idempotency key is unique there, so a repeated send returns the first ids. `simulateReply` writes an incoming row. `/dev/mailbox` (already behind `DEV_TOOLS=1`) lists sent mail and has the simulate-reply form.
- `adapters/mail/gmail.ts` + `mime.ts` (`MAIL_ADAPTER=gmail`): `users.messages.send` on the candidate's mailbox, `users.threads.get` only for thread ids Rolish started. Unit tests against a fake `fetch`. **Not verified**: no Google Cloud project. No OAuth connect screen; with no token the adapter refuses with "Gmail is not connected" and the Send card shows "Connect Gmail — not available yet".
- `FakeMail` stays for unit tests. Production refuses `MAIL_ADAPTER=dev` and `=fake` (existing `productionProblems` pattern); unset in production is `off`.

## Services (each with a test file; database tests against `kaam_test`)

1. **send.ts** — `requestSend(userId, pitchId)`: `getApprovedPitch`, checks (do-not-contact, weekly per-recipient cap counted on sent mail, daily cap `OUTREACH_SENDS_PER_DAY`, failed address), creates the page row and the step-0 message, queues `outreach.send`. `runSend(messageId)` (job): re-reads approval (`getApprovedPitch` for the first email; the stored fingerprint for others), re-checks do-not-contact and caps, sends through `MailPort` with key `pitch-<id>-step-<n>`, records ids, marks the pitch sent, plans follow-ups. Safe to run twice. Tests: sends exact content; link line; no remote images; idempotent on retry and on a crash between send and record; refuses without approval / changed content / do-not-contact / cap; another user's pitch.
2. **followups.ts** — planned rows `FOLLOW_UP_GAP_DAYS` apart from the approved plan; `draftFollowUp` (job) via `writeCheckedEmail`; `saveDraft`, `approveMessage` (fingerprint of exact subject, text, recipient), `requestMessageSend`, `skipFollowUp`; never sent by the system. Tests: due → drafted + notice; unbacked sentence removed; not sent without approval; edit cancels approval; skip; another user's.
3. **replies.ts** — `checkReplies(pitchId)` (job): asks `MailPort` only for threads in `outreach_messages`; stores each new reply; rule first (bounce / auto-submitted hints), then `LlmPort` classification into the fixed set with the text as a delimited untrusted section; real reply → stage "replied", pending follow-ups cancelled, notice; auto-reply or bounce → neither; bounce marks the address failed. `setReplyClass` lets the candidate correct it, and follow-ups are cancelled or restored to match. Tests incl. an injection attempt in a reply.
4. **tracker.ts** — `listTracker(userId, filters)`, `getFunnel(userId)`, `getTrackerPitch(userId, pitchId)` (timeline), `setStage`. Stage: drafted, approved from the pitch; sent / replied automatic; interview, offer, closed, not a fit, withdrawn by the candidate.
5. **messages.ts** — `listConversations`, `getConversation`, `saveReplyDraft`, `requestAiReply` (job, via `writeCheckedEmail`), then the same approve and send as follow-ups, on the same thread.
6. **page.ts** — token (32 random bytes, base64url), `getPublicPitchPage(token)`, `recordPageView(token, userAgent)` (bots ignored by user agent; nothing about the viewer stored), `setPageEnabled`. Public route `/p/[token]` (+ `/p/[token]/voice`): `noindex`, 404 when off.
7. **channels.ts** — the short LinkedIn / WhatsApp text and `recordChannelOpened` (only "opened").
8. **attention.ts** — counts for the top bar; **notify** through `NotifyPort`.
9. **jobs.ts** — `outreach.send`, `outreach.draft_follow_up`, `outreach.draft_reply`, `outreach.check_replies`, `outreach.tick` (finds due follow-ups and threads to check). The worker books the tick on a timer (`OUTREACH_TICK_SECONDS`, default 300).

## Screens

- Pitch review: Send card on an approved pitch (or "Connect Gmail — not available yet" / "switched off").
- `/tracker` (list, funnel, filters by stage and company, empty states) and `/tracker/[pitchId]` (stage, timeline, follow-ups with draft → approve → send, page on/off, LinkedIn and WhatsApp buttons).
- `/messages` and `/messages/[pitchId]` (what was sent, replies as plain text with their class and a correction, reply box with optional AI draft, approve, send).
- `/p/[token]` public page.
- Home: funnel card. Top bar: Tracker and Messages links with counts.
- Record pages live in `(candidate-records)` for a real 404.

## Server actions (`src/app/actions/outreach.ts`, Zod + session + ownership; each has an "another user's record" test)

`sendPitchAction`, `saveDraftAction`, `approveMessageAction`, `sendMessageAction`, `skipFollowUpAction`, `draftFollowUpNowAction`, `setStageAction`, `setReplyClassAction`, `startReplyAction`, `requestAiReplyAction`, `setPitchPageEnabledAction`, `recordChannelOpenedAction`, `markConversationReadAction`; dev-only `simulateReplyAction`.

## Browser tests (`e2e/outreach.spec.ts`, 1440 and 375)

1. approve → send → in the dev mailbox → simulated reply → tracker shows replied, follow-ups cancelled; public page shows the case study, counts a view; page off → 404; another person gets 404 on tracker and messages records.
2. a follow-up falls due (test-database-only script moves its date) → draft appears → approve → send → in the dev mailbox.

## Order

Migrations and schema → port + adapters → pitch module additions → send → follow-ups → replies → tracker → page → messages → channels → actions → screens → browser tests → docs.
