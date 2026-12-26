# Review of the hiring side, network and groups at commit e92b6c9 — findings to fix

Read-only review, 26 Dec 2026. Nothing was run except reading files and `git`. No tests, migrations, server or worker were started, so every finding comes from reading the code path; the races are reasoned from the lock and transaction order, not reproduced. Uncommitted edits by other agents were not reviewed. Paths are relative to the repository root.

Commits covered: 4f646cd, 97fe0f0, 32a4134, 0900445 (hiring) and e156f1f, f8de020, aa87b2c, e92b6c9 (network, groups).

Status: FIXED OR ANSWERED (27 Dec 2026). High: 2 of 2 fixed. Medium: 10 of 10 fixed. Low: 17 fixed, 2 fixed in part with the rest deferred and the reason given (18, 20). None was found not to be a defect. Each item below says what was done and in which commit. Plan: `docs/plans/06c-hiring-groups-review-fixes.md`.

Counts: 2 high, 10 medium, 19 low. No critical finding. Among correctly separated companies I found no path by which one reads or changes another's records; finding 1 is a way for unrelated companies to be treated as one. I found no path by which pay, scores, groups or connections reach a hiring response.

## High

1. **The work-email check accepts shared domain endings and many free mailboxes, and can merge unrelated companies.** `app/src/modules/hiring/domains.ts:9-62,119-170,190-197`, `app/src/modules/hiring/verify.ts:171-174,283-306`, `app/src/modules/hiring/queries.ts:53-81`. An ending missing from `TWO_PART_ENDINGS` (`com.vn`, `com.pe`, `com.ua`, `co.tz`, `github.io`) is treated as a company's own domain. PENDING already says the list must be replaced before launch; it does not record this consequence.
   - Scenario A: Ana at `ana@firm-a.com.vn` adds her company. `registrableDomain` gives `com.vn`, and that is stored as `email_domain`. Binh at `binh@firm-b.com.vn` then verifies. `domainAndParents` includes `com.vn`, so Binh is put in Ana's company and reads its applications, resumes, private notes and messages.
   - Scenario B: `yahoo.fr`, `hotmail.fr`, `outlook.fr`, `web.de`, `comcast.net` and `yahoo.com.br` are not on the free list. The first person with such an address creates a company on that domain; everyone else with a mailbox there joins it.
   - Fix: vendor the full public-suffix list including its private section, and refuse a domain that is itself a suffix. Use a maintained free-mail list. Until then, refuse any ending the code does not recognise.
   - Tests: `domains.test.ts` covers only listed endings and listed providers. Add an unlisted ending, a regional free mailbox, and two users under one shared ending.
    - **FIXED in `b217cb3`.** Reproduced: two strangers under `com.vn` landed in one company. The public suffix list with its private section (`tldts`), a published free-mail list (`email-providers`) and a disposable list (`disposable-email-domains-js`) replace the hand-kept one; all ship their data, nothing is fetched. A domain that is itself an ending, or whose ending is unknown, is refused. `npm run review:companies -- domains` reports stored domains the new rule refuses and changes nothing. Decision 161.

2. **A self-created company can use any name, and candidates are not told it is unreviewed.** `app/src/modules/hiring/verify.ts:178-183,297-302`, `app/src/modules/hiring/queries.ts:83-93`, `app/src/app/(candidate)/matches/[roleId]/page.tsx:82,287`. Nothing compares the name with companies already on Rolish. `isCompanyShownAsVerified` (`verify.ts:407`) has no caller. Decision 84 keeps the word "verified" off candidate screens, but the text there, "someone whose work email at this company was checked", supports the false name.
   - Scenario: the owner of `evil-example.com` adds a company named after a well-known employer already on Rolish and posts a role. Candidates see that name with the sentence above and use Apply through Rolish. The impostor receives names, resumes, case studies and voice intros.
   - Side effect: network matching goes by unique name (`app/src/modules/network/service.ts:156-161,220-233`). A second company with the same name removes the "people you know" card for the real company, for every candidate. If the name is not yet on Rolish, the fake role shows the candidate's real connections as working there.
   - Fix: refuse or hold a name that matches an existing company's normalised name; show the checked domain and "not reviewed by Rolish" on the role and on the Apply screen; hold roles of unreviewed companies until review.
    - **FIXED in `50adad0`.** Reproduced. A company its own hiring user added is unreviewed until a person runs `npm run review:companies`; until then it takes no applications and no pitches, and candidates see the checked domain and "Not reviewed by Rolish". A name already on Rolish, or a known alias, is held and not created. Decisions 162 and 163, replacing 84. Browser test: `e2e/hiring.spec.ts`.

