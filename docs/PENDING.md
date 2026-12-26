# Pending on the founder

Things the build cannot do without you. Add to this list during the build; do not block on it.

## Accounts and keys
- [ ] Google Cloud project (two: test and production) with the Gmail API enabled and an OAuth client. Needed to verify sending and reply reading for real.
- [ ] Trial keys for two email finders (Anymail Finder first) to test accuracy on about 50 live Indian roles.
- [ ] Final product name and domain.
- [ ] A hosting choice and a hosted database (Supabase Mumbai was the researched option).

- [ ] An email-sending service and a verified sending domain for sign-in codes. The app can already hand codes to any HTTPS address (`NOTIFY_ADAPTER=webhook`, see decision 26), but something must sit at that address and send the email; once you pick a service, a direct adapter for it is a small job. A production server will not start without this.
- [ ] `AUTH_SECRET` for production: a random value of 32 or more characters, kept in the host's secret store. The app refuses to start in production without it.
- [ ] A GitHub (or other) remote. `.github/workflows/ci.yml` is written but has never run.
- [ ] Tell the app how many of the host's own proxies sit in front of it: `TRUSTED_PROXY_HOPS` (usually 1 behind a single load balancer; ask the host). Production will not start until it is set. If it is set too low or to 0, the sign-in limits per network address do not apply; if too high, a caller can fake their address.
- [ ] `NOTIFY_WEBHOOK_SECRET` for production, kept in the host's secret store alongside `AUTH_SECRET`.
- [ ] Gemini for real resumes: confirm the Google account behind `GEMINI_API_KEY` is on a paid plan whose terms say prompts are not used to train models, and that it may process personal data of people in India. Until you say so, real candidates' resumes should not be sent (the default adapter is the fake; set `LLM_ADAPTER=gemini` to turn reading on).
- [ ] File storage for production (resumes and voice recordings). Today they are written to a folder on the server's disk.
- [ ] The background worker (`npm run worker`) must run beside the web app wherever it is hosted; without it resumes are never read.
- [ ] Roles: production must run the worker with `JOB_FEED_ADAPTER=live`, or no job board is ever read and Matches says "No roles have been read yet". Unset means off.
- [ ] Roles: review the curated company list (`app/src/modules/companies/seed-list.ts`, 39 companies). Industry, headquarters and stage were written from public knowledge and not re-checked; size is blank for all. Add sources or corrections, and add or remove companies.
- [ ] Roles: decide whether reading these public job-board feeds every 6 hours and showing the postings inside Kaam is acceptable under each provider's terms (lawyer, with the items below). The reader identifies itself as `KaamJobFeedSync/0.1` with no contact address; add a contact address once the domain exists.
- [ ] Matching: the AI note on top matches uses Gemini when `LLM_ADAPTER=gemini`. It sends the posting, the profile headline, skills and wanted roles (no name, no pay). Covered by the same Gemini terms check as resumes, above.

- [ ] Pitches: an email-finder service and its key (Hunter, Apollo or similar). Today the finder is a stand-in that finds nothing, so a named hiring manager has no address unless the job post prints one or the candidate types it. The adapter for a real service is not written; tell me which service.
- [ ] Pitches: switch on real company-website reading (`WEB_RESEARCH_ADAPTER=live`) after a look. It has only been run against test servers on this machine, never a real site. It reads at most 4 pages per company every 14 days and names itself `KaamCompanyResearch/0.1` with no contact address; add one once there is a company email.
- [ ] Pitches: the do-not-contact list has no screen. Entries are added with `addDoNotContact(...)` by a developer. Decide who may add entries and how someone asks to be on it (a public form or an address).
- [ ] Pitches use Gemini when `LLM_ADAPTER=gemini`: the profile without the name, the job post and the company's pages are sent. Same terms check as resumes, above. One draft is about 5 to 7 calls and took about two minutes in the trial.
- [ ] Pitches: the worker must also run for pitches (drafting and re-checks happen there).

