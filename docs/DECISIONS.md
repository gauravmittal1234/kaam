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
| 10 | Sign-in is by emailed one-time code. | Needs no outside account. Google sign-in can be added once a Google Cloud project exists. | Yes |