## Medium

3. **The intake sends the voice intro and name as they are now, not as approved.** `app/src/modules/hiring/intake.ts:49-60`, `app/src/modules/pitch/application.ts:49,68,77`. `getPitchDocuments` reads the current voice intro and profile name. The sweep copies them after the pitch was sent and compares nothing with the approval.
   - Scenario: a pitch goes out with voice intro A. The candidate records B before the next sweep, or while the worker is down (the window is three days). The hiring team receives B, which was never approved for this pitch.
   - Fix: store the voice id and name with the sent pitch, or compare with the approved ones at intake and leave the voice out when they differ. Add that test.
    - **FIXED in `5172392` and `50adad0`.** Reproduced. The approval stores the name and voice intro; intake gives the hiring team those or, if the recording has changed, no voice. Pitches approved before this have no such record and are not copied. Decision 164.

4. **A pitch can reach the hiring team without the candidate having seen the "also on Rolish" notice.** `app/src/app/(candidate-records)/pitches/[pitchId]/page.tsx:28`, `app/src/modules/hiring/intake.ts:56`, `app/src/modules/hiring/queries.ts:212-229`. The notice is decided when the page renders; intake decides by who was verified at `sentAt`.
   - Scenario: no one at the company is verified when the candidate opens the page. A hiring user verifies, then the candidate presses Send on the open page (or the queued mail goes out later). The pitch appears on Rolish, and the candidate was not told first, contrary to decisions 88 and 89.
   - Fix: record at Send whether the notice was shown and require it at intake.
    - **FIXED in `5172392` and `50adad0`.** Reproduced. Send records whether the notice was on the screen it was pressed on; intake requires it. Decision 164.

5. **The intake sweep reads only the oldest 500 sent pitches of the last three days.** `app/src/modules/pitch/queries.ts:473-489`, `app/src/modules/hiring/intake.ts:81-96`. Pitches to companies with no verified user never become applications, so they stay in the batch on every run. This is the same kind of defect as finding 1 of review 04.
   - Scenario: 600 pitches are sent in three days, most to companies not on the hiring side. Newer eligible pitches are not looked at until older ones leave the window, so they arrive up to three days late. Each ineligible pitch also has its full documents loaded on every run, before the cheap company check.
   - Fix: select in SQL only pitches with no application whose company had a verified user at `sent_at`.
    - **FIXED in `50adad0`.** Reproduced with more waiting pitches than one batch. SQL now selects only pitches that can be taken in.

6. **Editing a role can reopen one that was just closed, and the save is not atomic.** `app/src/modules/hiring/roles.ts:242-262`, `app/src/modules/roles/queries.ts:230-235`. `isOpen` is read before any lock; `applyPostings` then sets `closed_at = NULL`. The `roles` row and the `posted_roles` row are saved in separate transactions.
   - Scenario: Priya saves an edit while a colleague closes the role, or while the last other member leaves. The close is undone and candidates can apply again. Separately, a failure between the two saves leaves the public text new and the apply method old.
   - Fix: one transaction that locks the role, re-checks that it is open and that the actor is still verified, and saves both rows.
    - **FIXED in `75cc807` and `50adad0`.** Reproduced the undone close. One transaction locks the company's roles, checks the role and the person again, and saves both rows.

7. **Two open roles with the same title and text: candidates are matched to only one.** `app/src/modules/roles/queries.ts:271-284`, `app/src/modules/matching/queries.ts:138`. `regroupDuplicates` was written for job boards but also runs on roles posted on Rolish.
   - Scenario: a team posts the same role once for Pune and once for Kochi. The second is marked a duplicate and is left out of matching. The hiring screen still says it is open, and it receives no matches until the first closes.
   - Fix: leave `provider = 'kaam'` out of the grouping, or include location in it, or warn the poster.
    - **FIXED in `75cc807`.** Reproduced. Roles posted on Rolish are left out of duplicate grouping.

