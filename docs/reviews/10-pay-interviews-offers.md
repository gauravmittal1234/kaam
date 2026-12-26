# Review of pay, interviews, offers and contract work at commit 00cfd46 — findings to fix

Read-only review, 27 Dec 2026. I read the phase's server code and most of its screens. Findings marked "Reproduced" were run in one throwaway test file against `kaam_review10_test` and its worker databases, all dropped afterwards. Findings marked "Read only" come from tracing the code. No dev server, worker process, browser or email was used. Paths are relative to the repository root.

**A run you did not allow:** my first test command swallowed the file path as a flag's value, so Vitest ran the whole suite once (about 4 minutes), against my review databases only. I saw it only when it finished. The second run was confirmed as one file.
- Result: 2129 passed, 13 skipped, 1 failed. These counts include my throwaway tests.
- The failure is `app/src/modules/assistant/tools.test.ts:214` (`get_conversation: Something went wrong`), "withholds the text of replies from a real Gmail mailbox". I did not find the cause or re-run it. Run that file alone before merging.
- The opt-in live tests were among the skipped ones. I made no call to an outside service on purpose, but I did not monitor network traffic during that run.

Commits covered: fa80c17, f42d082, 9457ac7, d4f7ea1, 8b5bc9b, 64f681e, 8725ba1, 0e50358, 8e74f96, 00cfd46.

Status: FIXED on `lane/fix10`, 27 Dec 2026. All 13 findings were judged real. The outcome is under each one; each has a test that failed before the fix, except the wording in 9.

Counts: 0 high, 5 medium, 8 low. I found no path by which the candidate's minimum, current pay or private pay notes reach the hiring side or a counter prompt. I found none by which another company or another candidate reaches an interview, offer or draft.

## High

None.

## Medium

1. **An offer is compared with the posting without checking that both are the same kind of work.** `app/src/modules/negotiation/index.ts:87-98,107-110`. Only the pay period is compared. The role's `engagement` is never read, and a full-time offer multiplies any monthly posting by twelve. This breaks decision 318. Reproduced both ways:
   - A 6-month contract posted at ₹5 to 6 lakh a month, answered with a full-time offer of ₹48 lakh, shows "Below the range". The contract rate was turned into ₹60 to 72 lakh a year.
   - A salaried role posted at ₹2 to 3 lakh a month, answered with a contract at ₹3.5 lakh a month, shows "Above the range".
   - Consequence: the candidate negotiates or accepts on a false comparison.
   - The draft has the same gap (`app/src/modules/negotiation/draft.ts:67-74`). For an ₹8,000-a-day contract offer on a salaried role, the AI was given `posted_pay: ₹45,00,000 to ₹60,00,000 a year` and told it may cite it.
   - Fix: compare, and pass `posted_pay` and `similar_pay`, only when the role's kind of work matches the offer's. Otherwise say they cannot be compared.
   - Tests: `negotiation.test.ts:69` covers only a day rate against yearly pay.
   - **Fixed.** One function, `workKindOf` in `src/lib/engagement.ts`, says what kind of work pay is for, and `negotiation/compare.ts` is the one place that decides whether an offer may be set against it. On another kind of work, or when the posting does not say, there is no comparison, no range, and neither `posted_pay` nor `similar_pay` goes to the AI; the screen says why. Match scores use the same function, so a part-time or fixed-term role is no longer set against the yearly minimum (decision 340).

2. **An interview goes on after the application is closed.** `app/src/modules/interviews/index.ts:182-218` (`proposeNewTimes`), `:307-345` (`acceptSlot`), `app/src/modules/interviews/queries.ts:332-359`; `app/src/modules/hiring/applications.ts:187` (`moveStage`) leaves interviews alone. Only `proposeInterview` checks for a closed stage. Reproduced:
   - Priya proposes times, then moves Asha to "Not moving forward". Asha can still accept a time, and it is booked.
   - Both then get "an interview is coming up" the day before. Priya could also offer new times on the closed application.
   - Consequence: a rejected candidate prepares for and joins a call nobody plans to hold.
   - Fix: when an application is closed, cancel its open and booked interviews in the same transaction and tell the candidate, or ask the team first. Refuse accept and new times on a closed stage, as `answerOffer` does for "not moving forward". Leave closed ones out of reminders.
   - **Fixed.** `moveStage` cancels proposed, change-asked and future booked interviews in its own transaction and sends one notice that also covers the stage. It goes out even when the day's three stage emails are used. Reopening brings nothing back. For applications closed before this, accepting, asking for and offering times are refused and no reminder goes out; cancelling works (341).

