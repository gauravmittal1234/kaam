# Pending on the founder

Things the build cannot do without you. Add to this list during the build; do not block on it.

## Accounts and keys
- [ ] Google Cloud project (two: test and production) with the Gmail API enabled and an OAuth client. Needed to verify sending and reply reading for real.
- [ ] Trial keys for two email finders (Anymail Finder first) to test accuracy on about 50 live Indian roles.
- [ ] Final product name and domain.
- [ ] A hosting choice and a hosted database (Supabase Mumbai was the researched option).

- [ ] An email-sending service and a verified sending domain for sign-in codes. Until then codes go only to the development mailbox (`/dev/mailbox`), so nobody outside a developer's machine can sign in.
- [ ] `AUTH_SECRET` for production: a random value of 32 or more characters, kept in the host's secret store. The app refuses to start in production without it.
- [ ] A GitHub (or other) remote. `.github/workflows/ci.yml` is written but has never run.
- [ ] Hosting must put the visitor's address in `X-Forwarded-For` itself (most hosts do); the sign-in rate limit per address depends on it.
- [ ] Gemini for real resumes: confirm the Google account behind `GEMINI_API_KEY` is on a paid plan whose terms say prompts are not used to train models, and that it may process personal data of people in India. Until you say so, real candidates' resumes should not be sent (the default adapter is the fake; set `LLM_ADAPTER=gemini` to turn reading on).
- [ ] File storage for production (resumes and voice recordings). Today they are written to a folder on the server's disk.
- [ ] The background worker (`npm run worker`) must run beside the web app wherever it is hosted; without it resumes are never read.

## Company and legal
- [ ] Registered company; the legal name must match across Google, the payment gateway and Meta.
- [ ] Lawyer: (a) whether Google's AI-tools rule covers Kaam's inbox reading and Connect-your-AI; (b) finding and using hiring managers' work emails under Indian data law; (c) recording interviewers' voices; (d) insider sessions sold as Kaam's own service and payment regulation.
- [ ] Chartered accountant: tax treatment of insider payouts.
- [ ] Privacy Policy must say that resumes are read by Google's Gemini and how long resume files and voice recordings are kept; there is no deletion schedule yet.
- [ ] Privacy Policy, Terms, Refund and Cancellation, Grievance Officer name and contact.
- [ ] Quotes for the yearly Gmail security assessment.

## Product decisions to confirm
See `docs/DECISIONS.md`, second table. Each was taken on your behalf so the build could continue.