8. **Deleting all connections resets the daily upload and AI limits.** `app/src/modules/network/queries.ts:378-384`, `app/src/modules/network/service.ts:97-101,349-355`. The rows that the limits count are deleted too.
   - Scenario: upload, run five AI sorts, delete everything, repeat. One account can make unlimited AI calls.
   - Fix: keep a count that holds no connection data (user and time only) until the day has passed.
    - **FIXED in `3f2c75e`.** Reproduced. `connection_usage` holds a person, a kind and a time, survives delete-all, and is emptied of anything older than a day. Decision 173.

9. **An author can rewrite a reported post, and the reported words are lost.** `app/src/modules/groups/posts.ts:153-171`, `app/src/modules/groups/post-queries.ts:122-132`. `editPost` does not look for reports, and neither the edit nor the report keeps the earlier text.
   - Scenario: a post with someone's phone number is reported. The author edits it to "hello". The moderator sees harmless text and dismisses the report. The 180-day preservation in decision 150 covers deletion but not this.
   - Fix: store the text with the report when it is made, and refuse edits while a report is open.
    - **FIXED in `becb22f`.** Reproduced. The words are stored with the report, and an edit is refused while a report is open. Decision 168.

10. **The most serious reports can leave Rolish's queue without Rolish seeing them.** `app/src/modules/groups/posts.ts:195-198,245`, `app/src/modules/groups/safety.ts:190-203,237-243`, `app/src/modules/groups/safety-queries.ts:166-183,224-227`. Any removal closes every open report on the content, and the queue lists only open reports.
    - Scenario: a post is reported as child safety. Its author deletes it, or a friendly moderator removes it, ten minutes later. The report is resolved, so it is no longer in the queue; no acknowledgement is ever shown as overdue and nobody at Rolish learns of it. A moderator can also remove their own reported post this way, although `resolveReport` forbids deciding a report about oneself.
    - Fix: for priority 1, record that the content is gone but keep the report open for the platform. Keep unacknowledged reports in the queue whatever their state.
    - **FIXED in `becb22f`.** Reproduced for an author's delete and a moderator's removal. A priority-1 report stays in Rolish's queue until Rolish decides it, and any report stays until it is acknowledged. Decision 169.

11. **Text in taken-down and closed groups is never purged.** `app/src/modules/groups/safety-queries.ts:266-271,328-357`, `app/src/modules/groups/queries.ts:118-127`. Only posts and comments with `purge_after` are blanked. Taking down or closing a group sets nothing on its content.
    - Scenario: a whole group is taken down under an order. Its posts, comments and the reporters' words stay in the database for good, although decision 150 says 180 days. The group's open reports also stay in the queue as overdue. Reporter details on a dismissed report about content still in place are kept indefinitely too.
    - Fix: on takedown or closure, set removal and `purge_after` on the group's content and close its reports; purge details 180 days after any report is resolved. The purge test covers only a single removed post.
    - **FIXED in `becb22f`.** Reproduced. Taking down or closing a group removes its content, closes its reports and starts the 180 days; the purge then blanks it, and groups closed earlier are swept too. Details of any decided report go 180 days after the decision. Decision 170.

12. **Comments after the 200th are never shown.** `app/src/modules/groups/constants.ts:31`, `app/src/modules/groups/post-queries.ts:283-300`. The oldest 200 are read, with no next page.
    - Scenario: a busy post has 200 comments. Every later comment saves without an error but appears to no one, so it cannot be reported, removed by a moderator or deleted by its author from the screen. Two members can fill a post in a day (100 comments each).
    - Fix: page the comments, or show the newest with "show earlier".
    - **FIXED in `becb22f`.** Reproduced. The newest comments are shown, with "Show earlier comments". Decision 172.

## Low

13. **Two last members leaving together leave roles open.** `app/src/modules/hiring/verify.ts:336-346`. Each locks only their own user row and still counts the other. Roles stay open with no team. Fix: lock the company before counting.
    - **FIXED in `50adad0`.** Reproduced with both leaving at once. The company is locked before counting.
14. **Apply through Rolish checks outside the insert.** `app/src/modules/hiring/intake.ts:173-187`. A role closed, or a last member leaving, between the check and the insert still produces an application. The content is still exactly what was approved. Fix: re-check inside the transaction.
    - **FIXED in `50adad0`.** Reproduced. Role, company and team are checked again inside the transaction.
