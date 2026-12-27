# Security and privacy review of the whole app at commit 11bb5dd — findings to fix

Independent, read-only review of `lane/integ4` at `11bb5dd`, 27 Dec 2026. The earlier reviews covered each feature alone. This one looked at how the merged features act on each other.

**How it was done:** I read the code and proved what I could with three throwaway test files, each run alone. The tests used fictional people, fake adapters and scratch databases.

**Not run:** the full test suite, a build, a dev server, a browser, `npm audit`, and any outside service.

**Clean-up:** nothing was fixed or committed. The worktree, the test files and all scratch databases are removed. Besides `kaam_review11_test` I made one more, `kaam_review11_mig`, for the migration check.

Paths are relative to `app/` unless they start with `docs/` or `extension/`.

**Counts: 1 high, 5 medium, 4 low.**

Status: findings 5, 6, 8, 9 and 10 FIXED on `lane/fix11b` (27 Dec 2026). Findings 1, 2, 3, 4 and 7 are being fixed on another lane.

## High

1. **A company whose review is withdrawn keeps its applicants' data and can still act in Rolish's name.** `src/modules/hiring/access.ts:26`, `src/modules/hiring/applications.ts:147-398`, `src/modules/hiring/application-queries.ts:133,175`
   - **Cause:** the hiring guard checks only the work email. `getApplication`, `listRoleApplications`, `getHiringHome`, `readApplicationVoice`, `moveStage`, `sendHiringMessage` and `addNote` filter by company but never look at the review. Interviews and offers do, through `withCompanyApplication` (`src/modules/hiring/together.ts:71`).
   - **Scenario:** staff find that a company is a fraud and take the approval back. Its people can still:
     - open every application, with the resume, email and case study;
     - write to candidates, so a new meeting link in a message gets round the interview hold;
     - move people to "offer" or "hired", and each move sends the candidate an email from Rolish.
   - **Confirmed by test:** after withdrawal, the hiring user read the name, resume and email text. They sent a message with an outside meeting link and moved the application to "offer" and then "hired". The candidate got three notices. `proposeInterview` was refused, as intended. The voice route uses the same unguarded lookup, but that part is read only because the test application had no recording.
   - **Overlap with PENDING line 126:** that line asks whether messages should stop during a hold and mentions only the candidate writing. It does not cover reading applications, stage moves or the hiring side writing.
   - **Fix:** check the review in the shared company lookup and lock. While on hold, show the team a neutral "on hold" screen with no applicant data. Refuse messages, stage moves and notes, except closing an application. Add a test that runs every hiring function against a company on hold.
   - **Fixed.** A hold is stored on the company, and one shared rule filters every lookup. The team sees a neutral screen with no applicant data. Messages, stage moves, notes and voice are refused; closing works. `src/modules/hiring/held.test.ts` runs every hiring, interview and offer function that takes a hiring user against a held company, and fails when a new one is not in its list (360, 362 to 364).

## Medium

2. **Staff cannot put a curated or job-feed company on hold.** `src/modules/hiring/queries.ts:33`, `src/modules/hiring/verify.ts:451`, `src/app/(staff)/actions.ts` (`unapproveCompanyAction`)
   - **Cause:** "reviewed" means "no hiring user created it, or it has a review date". Clearing the date of a company Rolish added therefore changes nothing.
   - **Scenario:** someone gets a mailbox at a listed company's domain, passes the work-email check and starts misusing applications. "Take back" answers that the company still counts as reviewed. The audit log nevertheless records `company.review_removed`. I found no other staff control that stops that team.
   - **Confirmed by test:** after `markCompanyReviewed(id, false)` on such a company, it was still reviewed and its team could still propose an interview.
   - **Fix:** store an explicit hold (`held_at`, reason, who) that overrides every other rule, and use it in the one "reviewed" expression. Let staff also remove one person's verified link to a company. Do not write the audit line when nothing changed.
   - **Fixed.** "Take back" puts any company on hold, with a reason and who did it, and staff can lift it. Staff can remove one person from a company. No audit line when nothing changed (361, 371, 372).

3. **Pitches still go by email to a company that is not reviewed or is on hold.** `src/modules/pitch/index.ts:143,399`, `src/modules/outreach/send.ts:266,415`
   - **Cause:** decision 162 says such a company takes "no pitches". Only the Rolish application path enforces that. Starting, approving, sending and follow-ups never check.
   - **Scenario:** a candidate has an approved pitch when staff withdraw the review. The first email still goes, with the tailored resume attached. Approved follow-ups go later too. The pitch page shows no warning (`src/app/(candidate-records)/pitches/[pitchId]/page.tsx`).
   - **Confirmed by test:** with the company unreviewed, approve and send went through, the mail left and two follow-ups were planned. That a follow-up would also be sent is read only.
   - **Fix:** check the review in `startPitch`, `approvePitch` and `requestSend`, and again in `commitToSend`, which covers follow-ups. Cancel waiting follow-ups when a hold starts, and tell the candidate in the neutral words used for interviews.
   - **Fixed.** Checked at start, retry, approval, Send and again under a lock at the moment of sending, which covers follow-ups and replies. A hold cancels waiting follow-ups and tells the candidate once. Pitches to feed companies nobody has joined work as before (365 to 367).

