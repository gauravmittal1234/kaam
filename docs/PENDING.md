# Pending on the founder

Things the build cannot do without you. Add to this list during the build; do not block on it.

## Start here (30 December 2026)

Rolish opens to everybody on the free plan (decision 922). It is in the order it matters.

**Look at first**

1. Sign in at https://app.rolish.in and say what looks wrong. New since the last look: the web resumes, the account pages, every phone screen, the guided tour, the plan pages, the invite and share pages, the interview recorder, writing with your own AI, and the pricing page on rolish.in.
2. Two real people who may be quoted on the website, each with written permission. Nothing is made up in their place.

**Choices that are yours (what is set until you say otherwise)**

- Insider sessions: ₹400 to ₹1,000 for 20 minutes and ₹1,000 to ₹2,500 for 45, with 70% to the insider (decision 876).
- Pitches written by a person's own AI use up a free pitch, and nothing while a pass is on (decision 843, `OWN_AI_PITCHES_COUNT`).
- The side panel reads a LinkedIn page only when its icon is pressed. LinkedIn's terms do not like any tool that reads its pages, so a person's account could be warned. `ROLISH_PANEL_LINKEDIN=no` leaves LinkedIn out.
- Interview notes: how many are free each month. Two are advised; one costs about $0.34 to $0.47.
- The public job pages (`JOB_PAGES_ENABLED`) are off. Advised: on, after the job boards were read again.
- The offer for the first 100 companies is off (`FOUNDING_OFFER`), as you asked.

**Now that anybody can sign up**

3. One person's name, title and contact for complaints, shown publicly (decision 727). It need not be the founder. Then `GRIEVANCE_OFFICER_NAME` and `GRIEVANCE_OFFICER_EMAIL`. Until then the website shows support@rolish.in only, and somebody must read that mailbox.
4. Paid plans for Resend and Supabase. Resend's free plan sends 100 emails a day, 3,000 a month: after that **nobody gets a sign-in code** until the next day. Supabase's has no backups of its own and may pause. Also the daily limit on AI, $5 for everybody together (`AI_DOLLARS_PER_DAY`): about 14 pitches a day at $0.35 each.
5. More Gmail testers, until Google's review: each needs adding twice, in the Google console under Audience and in `GMAIL_TESTERS` on the server (at most 100). Then Gmail for everybody: a second Google project, then Google's review for reading mail, with a yearly security check by an outside company that costs money. Without it only listed testers can connect Gmail, and each connection ends after 7 days: the present one about 3 January 2027.

**Before real money**

6. A registered business: Razorpay's live mode, and a company name on receipts, need it (decision 728).
7. Razorpay in Live Mode: keys limited to the server's address (13.205.97.227), a second webhook, and some money in the balance for refunds (`docs/PAYMENTS.md`). The test keys and test webhook are on the server; payments are off.

**Small, any time**