15. **Stage changes have no limit.** `app/src/modules/hiring/applications.ts:185-219`. Switching between two visible stages emails the candidate each time. Fix: cap or combine the notices.
    - **FIXED in `50adad0`.** Every move is on the tracker; at most 3 emails a day about one application. Decision 167.
16. **The work-email code mail carries text chosen by the requester.** `app/src/modules/hiring/verify.ts:223-229`. The new company's name goes into mail sent to any address on a domain that passes, so it can hold a message or a web address. Fix: leave the name out until the address is confirmed.
    - **FIXED in `50adad0`.** The typed company name is no longer in the mail.
17. **"Already used" is answered before any count.** `app/src/modules/hiring/verify.ts:194-198`. A hiring account can test addresses without limit to learn which are verified on Rolish. Fix: count first, and give one neutral answer.
    - **FIXED in `50adad0`.** The try is counted first and the answer is the same whether or not the address is taken; its owner is told. Decision 166.
18. **Former employees keep access.** Verification does not expire and a colleague cannot remove someone (decision 96). A person who left the employer still reads new applications. Fix: periodic re-check, or removal by a colleague.
    - **FIXED in part, in `50adad0`.** The check lapses after 90 days and can be renewed early. Removal by a colleague is not built: a founder choice, in PENDING. Decision 165.
19. **An apply link can disguise its host.** `app/src/modules/hiring/roles.ts:97`, `app/src/modules/roles/sync.ts:52`. `https://known.example@evil.example/x` is accepted, and the candidate's button does not show the host. Fix: parse the URL, refuse user information, show the host.
    - **FIXED in `e7c5db3` and `50adad0`.** Links with user information are refused, and the candidate sees the host beside the button.
20. **Newest notes and messages disappear past a limit.** `app/src/modules/hiring/application-queries.ts:134,224,246`. Notes stop at the oldest 500 and messages at the oldest 1,000; applications stop at the newest 500 a role. None says so. Fix: read newest first and page.
    - **FIXED in part, in `50adad0`.** Notes and messages show the newest when there are more than fit, and say so. Paging back is deferred: 500 notes or 1,000 messages on one application is far beyond real use.
21. **A deleted voice file leaves a broken player.** The application keeps `hasVoiceIntro` true after the candidate deletes the recording, and the file answers 404. Fix: derive the flag from the live file.
    - **FIXED in `50adad0`.** The flag comes from the live file.
22. **A company's website domain is ignored once it has an email domain.** `app/src/modules/hiring/queries.ts:67-70`. Staff who use the website domain create a second company. Fix: match either, or hold for review.
    - **FIXED in `50adad0`.** The website domain is matched as well, and never replaces an email domain.
23. **Post and comment limits can be raced.** `app/src/modules/groups/posts.ts:121-127,212-224`. Posting locks one group's membership and commenting locks one post, so parallel requests across groups or posts pass the daily cap. `reportContent` does this correctly with a per-user lock. Fix: use the same lock.
    - **FIXED in `becb22f`.** Reproduced. One lock per person, as for reports.
24. **Someone who has left a group cannot be blocked or unblocked.** `app/src/modules/groups/groups.ts:535-545`, `app/src/modules/groups/queries.ts:224-236`. Their posts remain, but both actions need a current membership. Fix: resolve the person from the post or from the caller's own block list.
    - **FIXED in `becb22f`.** Reproduced. Block and Unblock are on the post or comment itself and work after its author has left. Browser test: `e2e/groups.spec.ts`.
25. **A revoked invite can still admit someone.** `app/src/modules/groups/groups.ts:439-443`. The invite is read before the group lock and not checked again. Links made by a moderator who was later removed also keep working. Fix: re-read the invite under the lock; revoke a moderator's links with the role.
    - **FIXED in `becb22f`.** Reproduced. The invite is read again under the group's lock, and a moderator's links end with the role. Decision 171.
26. **Owner repair does not re-check, and misses closed accounts.** `app/src/modules/groups/groups.ts:289-302`, `app/src/modules/groups/queries.ts:321-331`. The list is read before the lock, so two runs can promote two owners. An owner whose account is deleted still counts as an owner, contrary to the function's comment. Fix: re-check under the lock and join live users.
    - **FIXED in `becb22f`.** Reproduced both halves.