3. **After Rolish withdraws a company's review, its interviews and offers still work for the candidate.** `app/src/modules/hiring/together.ts:92-101` (`withOwnApplication` has no company check), `app/src/modules/interviews/queries.ts:332-359`. Reproduced: after `markCompanyReviewed(companyId, false)`, the candidate could accept both the time and the offer. The meeting link was still shown, reminders went to both sides, and the company's upcoming list still named the interview.
   - Scenario: staff find that a "company" is a fraud and remove its review. The team can no longer write, but the candidate is reminded to join its link and can accept its offer with no warning.
   - Fix: refuse accepting while the company is not reviewed, hide the link, stop reminders, and show a plain notice. Declining and cancelling should still work.
   - **Fixed.** Accepting a time or an offer, and asking for other times, are refused with neutral words. Link, attendees and note are removed on the server, no calendar entry can be downloaded, no reminder goes to either side, and the company's upcoming list leaves the interview out. Declining and cancelling work. All of it returns with the review (342). The thread and counters are left open, and nobody is emailed that an interview is on hold: see PENDING.

4. **The pay range can count the role itself, and jobs that are not full time.** `app/src/modules/pay/queries.ts:68-73`, `app/src/modules/pay/index.ts:38-42`, `app/src/modules/roles/queries.ts:281-284`. Reproduced: a range of "₹30 lakh to ₹95 lakh, 5 postings at 3 companies" appeared where only two postings were sound evidence.
   - **Own posting:** a company lists one job on its Greenhouse board and on Rolish. Copies posted on Rolish are never grouped, so the board copy counted as evidence for the same job and set the top of the range (₹95 lakh).
   - **Lever's "Fixed-term"** is stored in its own words (`app/src/adapters/job-feed/shared.ts:102`), gets no `engagement`, and is not in the `SHORTER` pattern. It counted as full time.
   - **"(Part-time)" in the title**, with no employment type, also counted. Greenhouse never gives a type (`greenhouse.ts:82`), so this affects that whole feed.
   - Fix: for evidence, count one posting per company, title and place whatever its source, and leave out the role's own company's copies of that title. Test the title as well as the type, and add fixed-term, temporary and similar words.
   - **Fixed.** One posting per company, title and shared place counts, the newest, whatever board it is on. The role's own company posting the same title is left out. Part-time, fixed-term, temporary and similar work is told by the label or the title. Pay by the month with no word on the kind of work is not evidence for either kind (340, 343).

5. **The check on AI drafts lets through claims nobody made.** `app/src/modules/negotiation/draft.ts:80-98`, `app/src/modules/negotiation/figures.ts:88-111`. The check asks only whether a number appears somewhere in the data, not what it is said to be. With empty reasons, `draftProblems` returned no problem for each of these (reproduced on the function, not with the real model):
   - "My current pay is ₹48 lakh": that is the offer's own figure.
   - "Similar roles pay ₹52 lakh a year": that is the candidate's own ask.
   - "With my 5 years of experience": the 5 came from "5 open postings".
   - "I accept the offer as it stands and will resign today."
   - "I am in final rounds with two firms."
   - "That would double my pay", and "a joining bonus of ₹2 lakh a month".
   - Consequence: the company's ESOP text goes into the prompt, so hidden instructions there have the same room. The candidate still has to press Send, but the screen reassures them that every figure came from them, the offer or a posting.
   - Fix: refuse statements about current pay, acceptance, resignation, experience and other processes unless `candidate_reasons` says them. Tie each amount to its label and period. Leave posting counts out of the known figures. Or let the model fill fixed sentences.
   - **Fixed.** The model writes no text any more. It picks from fixed statements, which code fills from the asks and from what postings state; the reasons are the candidate's own words, unchanged. ESOP text is not sent to it. All seven claims above are tests (344).

## Low

6. **Moving an outside interview does not raise SEQUENCE.** `app/src/modules/interviews/index.ts:425-438,467-481`. Reproduced: same UID, 28 December then 30 December, both `SEQUENCE:0`. A calendar may ignore the second file and keep the old day. Fix: add one on every edit.
   - **Fixed.** Every edit adds one.

7. **No calendar cancellation can be downloaded once a booked time is given up.** `app/src/modules/interviews/index.ts:220-227,529`, `app/src/modules/interviews/components/InterviewViews.tsx:117-118`. Asking for other times, or offering new ones, clears the start, so the calendar file is null. It stays null if the interview is then cancelled (reproduced for ask, then cancel). For a plain cancellation the CANCEL file exists, but no screen links to it. While other times are being arranged, nothing says to remove the old entry. Fix: keep the last booked time for a CANCEL file, link to it, and show the "remove it" line in this state too.
   - **Fixed.** The last booked time is kept (migration `20261227_1000`). A cancellation file, with no link or note in it, can be downloaded on both sides while times are being arranged and after a cancellation, next to the words that the earlier time no longer stands (345).

8. **Old postings count with no age limit.** `app/src/modules/pay/queries.ts:67-75`. Reproduced: a posting dated 1 January 2022 was one of the five. The dates are shown, so it is disclosed. Fix: leave out postings older than a set age, for example 12 months.
   - **Fixed.** Postings older than 365 days are left out (343).

9. **"First-year cash" includes money the same page says may not be received.** `app/src/modules/offers/types.ts:80-86,122-129`. Fixed pay is added in full and marked "Guaranteed", while its note says provident fund or gratuity may be inside it. A candidate with ₹48 lakh "fixed" reads ₹48 lakh of cash. Read only. Fix: call it "First-year pay on paper", and use "Fixed" in place of "Guaranteed".
   - **Fixed.** "First-year pay on paper", and "Fixed" in place of "Guaranteed" (346).