8. When this version is live: make the repository private again, after setting a small spending limit (Settings, Billing and plans). One release costs about $0.60 over the free allowance.
9. Google Search Console: look in a day or two whether the sitemap was read. Do not delete its record at GoDaddy.
10. **Send the side panel to the Chrome Web Store** (about 15 minutes; the steps are in the store guide you were given). The account is declared **non-trader**. Change it to trader before an extension is listed; that shows a legal name, phone and address publicly.
11. Press **Disconnect** once at the end of the Gmail test, and say yes to one test alert email from the server.
12. Switches that are off, for you to open (`CHECK_ENABLED` was opened on 30 December): `PREVIEW_ENABLED` (open jobs without an account), `PREVIEW_RESUME_ENABLED`, `JOB_PAGES_ENABLED` (open jobs, companies and the monthly hiring report at rolish.in/open-jobs, for search engines: steps in `docs/SERVER.md`), and `INVITE_REQUESTS_ENABLED` ("Ask for an invite" on the website, which keeps people's email addresses).
13. The list of recently funded startups needs a look every week, about 45 minutes (`docs/RAISED_LIST.md`). After 14 days the page says it is old.
14. The free AWS plan ends about 27 June 2027. Upgrade before that or the server closes.
15. An accountant's look at the in-hand salary calculator, before many people trust it.
16. Say if you want something else than: a candidate may write to a company only they named, before anybody has reviewed it (decision 552); one new pitch a week from each candidate to a careers inbox, at most 10 a day from everybody; companies of 201 to 1,000 people, or of unknown size, use the order for 50 to 500; the Backdoor comparison page does not say that we studied Backdoor.

**Set aside by you**

- WhatsApp (decision 733). The first part is kept on the branch `n29-whatsapp`. Nothing to do at Meta until it is picked up again.
- A cloned voice for pitches (decision 734). People record their own.
- A lawyer. We read the rules and decide (decisions 726 to 731). Every line below that says "lawyer" now means that.

## Accounts and keys
- [x] Google Cloud test project `rolish-518919` with a Gmail login for this computer (values in `.env`). A second, production project is needed before launch.
- [ ] Trial keys for two email finders (Anymail Finder first) to test accuracy on about 50 live Indian roles.
- [x] Product name and domain: Rolish, rolish.in (registered with GoDaddy until 26 Dec 2027). Still open: a trademark check by a lawyer before spending on a logo or rolish.com.
- [x] A hosted database: Supabase, Mumbai, made on 27 Dec 2026. All 87 migrations are applied and the tables match the local ones. The server uses it. The address is `SUPABASE_DATABASE_URL` in `.env`.
- [x] The server: AWS Lightsail, Mumbai, $12 a month, created on 27 Dec 2026 with your yes (`docs/SERVER.md`). Look at the credit the day after, to see that it pays for Lightsail.
- [x] Who is invited while Rolish is private: three addresses, given on 27 Dec 2026. They are only in the server's settings.
- [x] Supabase's pooler ignored the 60-second lock limit. The app now sets it another way, and it holds there (27 Dec 2026).
- [ ] Supabase gives its public API roles rights on every new table. Row Level Security, with no policies, blocks `anon` and `authenticated` from every row. The rights are not needed; take them away as well.
- [ ] Supabase runs PostgreSQL 17; the tests run on 16. Run them once on 17 before launch.
- [ ] Before real people join: move Supabase to a paid plan, for automatic backups and so the project is not paused.

- [x] The email-sending service is Resend (chosen 27 Dec 2026). The sender is built: `NOTIFY_ADAPTER=resend`. On 27 Dec 2026 one test sign-in email was sent to the founder, and Resend reported it delivered.
- [x] Resend: `mail.rolish.in` is verified, and `RESEND_API_KEY` is in `.env`. The sender is `NOTIFY_FROM=Rolish <no-reply@mail.rolish.in>`; nobody can reply to it.
- [ ] Resend: the key was made with full access. Change it to sending access, for `mail.rolish.in` only.
- [ ] On this computer codes still go to `/dev/mailbox`: the sample people have made-up addresses, and mail to those would bounce and harm the domain's name.
- [ ] Resend's free plan stops at 100 emails a day and 3,000 a month (checked 27 Dec 2026). After that nobody can get a sign-in code. Move to a paid plan before launch.
- [ ] Tell the production server its own address and its database: `APP_URL` (the `https` address people open, such as https://rolish.in) and `DATABASE_URL`. It will not start without both.
- [ ] `AUTH_SECRET` for production: a random value of 32 or more characters, kept in the host's secret store. The app refuses to start in production without it.
- [x] A GitHub remote exists. The first CI run failed two browser tests; causes and fixes are in `docs/BUILD_LOG.md`, phase 6c. CI has not run on the fixes yet.
- [ ] Tell the app how many of the host's own proxies sit in front of it: `TRUSTED_PROXY_HOPS` (usually 1 behind a single load balancer; ask the host). Production will not start until it is set. If it is set too low or to 0, the sign-in limits per network address do not apply, and one script can stop new people from joining the waitlist, and new assistant apps from registering, for as long as it runs; if too high, a caller can fake their address.
- [ ] For production, in the host's secret store: `RESEND_API_KEY`, with `NOTIFY_ADAPTER=resend` and `NOTIFY_FROM`.
- [ ] AI terms: Rolish writes and reads with Claude (your key, 27 Dec 2026); Gemini only writes down recordings. Have the lawyer confirm that Anthropic's commercial terms and the paid Gemini terms allow personal data of people in India and rule out training on it. Claude Opus 5.6 keeps requests for 30 days; that cannot be turned off for this model.
- [ ] Before sign-ups open to the public: the name and contact address of a Grievance Officer. The groups page shows no name until it is set (`GRIEVANCE_OFFICER_NAME`, `GRIEVANCE_OFFICER_EMAIL`) and promises an answer within 24 hours, so somebody must read those reports.
- [ ] File storage for production (resumes and voice recordings). Today they are written to a folder on the server's disk.
- [ ] The background worker (`npm run worker`) must run beside the web app wherever it is hosted; without it resumes are never read.
- [ ] Roles: production must run the worker with `JOB_FEED_ADAPTER=live`, or no job board is ever read and Matches says "No roles have been read yet". Unset means off.
- [ ] Roles: review the curated company list (`app/src/modules/companies/seed-list.ts`, 39 companies). Industry, headquarters and stage were written from public knowledge and not re-checked; size is blank for all. Add sources or corrections, and add or remove companies.
- [ ] Roles: decide whether reading these public job-board feeds every 6 hours and showing the postings inside Rolish is acceptable under each provider's terms (lawyer, with the items below). The reader identifies itself as `RolishJobFeedSync/0.1` with no contact address; add a contact address once the domain exists.
- [ ] Matching: the AI note on top matches uses Claude when `LLM_ADAPTER=claude`. It sends the posting, the profile headline, skills and wanted roles (no name, no pay). Covered by the terms check above.

- [x] Pitches: Hunter is on for invited testers, 20 credits a month (decision 516). Legal advice is still wanted before public sign-up: `docs/plans/finding-people.md`.
- [ ] Pitches: switch on real company-website reading (`WEB_RESEARCH_ADAPTER=live`) after a look. It has only been run against test servers on this machine, never a real site. It reads at most 4 pages per company every 14 days and names itself `RolishCompanyResearch/0.1` with no contact address; add one once there is a company email.
- [ ] Pitches: the do-not-contact list has no screen. Entries are added with `addDoNotContact(...)` by a developer. Decide who may add entries and how someone asks to be on it (a public form or an address).
- [ ] Pitches use Claude when `LLM_ADAPTER=claude`: the profile without the name, the job post and the company's pages are sent. Same terms check as resumes, above. One draft is about 5 to 7 calls; the trial took 42 seconds.
- [ ] Pitches: the worker must also run for pitches (drafting and re-checks happen there).

- [ ] Outreach: Connect Gmail works for real: one pitch sent and received on 27 Dec 2026. Left: a reply, and Disconnect (`docs/GMAIL_TEST.md`).
- [ ] Before launch, Connect Gmail needs: a second Google project for production with an `https` redirect address; Google's review for reading mail (until then each connection ends after 7 days and only listed test users can connect); `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`), kept safe: if it is lost, every candidate has to connect again.
- [ ] Outreach: confirm decisions 183 (switching Gmail means disconnecting first) and 185 (what disconnecting deletes and keeps).
- [ ] Outreach: things in the Gmail adapter that only a real mailbox can settle (review 04 changed the code for the first four; none of it has been run against Google): whether Gmail keeps our Message-ID (it is now read back after a send, and a lost answer is never sent again, only looked for in Sent); how fast a just-sent message shows in a search of Sent (until it does, a send whose answer was lost stays "could not confirm"); whether the reason codes Rolish reads for "too many requests" are the ones Gmail sends; whether the email lands in spam; the ~5 MB limit; and how bounces and auto-replies are recognised.
- [ ] Outreach: production must set `MAIL_ADAPTER` (`gmail`, or leave unset for off). The development mailbox is refused in production.
- [ ] Outreach: confirm decision 63 (one line with the pitch-page link is added under the approved email) and decision 65 (20 messages per candidate per day).
- [ ] Outreach: attachments are plain text files, not PDF (decision 64). Say if a PDF is needed before launch.
- [ ] Outreach: a re-recorded voice intro replaces the old recording, so a pitch page that included the old one stops playing it (the page still works). Decide whether old recordings should be kept for pages already sent.
- [ ] Outreach: the worker must run for sending, follow-up drafts and reply checks. AI-drafted follow-ups and replies and reply sorting use Claude when `LLM_ADAPTER=claude` (the reply text is sent as untrusted data); same terms check as resumes.
- [x] Outreach: a send Rolish could not confirm shows "We could not confirm that this was sent. Rolish is checking and will not send it twice." and is looked at again every 10 minutes. After 10 minutes the candidate can settle it by hand (decisions 189 to 191).
- [ ] Outreach: Gmail Message-IDs are made with `AUTH_SECRET`. Changing that secret while a send is in doubt means that send can no longer be found in Sent and stays "could not confirm". Change it only when nothing is sending.
- [ ] Outreach, with the first real Gmail test: two review items were left for then (review 04, items 20 and 26): a bounce of the copy address blocks the To address instead, and a reply answers our own message rather than theirs, which threads badly in Outlook and Apple Mail.
- [ ] The worker now refuses to start without `NODE_ENV`. `npm run worker` supplies `development`; a hosted worker must set `NODE_ENV=production` itself.
- [ ] `npm run dev` now listens on this machine only, so the app cannot be opened from a phone on the same Wi-Fi. Say if that is needed; the development mailbox would then need a lock first.
- [ ] Matching: a recompute still scores every open role for each candidate (it no longer rewrites them). Fine at thousands of roles; to be revisited when a recompute takes more than a few seconds (review 04, item 17).
- [ ] Roles: a saved or dismissed role can come back as new when its posting closes and a duplicate posting takes its place (review 04, item 33). Rare; not fixed.

- [ ] **Run `extension/MANUAL_TEST.md` on real calls** (about 45 minutes, needs a second person): Google Meet, Zoom web client and Teams web, in Chrome and ideally Edge. The whole path now works in a test browser with computer voices and real Gemini, but no real call has been recorded yet, and the click on the toolbar button is replaced by a test switch there. It runs against the real app.
- [ ] **To try interview notes, turn the AI on**: `LLM_ADAPTER=claude` in `app/.env.local`, and keep `npm run worker` running. This sends the interview's audio to Google. Without it every piece becomes a gap.
- [ ] **Chrome Web Store listing** (nothing was published). Needed: a Chrome Web Store developer account (one-time US$5 fee, verified email, and for a company listing a verified publisher); the production Rolish address to build with (`ROLISH_ORIGIN`); a public privacy policy page; the store's privacy form (single purpose, a justification for each of `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting` and the host permission, and the data-use declarations for audio and account data); screenshots and a 128-pixel icon (a placeholder icon is in `extension/static/icons/`); then Google's review, which is slower for audio-capturing extensions. Edge Add-ons is a separate, similar listing.
- [ ] **Side panel for jobs**: try it by hand on real pages (ten steps in `docs/store/side-panel.md`), above all Naukri and LinkedIn, which were tested only on pages of our own. Then send it to the Chrome Web Store with `docs/store/side-panel.md`, after the new privacy text is live. For the founder: whether the risk with LinkedIn's rules is accepted (decision 810). If not, `ROLISH_PANEL_LINKEDIN=no` builds it without.
- [x] The final product name appears in the extension: Rolish.

## Company and legal
- [ ] No company is registered yet. Ask the lawyer and accountant: register before launch, or start in the founder's own name; and what changes later if the company takes over. The legal name must match across Google, the payment gateway and Meta, so changing it after those reviews can mean doing them again.
- [ ] Lawyer, for pitches in particular: is it acceptable to (1) store a hiring manager's name and work email that a candidate typed or a finder service returned, (2) keep a company-wide record that an address was written to this week, and (3) copy a few pages of a company's public website as evidence for claims? What must the do-not-contact and removal process look like?
- [ ] Lawyer: (a) whether Google's AI-tools rule covers Rolish's inbox reading and Connect-your-AI; (b) finding and using hiring managers' work emails under Indian data law; (c) recording interviewers' voices; (d) insider sessions sold as Rolish's own service and payment regulation.
- [ ] Chartered accountant: tax treatment of insider payouts.
- [ ] Chartered accountant, insider sessions as built (Rolish is the seller, the insider is paid by Rolish): is GST due on the full price, and is the price an insider picks (₹400 to ₹2,500) then shown with GST included; does section 194J (10% above ₹50,000 a year) or 194-O apply to payouts; what changes under the Income-tax Act 2025; is a PAN needed from each insider before the first payout. No PAN is collected today.
- [ ] Payments lawyer: does "Rolish sells the session, then pays the insider as a contractor" keep Rolish outside the RBI payment aggregator rules? The research note infers it and could not confirm it.
- [ ] Lawyer, insider terms: the four statements an insider ticks (outside work allowed, employer not excluded, nothing confidential, no sale of referrals), the candidate's statement, and what Rolish owes if an insider breaks an employment contract by doing this. The words are in `app/src/modules/insiders/constants.ts`.
- [ ] Privacy Policy must cover insiders: a keyed hash of the work address, the company and check date, session notes, private feedback and reports. The draft covers this. Deleting an account removes them; decide whether old ones need an end date before that.
- [ ] Privacy Policy must say that resumes are read by Anthropic's Claude and how long resume files and voice recordings are kept; the draft covers this, and deleting an account removes them. Decide whether old files need an end date before that.
- [ ] Privacy Policy, Terms, Refund and Cancellation, Grievance Officer name and contact.
- [ ] Quotes for the yearly Gmail security assessment.
- [ ] Hiring: read decision 88 and 89 with the lawyer's advice on pitches: a pitch sent by email is also shown, inside Rolish, to everyone at that company whose work email is checked. The candidate is told before Send. Decide whether that should instead be a choice the candidate makes per pitch.
- [x] Hiring: the hand-kept list of mail domains is replaced by published lists (decision 161). They are fixed at the installed versions: update the three packages every few months, then run `npm run review:companies -- domains`.
- [ ] Hiring: **someone must review new companies.** Until they do, a company added by its own hiring user receives no applications or pitches (decisions 162 and 163). The staff desk (`/staff/companies`) lists what waits, with buttons; `npm run review:companies` still does the same from a terminal. Decide who does this, how fast, and what review means.
- [ ] Hiring: confirm that a work email is checked again every 90 days (decision 165).
- [ ] Hiring: anyone with an address at a company's domain can post roles and read every application to that company. Decide whether the first verified person should approve later ones.
- [ ] Privacy Policy must say that an application (name, pitch email, case study, tailored resume, voice intro) is copied to the company's verified hiring users and how long it is kept; the draft covers this, and deleting an account removes the company's copy too. There is no way to withdraw one application.
- [ ] A lawyer's view on the notetaker before real users: the notice wording, the logged confirmation, all-party-consent places (California, Germany and others in the research note), and Rolish's position under the DPDP Act as holder of the interviewer's voice and words.
- [ ] The list of employers that forbid candidate notetakers: who maintains it and what counts as a source. The research note has one named employer with a written ban; built with that one entry, Thoughtworks (decision 253; `app/src/modules/notetaker/employer-policy-list.ts`). The note's other example was left out because its own page could not be read.
- [ ] Terms with the transcription provider that forbid training on the audio and allow deletion right after transcription. The extension no longer says "Never used to train AI" (review 09); it may again once this is settled.

- [ ] Groups: name the Grievance Officer and give a contact address (set `GRIEVANCE_OFFICER_NAME` and `GRIEVANCE_OFFICER_EMAIL`). Until then the Groups screens say "to be named".
- [ ] Groups: someone must work the reports queue. The clocks are built (acknowledge in 24 hours; act in 2 hours on nudity, impersonation and child-safety reports, 3 hours on a court or government order, 36 hours on other unlawful content, 7 days otherwise) and the staff desk (`/staff/groups`) shows them and emails staff, but **nobody is on call yet**: a 2-hour limit also runs at night. Priority-1 reports now stay in the queue until Rolish decides them (decision 169), so an unworked queue only grows.
- [ ] Groups: lawyer to confirm the intermediary duties as built (decisions 150 to 152): what is kept for 180 days and what is blanked at once when an author deletes, the report categories and their clocks, the reminder wording about offer letters, salary slips and relieving letters, and whether a monthly compliance report or other duties apply at Rolish's size.
- [ ] Groups: a person can hold a candidate account and a hiring account under two email addresses. Rolish treats them as two people and cannot tell (decision 144). Decide whether that is acceptable or needs a rule in the Terms.
- [ ] Network: Privacy Policy must say that a candidate's uploaded connections (names, profile addresses, company, job title, connected date of people who are not Rolish users) are stored until the candidate deletes them, that emails in the file are dropped, and that job titles alone may be sent to Google's Gemini when the candidate presses "Sort the rest with AI". Lawyer to confirm holding third parties' details on the candidate's behalf under Indian data law.
- [ ] Network: check a real export file made after 20 December 2026 (the parser was tested only on made-up files in both shapes). The on-screen steps were corrected from the founder's screenshot of LinkedIn's page and its help pages on 27 Dec 2026.
- [ ] Network: the list of company aliases (for example a trading name and a registered name) is empty. Decide who keeps it.

## Product decisions to confirm
From hiring: decision 83 (which addresses count as a work email), 88 and 89 (a sent pitch also appears for the company's hiring team on Rolish, and the candidate is told first), 90 (apply through Rolish needs a drafted pitch), 93 (what the candidate is told about stages), 95 (the hiring team writes first).
From outreach: decision 63 (a link line is added to the email), 65 (20 messages a day), 70 (what cancels follow-ups), 75 (what counts as a view).
From the pitch work, these three most need your eye: decision 50 (a pitch can be approved with your own unchecked sentences), decision 52 (a pitch may go to the careers inbox alone when nobody is named), decision 54 (one pitch per recipient per week).
See `docs/DECISIONS.md`, second table. Each was taken on your behalf so the build could continue.
From the review of phases 2 to 4 (`docs/reviews/04-outreach.md`): decision 105 (the claims check is stricter and removes more AI sentences; read a few real drafts to judge it), 108 (the AI can no longer file a reply as automatic or as a bounce), 109 (changes 54: the one-a-week rule counts sent mail, not approvals), 110 (automatic follow-up drafting stops after three tries), 111 (a company's earlier pages are kept when its site cannot be reached).
- [ ] Review 04, item 30, for you to decide: a match row stores "the posted pay range reaches your minimum" or "is below your minimum". No figure is stored, but two such rows on roles with public pay put the candidate's minimum between two numbers for anyone who could read the table. Only the candidate's own screens read these rows and the AI is never given these reasons. Decision 36 says the minimum is "never stored with a match". If that is to be read strictly, the pay reason must be worked out when the list is shown instead of stored.
- [ ] Keeping unsent audio on the computer for up to 24 hours (see the decision above), or delete at stop no matter what.
- [ ] Whether "My voice only" should also need the override tick when the employer forbids notetakers (built: yes).
- [ ] From the review of the notetaker (`docs/reviews/09-notetaker.md`): 331 ("My voice only" with a headphones tick instead of telling the others; the stricter choice is to require telling them always), 333 (words that may never have been said are shown, marked), 334 (a stricter check that leaves some good notes out and costs one more AI call), 338 (what stays after a delete).
- [ ] Interview notes: try recording from the page on one real call each on Meet, Zoom and Teams, on Windows and on a Mac, and once on an iPhone and an Android phone. Only a test browser has done it so far (`docs/plans/notetaker.md`).
- [ ] Interview notes: how many are free each month. Proposed: 2, then part of the paid plan. Nothing is limited until this is decided.
- [ ] Interview notes: ten short recordings made with everybody's agreement, half Indian English and half mixed with Hindi, to compare a cheaper model. It could bring one interview from about $0.47 to $0.19.
- [ ] Whether to restrict the notetaker to known call sites (built: any tab, with a note).
- [ ] From Network and Groups: decision 134 (connection emails are not stored at all), 136 (how a re-upload merges), 144 (groups need a candidate account; the dual-account case), 150 (what an author's delete erases at once and what is kept 180 days), 151 (report categories and clocks), 153 (a removed member cannot rejoin), 155 (a shared role is a link; other members can open it only if it is in their own matches), 156 (what blocking does).
- [ ] From the review of hiring, network and groups (`docs/reviews/06-hiring-network-groups.md`): 162 and 163 (new companies wait for review; a name already on Rolish is held), 164 (nothing is copied to a hiring team unless what was approved and shown is on record), 165 (90-day re-check), 167 (3 stage emails a day), 168 (no edits while reported), 169 and 170 (the reports queue and what is erased after 180 days).
- [ ] From insider sessions, please confirm: 200 (prices and the 70% payout), 201 (payment at booking, which differs from the demo), 202 (the refund policy), 203 (settling after 24 hours), 205 (who an insider is hidden from), 209 (which employers are refused; the list needs a check against an official register), 210 (no public ratings).
- [ ] Insider sessions: Razorpay is built, in test mode only (`docs/PAYMENTS.md`). Before real money: the founder's yes, live keys limited to the server's address, the webhook and its secret, and how insiders are paid. Until then booking is off in production and the screens say so.
- [ ] Insider payouts are built with a stand-in (`docs/PAYMENTS.md`, decisions 870 to 880), and stay off for real money. Needed first: a registered company, an account with a payout service, its adapter, and the accountant's and lawyer's answers above. Our choice for now, not legal advice: collect no PAN, hold no tax back, and therefore send nothing real. Real booking should not open before this, or balances grow that cannot be sent.
- [ ] Insider payouts, please confirm: 870 (Mondays, no smallest amount), 871 (a day's wait after a change), 876 (four prices for each length, 70% to the insider at each).
- [ ] Insider sessions: someone must read the reports. They are at `/staff/insiders`, and staff are emailed; `npm run review:insiders` still works. An open report holds the payout of its session.

- [ ] Insider sessions, please confirm: 284 and 285. When an insider asked to move and got no answer, or gave no meeting link, the money waits for the candidate's word or a decision of yours. They are listed at `/staff/insiders`, and staff are emailed.
- [ ] Insider sessions: the worker must run, or holds do not expire on time, reminders are not sent, sessions do not settle and refunds are not handed over.
- [ ] Connect-your-AI: try it once with your own Claude Code, following `docs/MCP_TEST.md`. No real assistant has been connected yet.
- [ ] Connect-your-AI: Claude on the web and ChatGPT need Rolish on a public https address. Check their steps on the screen again when it is there.
- [ ] Connect-your-AI: advice on whether replies read from Gmail may be passed to a person's own AI assistant under Google's Workspace API rules (Limited Use). Until then the text is held back (decision 230). Turning on `MCP_SHARE_GMAIL_TEXT` also belongs in the Gmail review application.
- [ ] Job emails: before `ALERT_MAIL_ENABLED=1`, (1) the website's privacy notice ("Your Gmail"), its trust page and home page, and the Connect Gmail screen must say that, for people who allow it, Rolish also opens emails from the job sites in its list, keeps the jobs and not the emails; (2) this use belongs in the production Google project's review for reading mail, with the yearly security check; (3) the reader must be tried on real emails from each site: it was written from general knowledge and tried on our own examples only.
- [ ] Applying for a person: try each site once with a person's own real application, with them watching. Read Naukri's terms in full: we could not open the whole text.
- [ ] Connect-your-AI: the Privacy Policy must say that a person can connect an assistant, what it reads, that this goes to the company that runs it, and how long the call log is kept. The draft covers this. The log goes with the account; before that it has no end date.
- [ ] From Connect-your-AI, please confirm: 224 (assistants can never send), 227 (the limits), 229 (what is said about pay), 230 (Gmail replies held back), 234 and 235 (approving covers only what was seen; Send waits a moment).


## Staff desk and website waitlist (phase 9)
- [x] **Say who is staff.** The founder is, on the live server. For each further person run `npm run staff -- add <email> <name>` in `app/` (against the production database once there is one). The address must not already have a candidate or hiring account: use a work address. Also decide who is on call for the 2-hour and 3-hour group reports.
- [ ] Email undo: the account set aside by "This was not me" stays active. Turn off being found, and pause its approved follow-ups and queued sends; pause queued sends on the account put back too, until its owner signs in (`lib/auth/way-back.ts`).
- [ ] Email undo: the notice to the old address is sent once. Send it from the job queue with retries, with a new token at each try so that none is kept in plain text, and alert staff if every try fails (`lib/auth/change-email.ts`).
- [ ] An ordinary change of email does not end AI-app and extension connections. End them, and say so on the screen in one line.
- [ ] Clear drafts kept in the browser when somebody was signed out elsewhere (`ForgetUnsaved` on the sign-in page).
- [ ] Alerts and waitlist emails go out the same way as sign-in codes, so they need the email-sending service listed under "Accounts and keys".
- [ ] **The website has no form.** It leads to sign-in, which is open to everybody. To open the early-access list, set `COMPANY_LEGAL_NAME` (the registered name), `PRIVACY_CONTACT_EMAIL` (a mailbox somebody reads) and `SITE_URL` for the app and for the website build, get the notice approved, and build the website with `ROLISH_SIGNUPS=open`. The build stops if any of these is missing. The top of `site/build.py` says how.
- [ ] **A public contact address at rolish.in.** The founder has a mailbox there. Decide whether the public one is that or a shared name such as `privacy@` or `hello@`. Nothing is shown on the website until then. It comes back in the footer when `PRIVACY_CONTACT_EMAIL` is set.
- [ ] **Lawyer: review the DRAFT notice beside the form** (`app/src/modules/waitlist/notice.json`). While it is a draft, a public website with the form cannot be built. Questions: is this wording and one tick for "18 or older" and "I agree" enough; must it also be offered in Hindi or other languages; is one year a fair time to keep an entry. When it is approved, change `version` so that it no longer starts with `draft`, and rebuild the website.
- [ ] Lawyer: leaving the list deletes the whole entry, and with it the proof that the person agreed. Only "an entry was left", with its number, stays. Say if the rules on keeping logs or proof of consent require more than that.
- [ ] Lawyer: the staff desk keeps a log of who did what (staff name, action, record number, time) with no end date. Decide how long.
- [ ] Waitlist: when Rolish is public, invite people from Staff, Waitlist, "Let people in". Until an email service is chosen, those emails go only to the pretend mailbox.

- [ ] From interview notes, please confirm: 242 (audio gone after 24 hours at most, 72 as a hard stop), 250 (when the thank-you note can become a reply draft), 251 (the limits, 40 hours of audio in 30 days above all, because they set the AI cost), 253 (one employer on the list).
- [ ] Deleting an account (decisions 390 to 399). A lawyer to confirm: the email address and name are kept 180 days after it, and longer while Rolish owes an insider money; the company's copy of an application is erased as well; words in an open report stay until it is decided; a suspended insider's scrambled work address stays.
- [ ] Policy pages: `site/policies/*.md` are not in force, and the live website neither has nor links to them. `docs/LEGAL_NOTES.md` lists what a lawyer, an accountant and the founder must still give: registered name and address, company number, contact mailbox, a named grievance officer, and answer times. When the words are approved, build with `ROLISH_POLICIES=final`: it stops if a needed setting is missing.
- [ ] From pay, interviews and offers, please confirm: 300 (how many postings make a range), 303 (when a candidate may write first), 307 and 308 (what accepting an offer means), 316 (how contract work is recognised).
- [ ] Pay research: decide whether to pay for a licensed salary source. Without one, many roles will say there is not enough posted pay, because few Indian postings state it. A source plugs in behind `src/ports/pay-data.ts`.
- [ ] Offers: ask a lawyer to read the line that says an offer on Rolish is not a signed contract, and the accept step.
- [ ] From the fixes to pay, interviews and offers, please confirm: 341 (Hired also cancels interviews that are still planned), 343 (postings up to 365 days old count), 344 (the AI picks sentences and no longer writes them).
- [ ] Companies on hold: decide whether to email a candidate whose booked interview or open offer goes on hold. Today they see it on Rolish only, and a calendar entry they downloaded earlier still has the link. Messages between the two now stop during a hold (decision 363).
- [ ] Companies on hold, from review 11. Please confirm 363 (the candidate cannot write either), 367 (cancelled follow-ups do not come back) and 370 (booked insider sessions are cancelled with a full refund, and an honest insider earns nothing).
- [ ] Companies on hold: their open roles stay in candidates' matches, marked "Company not reviewed", and cannot be pitched. Decide whether to hide them instead.
- [ ] Companies on hold: decide who may set and lift a hold, how fast an honest company gets an answer, and whether to email its team. Today they only see the screen.
- [ ] A company Rolish listed counts as reviewed the moment the first person with an address there joins, until someone at Rolish puts it on hold. Decide whether that first person should be checked by hand.
- [ ] A person removed from a company can still try another mailbox there, or become an insider there. Staff can remove the second account, suspend the insider, or hold the company. Decide whether removal should cover both.
- [ ] From the fixes for review 08, please confirm: 229 (roles below the minimum pay are now listed to assistants, unmarked), 326 (a receipt that may not have arrived is not sent again) and 328 (staff see only the number of unconfirmed waitlist entries).
- [ ] From the fixes for review 11 (findings 5, 6, 8, 9 and 10), please confirm two numbers: 380 (30 AI notes on matches a day for one person; more costs more, fewer leaves some matches without a note on a day with many edits) and 384 (5 emails a day about the interviews and offers of one application, not counting a booked interview that is called off).
- [ ] Company review: agree how fast you look at a new company. The waiting screen and the emails name no time today, because none is agreed.
- [ ] Company review: please confirm 473. A new company put on hold gets an email that says it is on hold, without the reason. An approved company put on hold later gets none.
- [ ] A person taken off a hiring team can still come back with a true alias of their mailbox (b.singh@ for bob@); a plus tag no longer helps. Proposed: for 30 days after a removal, a new person of that domain waits until the team, or staff if staff removed them, lets them in.