- [ ] Outreach: **Gmail sending and reply-reading are not verified.** The adapter (`app/src/adapters/mail/gmail.ts`) is written from Google's documentation and tested only against faked responses; it has never talked to Google. Needed from you: a Google Cloud project, the OAuth consent screen, and Google's review for reading mail (decision already taken; see the Gmail items above). The "Connect Gmail" screen is not built: with `MAIL_ADAPTER=gmail` the app says "Connect Gmail — not available yet" and sends nothing.
- [ ] Outreach: things in the Gmail adapter that only a real mailbox can settle (review 04 changed the code for the first four; none of it has been run against Google): whether Gmail keeps our Message-ID (it is now read back after a send, and a lost answer is never sent again, only looked for in Sent); how fast a just-sent message shows in a search of Sent (until it does, a send whose answer was lost stays "could not confirm"); whether the reason codes Kaam reads for "too many requests" are the ones Gmail sends; whether a `kaam.invalid` Message-ID hurts spam scoring; the ~5 MB limit; and how bounces and auto-replies are recognised.
- [ ] Outreach: production must set `MAIL_ADAPTER` (`gmail`, or leave unset for off). The development mailbox is refused in production.
- [ ] Outreach: confirm decision 63 (one line with the pitch-page link is added under the approved email) and decision 65 (20 messages per candidate per day).
- [ ] Outreach: attachments are plain text files, not PDF (decision 64). Say if a PDF is needed before launch.
- [ ] Outreach: a re-recorded voice intro replaces the old recording, so a pitch page that included the old one stops playing it (the page still works). Decide whether old recordings should be kept for pages already sent.
- [ ] Outreach: the worker must run for sending, follow-up drafts and reply checks. AI-drafted follow-ups and replies and reply sorting use Gemini when `LLM_ADAPTER=gemini` (the reply text is sent as untrusted data); same terms check as resumes.
- [ ] Outreach: a send Kaam could not confirm shows "We could not confirm that this was sent. Kaam is checking and will not send it twice." and is looked at again every 10 minutes. With Gmail there is no way yet for the candidate to settle it by hand ("it is in my Sent folder" / "it is not"). Decide what that should be before Gmail goes live (decision 100).
- [ ] Outreach: Gmail Message-IDs are made with `AUTH_SECRET`. Changing that secret while a send is in doubt means that send can no longer be found in Sent and stays "could not confirm". Change it only when nothing is sending.
- [ ] Outreach, with the first real Gmail test: two review items were left for then (review 04, items 20 and 26): a bounce of the copy address blocks the To address instead, and a reply answers our own message rather than theirs, which threads badly in Outlook and Apple Mail.
- [ ] The worker now refuses to start without `NODE_ENV`. `npm run worker` supplies `development`; a hosted worker must set `NODE_ENV=production` itself.
- [ ] `npm run dev` now listens on this machine only, so the app cannot be opened from a phone on the same Wi-Fi. Say if that is needed; the development mailbox would then need a lock first.
- [ ] Matching: a recompute still scores every open role for each candidate (it no longer rewrites them). Fine at thousands of roles; to be revisited when a recompute takes more than a few seconds (review 04, item 17).
- [ ] Roles: a saved or dismissed role can come back as new when its posting closes and a duplicate posting takes its place (review 04, item 33). Rare; not fixed.

- [ ] **Run `extension/MANUAL_TEST.md` on real calls** (about 45 minutes, needs a second person): Google Meet, Zoom web client and Teams web, in Chrome and ideally Edge. Tab audio has never been captured in any test; until this is done the notetaker's main function is unproven.
- [ ] **Chrome Web Store listing** (nothing was published). Needed: a Chrome Web Store developer account (one-time US$5 fee, verified email, and for a company listing a verified publisher); the production Kaam address to build with (`KAAM_ORIGIN`); a public privacy policy page; the store's privacy form (single purpose, a justification for each of `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting` and the host permission, and the data-use declarations for audio and account data); screenshots and a 128-pixel icon (a placeholder icon is in `extension/static/icons/`); then Google's review, which is slower for audio-capturing extensions. Edge Add-ons is a separate, similar listing.
- [ ] The final product name: "Kaam" appears in the extension's name, popup and recording sign.

## Company and legal
- [ ] Registered company; the legal name must match across Google, the payment gateway and Meta.
- [ ] Lawyer, for pitches in particular: is it acceptable to (1) store a hiring manager's name and work email that a candidate typed or a finder service returned, (2) keep a company-wide record that an address was written to this week, and (3) copy a few pages of a company's public website as evidence for claims? What must the do-not-contact and removal process look like?
- [ ] Lawyer: (a) whether Google's AI-tools rule covers Kaam's inbox reading and Connect-your-AI; (b) finding and using hiring managers' work emails under Indian data law; (c) recording interviewers' voices; (d) insider sessions sold as Kaam's own service and payment regulation.
- [ ] Chartered accountant: tax treatment of insider payouts.
- [ ] Privacy Policy must say that resumes are read by Google's Gemini and how long resume files and voice recordings are kept; there is no deletion schedule yet.
- [ ] Privacy Policy, Terms, Refund and Cancellation, Grievance Officer name and contact.
- [ ] Quotes for the yearly Gmail security assessment.
- [ ] Hiring: read decision 88 and 89 with the lawyer's advice on pitches: a pitch sent by email is also shown, inside Kaam, to everyone at that company whose work email is checked. The candidate is told before Send. Decide whether that should instead be a choice the candidate makes per pitch.
- [ ] Hiring: the work-email check uses a short hand-kept list of free-mail, disposable and two-part domain endings. Replace with the full public-suffix list and a maintained disposable-domain list before launch.
- [ ] Hiring: there is no admin screen. A company added by a hiring user stays "Not reviewed" until someone runs `markCompanyReviewed`. Decide who reviews, and what review means.
- [ ] Hiring: a work email is checked once and never again. Decide how often it must be re-checked, and what happens to a person who has left the company.
- [ ] Hiring: anyone with an address at a company's domain can post roles and read every application to that company. Decide whether the first verified person should approve later ones.
- [ ] Privacy Policy must say that an application (name, pitch email, case study, tailored resume, voice intro) is copied to the company's verified hiring users and how long it is kept; there is no deletion or withdrawal yet.
- [ ] A lawyer's view on the notetaker before real users: the notice wording, the logged confirmation, all-party-consent places (California, Germany and others in the research note), and Kaam's position under the DPDP Act as holder of the interviewer's voice and words.
- [ ] The list of employers that forbid candidate notetakers: who maintains it and what counts as a source. The research note has one named employer with a written ban; the server phase needs the first entries.
- [ ] Terms with the transcription provider that forbid training on the audio and allow deletion right after transcription.

