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

## Company and legal
- [ ] Registered company; the legal name must match across Google, the payment gateway and Meta.
- [ ] Lawyer: (a) whether Google's AI-tools rule covers Kaam's inbox reading and Connect-your-AI; (b) finding and using hiring managers' work emails under Indian data law; (c) recording interviewers' voices; (d) insider sessions sold as Kaam's own service and payment regulation.
- [ ] Chartered accountant: tax treatment of insider payouts.
- [ ] Privacy Policy must say that resumes are read by Google's Gemini and how long resume files and voice recordings are kept; there is no deletion schedule yet.
- [ ] Privacy Policy, Terms, Refund and Cancellation, Grievance Officer name and contact.
- [ ] Quotes for the yearly Gmail security assessment.

## Product decisions to confirm
See `docs/DECISIONS.md`, second table. Each was taken on your behalf so the build could continue.