4. **A connected assistant is never told that a company is not reviewed.** `src/modules/assistant/tools.ts:277-367,728`
   - **Cause:** the website shows "Not reviewed by Rolish" and the checked domain. `list_matches`, `get_role` and `start_pitch` drop both. By reading, `compare_posted_pay` and `get_pitch` do too.
   - **Scenario:** an impostor posts a role under a well-known name. The assistant recommends it as a strong match and starts a pitch. The one warning meant to protect the candidate never appears in that conversation.
   - **Confirmed by test:** the answers of the first three tools for an unreviewed company hold no sign of it.
   - **Fix:** add `company_review: "not reviewed by Rolish"` and the checked domain to every tool that names a company. Refuse `start_pitch` there, together with finding 3.
   - **Fixed.** Every tool that names a company gives `company_domain` and `company_review`, and `start_pitch` is refused. A test calls every reading tool and checks each company it names (368).

5. **Saving the profile or preferences starts up to 10 AI calls each time, with no limit.** `src/app/actions/profile.ts:49,65`, `src/modules/matching/recompute.ts` (`aiKey`), `src/modules/matching/explain.ts`
   - **Cause:** every save queues a recompute. Changing the headline, a skill, or a preference that alters a reason clears every AI note, so the top 10 are written again. The queue only merges saves that are still waiting. Other AI features have daily limits. PENDING 44 covers only the scoring cost.
   - **Scenario:** a script changes one word in the headline every minute. That is up to about 14,000 calls a day from one free account.
   - **Confirmed by test:** five headline changes, each followed by a recompute, made 10, 20, 30, 40 and 50 calls.
   - **Fix:** give each person a daily limit on match notes, counted before the call. When it is used up, keep the fixed-rule matches without a note. Also delay the AI part a few minutes after a save so that quick edits share one run.
   - **FIXED** (11dfb44). 30 notes a day for each person, counted under a lock before the call. After a save the notes wait 5 minutes; the first ones come at once. A note survives a change of skills that leaves the match the same (decisions 380 to 382).

6. **Failed jobs keep private text in the database, unredacted.** `src/lib/jobs/queue.ts:221,233`
   - **Cause:** when a query fails, the database layer puts every value into the error text. The logger cuts those values out (`src/lib/logger.ts`). The queue stores the same message, up to 2,000 characters, in `jobs.last_error`. Finishing the job later does not clear it, and I found no code that deletes old jobs.
   - **Scenario:** saving a Gmail reply fails once and is retried. The reply text and address now sit in `jobs`. Disconnecting Gmail erases reply text elsewhere but not there. The same applies to draft text and to address details in any job.
   - **Confirmed by test:** a failing job stored `params: Dear Priya, my private reply text asha@example.test`. The log line for the same error did not contain it.
   - **Fix:** share the logger's cleaning step and use it in `fail`. Clear `last_error` when a job completes. Add a migration that cuts everything after `params:` from stored rows.
   - **FIXED** (85782c1). The queue uses the logger's cleaning, which now also catches a failed query wrapped in another error. The error is cleared on completion. Migration `20261227_1200` cleans stored rows (decision 383).

## Low

7. **Insiders at a company on hold are still listed and bookable.** `src/modules/insiders/queries.ts:98,135`, `src/modules/insiders/profile.ts:151`
   - **Cause:** the review is checked only when the insider asks for a work-email code.
   - **Scenario:** a fraudulent company is withdrawn. Its "insider" stays listed under that name, and candidates can pay them.
   - **Confirmed by test:** the insider was listed and a test payment confirmed a booking. This is low only because payments are off in production. Fix it before they are turned on.
   - **Fix:** add the shared "reviewed" rule to `LISTED` and `lockActiveProfile`. Decide what happens to sessions already booked.
   - **Fixed.** Not listed, not bookable, and a payment that arrives later goes back. Booked sessions that have not begun are cancelled with a full refund (369, 370).