- [ ] Groups: name the Grievance Officer and give a contact address (set `GRIEVANCE_OFFICER_NAME` and `GRIEVANCE_OFFICER_EMAIL`). Until then the Groups screens say "to be named".
- [ ] Groups: someone must work the reports queue. The clocks are built (acknowledge in 24 hours; act in 2 hours on nudity, impersonation and child-safety reports, 3 hours on a court or government order, 36 hours on other unlawful content, 7 days otherwise) but there is no staff screen, no alert when a report arrives and nobody on call. `listReportQueue`, `acknowledgeReport` and `platformTakedown` exist as functions only.
- [ ] Groups: lawyer to confirm the intermediary duties as built (decisions 150 to 152): what is kept for 180 days and what is blanked at once when an author deletes, the report categories and their clocks, the reminder wording about offer letters, salary slips and relieving letters, and whether a monthly compliance report or other duties apply at Kaam's size.
- [ ] Groups: a person can hold a candidate account and a hiring account under two email addresses. Kaam treats them as two people and cannot tell (decision 144). Decide whether that is acceptable or needs a rule in the Terms.
- [ ] Network: Privacy Policy must say that a candidate's uploaded connections (names, profile addresses, company, job title, connected date of people who are not Kaam users) are stored until the candidate deletes them, that emails in the file are dropped, and that job titles alone may be sent to Google's Gemini when the candidate presses "Sort the rest with AI". Lawyer to confirm holding third parties' details on the candidate's behalf under Indian data law.
- [ ] Network: the on-screen steps for requesting the export from LinkedIn were written from memory and were not checked against LinkedIn's settings pages tonight. Check them, and check a real export file made after 20 December 2026 (the parser was tested only on made-up files in both shapes).
- [ ] Network: the list of company aliases (for example a trading name and a registered name) is empty. Decide who keeps it.

## Product decisions to confirm
From hiring: decision 83 (which addresses count as a work email), 84 (companies added by hiring users are "not reviewed"), 88 and 89 (a sent pitch also appears for the company's hiring team on Kaam, and the candidate is told first), 90 (apply through Kaam needs a drafted pitch), 93 (what the candidate is told about stages), 95 (the hiring team writes first).
From outreach: decision 63 (a link line is added to the email), 65 (20 messages a day), 70 (what cancels follow-ups), 75 (what counts as a view).
From the pitch work, these three most need your eye: decision 50 (a pitch can be approved with your own unchecked sentences), decision 52 (a pitch may go to the careers inbox alone when nobody is named), decision 54 (one pitch per recipient per week).
See `docs/DECISIONS.md`, second table. Each was taken on your behalf so the build could continue.
From the review of phases 2 to 4 (`docs/reviews/04-outreach.md`): decision 105 (the claims check is stricter and removes more AI sentences; read a few real drafts to judge it), 108 (the AI can no longer file a reply as automatic or as a bounce), 109 (changes 54: the one-a-week rule counts sent mail, not approvals), 110 (automatic follow-up drafting stops after three tries), 111 (a company's earlier pages are kept when its site cannot be reached).
- [ ] Review 04, item 30, for you to decide: a match row stores "the posted pay range reaches your minimum" or "is below your minimum". No figure is stored, but two such rows on roles with public pay put the candidate's minimum between two numbers for anyone who could read the table. Only the candidate's own screens read these rows and the AI is never given these reasons. Decision 36 says the minimum is "never stored with a match". If that is to be read strictly, the pay reason must be worked out when the list is shown instead of stored.
- [ ] Keeping unsent audio on the computer for up to 24 hours (see the decision above), or delete at stop no matter what.
- [ ] Whether "My voice only" should also need the override tick when the employer forbids notetakers (built: yes).
- [ ] Whether to restrict the notetaker to known call sites (built: any tab, with a note).
- [ ] From Network and Groups: decision 134 (connection emails are not stored at all), 136 (how a re-upload merges), 144 (groups need a candidate account; the dual-account case), 150 (what an author's delete erases at once and what is kept 180 days), 151 (report categories and clocks), 153 (a removed member cannot rejoin), 155 (a shared role is a link; other members can open it only if it is in their own matches), 156 (what blocking does).
