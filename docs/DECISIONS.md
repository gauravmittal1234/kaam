# Decisions

## Decided by the founder

| Date | Decision |
|---|---|
| 25 Dec 2026 | Read the candidate's inbox from day one (restricted Gmail permission, yearly assessment). |
| 25 Dec 2026 | Email recipients are staged: one main recipient and one copy first; others only as candidate-approved follow-ups. Size table in `feature-email-recipient-matrix`. |
| 25 Dec 2026 | Interview notetaker records on the candidate's own computer by default. |
| 25 Dec 2026 | Build overnight without asking; correct over complete. |

## Decided on the founder's behalf during the build (review these)

| # | Decision | Why | Easy to change? |
|---|---|---|---|
| 1 | LinkedIn: copy-and-open for messages; connections come from the candidate's export file, sorted by candidate-entered or Kaam-member company data. No sign-in to LinkedIn, no paid lookup. | The only route with no risk to candidates' accounts; the founder had not chosen. | Yes: a lookup adapter can be added behind the existing port. |
| 2 | Open tracking: none. Only views of the hosted pitch page are counted, labelled "link opened". | Pixel tracking is unreliable and misleading. | Yes |
| 3 | Voice intro: the candidate's own recording. No AI voice. | Free, real, no accent risk. | Yes |
| 4 | Referral reward held until hire: not built. | No workable way to hold money that long; most codes of conduct forbid it. | Needs legal route first |
| 5 | Groups: text and links only, no file or image uploads. | Avoids scanning duties and the riskiest content (offer letters, payslips). | Yes |
| 6 | AI provider: Google Gemini behind a port. | It is the only provider with a key available tonight. | Yes: one adapter |
| 7 | Roles come from public career-page feeds only (Greenhouse, Lever, Ashby). No licensed feed. | Free and verifiable tonight. | Yes |
| 8 | When the hiring manager cannot be named with confidence, the candidate is asked to name them; otherwise the recipient matrix falls back to recruiter or founder by company size. | Avoids sending to a guessed person. | Yes |
| 9 | Insider sessions: Kaam is the seller; payment runs on a fake ledger; government and public-sector employers are excluded. | Real payments wait on company registration and a payments lawyer. | Yes |
| 11 | Interview notetaker is built first as a Chrome/Edge extension (tab audio plus microphone). Desktop apps for Windows, then macOS, come later. | No installer or code-signing needed; one build covers every desktop system. It cannot hear the Zoom or Teams desktop apps. | Yes |
| 12 | Notetaker safeguards: the notice to the interviewer is on by default and the candidate's confirmation is logged; audio is deleted after transcription; recordings are never used for training; a microphone-only mode exists. | A lawsuit filed in July 2026 against Granola attacks exactly the opposite defaults. | Should stay |
| 10 | Sign-in is by emailed one-time code. | Needs no outside account. Google sign-in can be added once a Google Cloud project exists. | Yes |
| 13 | The first sign-in creates the account. The sign-in form asks "Looking for work" or "Hiring"; the answer is used only when the email is new and is ignored for an existing account. A new hiring member has no company and is not verified until the work-email check exists (Phase 5). | One short form instead of separate sign-up and sign-in; nothing reveals whether an email is registered. | Yes |
| 14 | Sign-in limits: a code lasts 10 minutes and allows 5 tries; at most 5 codes per email and 20 per network address in 15 minutes; a session lasts 30 days. | Sensible defaults against guessing and spam. They are constants in `app/src/lib/auth/`. | Yes |
| 15 | Addresses: `/home` for candidates, `/hiring` for hiring members, `/sign-in` for both. | Short and free of personal data. | Yes, before launch |
| 16 | Gemini is called through Google's current Interactions API. Default models: `gemini-helium` for routine calls and `gemini-4-carbon` for "quality" calls; both set by `GEMINI_MODEL_FAST` and `GEMINI_MODEL_QUALITY`. Resume reading uses the fast model. | Checked against Google's documentation and live calls on 25 Dec 2026; the older endpoint and model names are being retired. | Yes: two settings |
| 17 | What the AI reads from a resume is kept as a draft and is used nowhere until the candidate confirms it. Each item keeps the resume line it came from; a line the AI quotes that is not actually in the resume is dropped and the item is flagged for the candidate to check. Anything the candidate types or changes is marked "added by you". | Stops invented facts reaching a pitch. | Core rule; not meant to change |
| 18 | Current pay is treated as private in the same way as minimum pay: both live in a separate table that only the candidate's own screens read. | Current pay is as sensitive as the minimum. | Yes |
| 19 | Preferences need at least one role title, a location or "open to remote", and a minimum pay. Everything else is optional. Pay is entered in lakh rupees a year (fixed pay) and stored in whole rupees. | Matching cannot work without these three. | Yes |
| 20 | Fixed option lists for industry (12), company stage (7), company size (6 bands) and notice period (0, 15, 30, 45, 60, 90 days). Role titles and locations are free text. | Fixed lists can be matched against roles; they are constants in `app/src/modules/profile/types.ts`. | Yes |
| 21 | Resume limits: PDF only, up to 5 MB; pasted text 200 to 50,000 characters; 10 resumes a day per candidate. A new upload replaces one that was not yet confirmed. Word files are not accepted. | Keeps AI cost and abuse bounded. | Yes |
| 22 | Voice intro: 20 to 60 seconds, up to 5 MB, in whatever format the browser records (WebM, MP4 or Ogg). One per candidate; saving a new one replaces the old. Only its owner can play it for now. The length is measured in the browser and only bounds-checked on the server. | Sharing it with hiring teams belongs to the pitch phase. | Yes |
| 23 | Confirming a profile sets the name shown in the top bar to the profile's name. | New accounts start with no name. | Yes |
| 24 | Sending a resume to Google for reading happens only when `LLM_ADAPTER=gemini` is set. The default everywhere, including local development, is the fake adapter, with which reading a resume ends in "did not work" and the candidate types the profile in. | No candidate data leaves the machine unless switched on deliberately. | Yes: one setting |