8. **Interview proposals have no daily email limit.** `src/modules/interviews/index.ts:156,201,281`, `src/modules/interviews/types.ts:28-29`
   - **Scenario:** a hiring user proposes and cancels over and over. Stage changes and detail changes stop emailing after three a day, but these do not.
   - **Confirmed by test:** 30 rounds sent one candidate 60 emails at once, for one application. By reading, `proposeNewTimes` can add up to 20 rounds per interview, and offers allow 30 per application.
   - **Fix:** use one daily limit of notices per application across interviews and offers. Always let through the cancelling of a booked interview.
   - **FIXED** (196651f). Five emails a day for each application, shared by interviews and offers. A booked interview that is cancelled or moved is always emailed about (decisions 384 and 385).

9. **Production starts without `APP_URL` or `DATABASE_URL`.** `src/lib/config.ts:53-54,224`
   - **Scenario:** one setting is forgotten on deploy. The app starts, and links in emails and the assistant sign-in address point to `http://localhost:3100`. Without the database setting it looks for a local `kaam_dev`. A plain-http `APP_URL` is refused only when Gmail is on.
   - **Confirmed by test:** production settings without both loaded cleanly with those two defaults.
   - **Fix:** require both in `productionProblems`, and require https for `APP_URL` always.
   - **FIXED** (e65ab89). Both are required, and `APP_URL` must be https, with no exception for this machine (decision 386).

10. **Requests marked as prefetch get no security headers.** `src/proxy.ts` (`config.matcher`)
    - **Cause:** a request with `next-router-prefetch` or `purpose: prefetch` skips the proxy. `next.config.ts` sets no headers of its own. The answer has no content policy, no frame protection, and none of the no-store and no-referrer rules for `/p/` and `/waitlist/` links.
    - Read only. I found no direct attack.
    - **Fix:** set the headers that need no nonce in `next.config.ts` for every path, or drop the `missing` rule.
    - **FIXED** (68c877b). The rule is dropped (decision 387).

## Looked at and found sound

**Private pay**

- Only `private-pay.ts` names the table. Its readers are the candidate's own preferences page, matching and the candidate's offer help.
- Matching prompts leave out pay reasons. Pitch prompts carry no pay and no name. The negotiation prompt gets the offer, postings and asks, never the minimum.
- Assistants read a score, order, count and filter worked out without pay, and never see the AI note. The tracker can show that an offer exists, but no amount.
- Counter drafts have their own table and never become reply drafts. Notices, audit rows and job payloads hold no figures.

**Interview notes**

- They reach only the candidate. A thank-you note becomes a reply draft only when the candidate presses for it.
- Every note must quote the transcript and pass a second check.

**Who can call what**

- I listed all 31 route handlers, all pages and all server actions. Every one that needs a sign-in, role or ownership check has it.
- Intended exceptions: sign-in and out, the public pitch page and its voice, waitlist links, and OAuth and its public metadata. The development mailbox answers "not found" in production.
- Hiring pages without a visible guard take their actor from `getHiringPageActor`.
- Cookie-based changing routes check the origin. The notetaker routes and `/mcp` take only their own bearer tokens.

**Sessions and tokens**

- The four kinds live in separate tables and cannot stand in for each other.
- OAuth uses PKCE and exact redirects, and reusing a refresh token ends the grant. I found no open redirect.

**Company on hold, the parts that work**

- Accepting interviews and offers, reminders, links and calendar entries stop.
- New applications, pay ranges and the network's company matching leave out unreviewed companies.

**Text from strangers**

- Prompts put it in marked data sections with strict answer shapes.
- Mail headers refuse line breaks. Calendar text is escaped. The waitlist CSV neutralises formulas.
- Group text is plain, and only https links become links. Staff emails hold only counts and a link.

**Files**

- Types are checked by content. Keys are random and paths are checked.
- Reads are limited to the owner or the company that received the file. A deleted voice intro stops playing everywhere.

**Costs and sending twice**

- Pitches, reply drafts, counters, resume reads, notes, audio, network sorting, codes, messages and posts all have limits.
- Sends are locked and safe to retry.

**Migrations**

- The 19 files that main lacks applied in order to a database at main's state holding a few rows. No row was lost, work types were filled in correctly and one recompute job was queued.
- The files only add, rename or widen. None deletes data.

**Dependencies**

- Both lock files match their `package.json`. Every package has an integrity hash and comes from the npm registry.
- Some app versions are ranges in `package.json`, but the lock file fixes them.

## Not checked

- Known vulnerabilities in dependencies (`npm audit` was left out as agreed).
- Real Gmail, Gemini, job boards or a deployed proxy, and headers on a running server.
- The extension in a real browser. I read its manifest and the server side only.
- Migrations against a realistic copy of data, or while an old version of the app is still running. The upgrade test had rows in only five tables.
- Load, timing attacks and backups.
- Limits already recorded in PENDING and DECISIONS are not repeated here.