27. **A report made while the author deletes is empty.** `app/src/modules/groups/safety.ts:97-131`. The content is read without a lock. If the delete commits in between, the words are already blanked and the new report stays open with nothing to judge. Fix: lock the content row, and store the text (finding 9).
    - **FIXED in `becb22f`.** Reproduced. The content is locked and its words stored with the report.
28. **Rolish has no way to close some reports.** `app/src/modules/groups/safety.ts:268-330`. The platform can acknowledge a report, or take down a post, comment or group. It cannot dismiss a false 2-hour report, which a moderator cannot dismiss either, and cannot act on a reported member. The functions have no caller yet (decision 152), so this matters before staff use them. Fix: add a platform "no action" and a member removal, both recorded.
    - **FIXED in `becb22f`.** `platformDismissReport` and `platformRemoveMember`, both recorded. There is still no staff screen. Decision 169.
29. **Network merge faults.** `app/src/modules/network/parse.ts:54-74,187-188`, `app/src/modules/network/queries.ts:120-125,299-312,330-345`, `app/src/modules/network/service.ts:108`.
    - A person who gains, loses or changes a profile address becomes a second row, and both count in "You know N".
    - One unclosed quote swallows the rest of the file with no error, and everyone swallowed is marked missing.
    - A role group set by AI stays after the job title changes.
    - A company cleared by hand returns with the next upload, contrary to decision 138.
    - The 30,000 limit counts people marked missing.
    - Fix: refuse a file that ends inside a quote; match on name and date as a second step; keep "cleared by the candidate" as a source; reset the AI group when the title changes.
    - **FIXED in `3f2c75e`.** All five reproduced. A second step matches on name and connected date, only when exactly one person fits; with no date nothing is guessed. The 30,000 cap is per file, and 60,000 are kept in all. Decision 174.
30. **An email address inside another cell is kept.** `app/src/modules/network/parse.ts`. The email column is dropped, but an address typed into a name, company or position is stored, and one in a position can be sent to the AI. Decisions 134 and 139 say otherwise. Fix: strip address-shaped text from every kept cell.
    - **FIXED in `3f2c75e`.** Reproduced. Address-shaped text is dropped from every kept cell.
31. **Tests that assert too little.** `app/src/modules/hiring/access.test.ts`, `app/src/app/actions/hiring.test.ts`. Both replace the session with a mock, and `requireVerifiedHiringPage` and `getHiringPageActor` have no unit test; the browser tests cover them for an unverified user and for one outside company. Missing cases: voice re-recorded before intake (3), verification between page load and Send (4), edit against close (6), delete-all against the limits (8), edit after a report (9), a 2-hour report closed by its author (10), group takedown then purge (11), and concurrent leaving (13).
    - **FIXED across the commits above and `fb1e3dc`.** Each missing case listed has a test, and `hiring/session.test.ts` runs the page guards against real session rows; only the cookie jar and the redirect are stand-ins.

## Looked at and found sound

- Every hiring read and write is scoped by the company of the signed-in user, read again on each request. Leaving ends access at once, and another company's record answers "not found".
- Look-alike and suffix-string domains are refused, because whole labels are compared. Listed endings such as `co.in` work.
- Work-email codes: hashed, expiring, attempts counted, capped under locks, and one address verifies one account.
- Hiring responses carry no pay, match score, contact details, groups or connections. Candidates cannot read notes or see who moved a stage, and notices name no company, role or person.
- Apply through Rolish: the fingerprint covers the name, documents and voice id, and the object inserted is the one that was checked.
- Groups: every function starts from the account kind in the database, so hiring accounts are refused. Non-members get "not found". Removed members cannot rejoin. Invite tokens are 256-bit, stored only as a hash and shown once.
- Reports: moderators never see who reported. The daily report cap is counted under a per-user lock. Due times match decision 151.
- The purge does not run early: moderator and platform removals keep the text for 180 days, and it is safe to run again.
- Connections: every statement carries the user's id, deletion removes the rows, and logs hold counts only. The AI receives position titles and no name, address or company column.
- `safeLinkedInUrl` refuses other schemes, user information, ports and look-alike hosts. Preamble, BOM, quoted commas and line breaks are read correctly.
- Untrusted text is rendered as plain React text. Links in posts must be https and carry `noopener noreferrer nofollow ugc`.