10. **A normal sentence can make drafting fail.** `app/src/modules/negotiation/draft.ts:91-95`. "Thank you for the offer from Tidewater" and "hoping for a better offer" are refused as mentions of another offer, and "₹52-lakh" is refused as an unknown figure (all reproduced). Two such tries end in "The draft had something you did not say" and use up one of the 10 daily drafts. Fix: allow "offer from" this offer's company, drop "better" and "higher", and accept a hyphen before the unit.
   - **Fixed.** Solved with 5: there is no check left to refuse a draft. The three sentences are tests. The hyphen is also read by the figure checker, which is now a test helper.

11. **A hiring user can send a candidate unlimited emails.** `app/src/modules/interviews/index.ts:230-248`. Saving interview details sends a notice even when nothing changed. Reproduced: 40 identical saves, 40 notices. Fix: do nothing when the details are the same, and cap notices per day as stage changes do.
   - **Fixed.** Saving the same details does nothing. Changed details are emailed about three times in 24 hours for one application, and always shown (347).

12. **A counter can go out about terms that were just replaced.** `app/src/modules/negotiation/index.ts:265-296`. The offer is checked as open before the transaction and never again. If the team changes the terms in between, the message about the old ones is still sent. Read only. Fix: check again under the application lock while sending.
   - **Fixed.** `sendCandidateMessage` takes a check that runs once the application is locked, and the offer is read there under its own lock. The test changes the terms while the message waits for that lock.

13. **An acceptance can reach nobody.** `app/src/modules/hiring/together.ts:136-157`, `app/src/modules/hiring/notify.ts:36-51`. If every work-email check at the company has lapsed, the notice is dropped without a log line. Reproduced: offer accepted, 0 notices, and nothing in the service reports it back. Fix: log it, and tell the candidate that the team may not have been told.
   - **Fixed.** It is logged as `hiring.team_not_reachable`, with the company's number only. Offers record when the team was told (migrations `20261227_1010` and `_1020`), and the offer page asks the candidate to write to the team themselves when it was not (348).

## Looked at and found sound

- **Private pay:** the minimum is compared inside `private-pay.ts`, and only below, meets or above comes out, to the candidate alone. Interviews and offers do not read it. Counter prompts carry neither the minimum, private pay notes nor the offer's note. The match note sent to the AI leaves out pay reasons. Notices and calendar files contain no pay, and audit entries for offers hold no amounts.
- **Access:** every hiring write checks the work email, company and review again inside the transaction. Reads are limited to one company and never include outside records. Candidate reads and writes are limited to the owner. The calendar route answers 404 for anyone else's interview.
- **Turn-taking:** both sides lock the application first. The database refuses double bookings and a second live offer. Accept against change, withdraw or cancel ends one way, and a double press counts once. Terms of a Rolish offer never change in place, and expiry is checked on accept.
- **Times:** India time is a fixed offset and impossible dates are refused. Slots that have passed or belong to an earlier round cannot be accepted. The calendar file spells out the zone, folds at 75 bytes and escapes typed text. SEQUENCE rises for Rolish interviews.
- **Links:** video links must be plain https with no hidden user name, and the real host is shown.
- **Reminders:** each is claimed in one update, so two workers cannot both send it, and a new booking resets it.
- **Sums:** monthly rate times months is right, and a day rate is never turned into a month or a year. ESOP has no value anywhere. Lakh and crore are never rounded to a different figure.
- **Pay range:** closed roles, sample data, other currencies, unreviewed companies, and weekly, daily and hourly pay are left out of a full-time range. Contract, part-time and internship pay is left out when the board's own label says so. The minimum sample holds.
- **Matching:** roles marked contract or project are not compared with the yearly minimum, and match sorting does not use pay.
- **Sending a counter:** it goes only on the candidate's press, with the text on screen, and to the Rolish thread. For outside offers it is copied or saved as a reply draft.
- **Migrations:** all ten applied, on top of main's current files including 0400 to 0520, to a database with existing roles, a user and a preference. No row was lost. A "PM (Contract)" role labelled Full-time stays full time until its board is next read, as the file says.

## Not checked

- Screens in a browser, the Playwright tests, and the calendar file in a real calendar app.
- The real model's drafts. Finding 5 shows what the check allows, not how often the model writes it.
- The merge: a trial merge with main reports conflicts in `llm.json`, both tracker pages, `CandidateFrame.tsx`, `resume.test.ts`, `tables.ts`, `worker/main.ts` and three docs. The merged result was not tested.
- Any database that already has the 0700 files but not main's 0400 to 0520. The migration runner refuses files dated before the newest applied one (`app/src/lib/db/migrate.ts`), so such a database would stop there. I did not look at `kaam_dev`.
- `outreach_events` rows during the 0720 constraint change were not seeded. The new list contains every earlier kind.
- Legal wording of the "not a signed contract" line, already in PENDING.
