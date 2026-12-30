# Applying on job portals from Rolish: the apply agent

30 December 2026. Asked by the founder: candidates get their jobs in Rolish and apply from Rolish
on their own portals. This replaces "the person presses submit on every portal" in
`docs/research/18-applying-on-job-portals.md`. The facts in that note still stand.

## What the person sees

1. "Your job sites": pick the portals they use. They sign in there themselves, in their own browser.
2. Rolish shows jobs. "Apply" prepares the resume and the answers for that job.
3. They read it once and press **Apply for me**, for one job or for a list they have looked through.
4. Rolish applies. Each job ends as Applied, or Needs you with the one thing that is missing.

## One queue, two runners

| | In their own Chrome | On our side |
|---|---|---|
| Used for | Portals with a sign-in: Naukri first | Company pages with no sign-in: Greenhouse, Lever, Ashby |
| Signed in as | The person, in the browser they already use | Nobody |
| Works from the phone | It is queued, and runs when their Chrome is next open | Yes, at once |
| What we hold | No password, no cookie | Nothing of a portal |

Later, for people with only a phone: a cloud browser in which they sign in themselves. It means
keeping a live session of theirs, and an account with a supplier, so it is decided on its own.

## The runner

- A **recipe** for each site: how to find the form, its fields and the sign that it went through.
  Plain code, no AI, so a run costs nothing.
- Questions the recipe does not know go to the person's **saved answers** first. A question with no
  saved answer goes to them, once, and is remembered. AI may match a question to a saved answer.
  It never makes up an answer, and never answers pay, notice period, right to work, disability,
  gender or caste by itself.
- **Applied** is written only when the site itself says so. Anything else is "Could not confirm",
  and is never sent again without the person looking.
- One application at a time, in a window they can see, with Stop always there.

## Limits that stay

- Nothing goes out that the person has not approved for that job.
- No getting round a CAPTCHA, a one-time code or a block, and nothing that hides that a tool is at
  work. The run stops and the person takes over.
- A site that says stop, or limits the account, switches that site off for that person.
- A daily number for each site, below the site's own where it is known. To start: Naukri 25, LinkedIn 10, Indeed 10, the
  others 15.
- Never a portal password or cookie on our servers.

## Which site when

| Step | Sites | Why |
|---|---|---|
| 1 | Greenhouse, Lever, Ashby | Every live job we have today is on these. No portal account is at risk |
| 2 | Naukri | The one that matters most in India. We found no rule about filling in forms, and could not open the full terms |
| 3 | LinkedIn (Easy Apply), Indeed (its own apply form) | The founder's decision of 31 December 2026: every major portal has to work |
| 4 | Foundit, Shine, TimesJobs, Instahyre, Hirist, IIMJobs, Cutshort, Apna, Internshala, Wellfound, WorkIndia, Glassdoor | One recipe each, in this order |

LinkedIn, Indeed, Cutshort and Apna forbid tools in plain words, and LinkedIn and Indeed say they can
restrict or close the account. They are off until the person has read that and chosen the site.

**The first application on every portal is filled in and left open: the person presses send.** After
one has gone through, Rolish may send the next ones they approve. It proves the recipe on the real
page, and the person sees what is sent in their name.

A job that sends people to the company's own site is opened there, and applied for there when the
company page is one we know.

Before a site is switched on, the person is told what that site's rules say and what could happen to
their account, and chooses. That choice is recorded with its date.

## Contract between the server and the extension

All under the panel's pairing token, JSON, validated on both sides.

- `POST /api/panel/apply/next` `{ sites: string[] }` gives `{ task: null }` or
  `{ task: { id, site, url, title, company, resume: { name, url }, fields: Record<string,string>, answers: { question, answer }[], leaseUntil } }`.
  It leases one approved application for ten minutes.
- `POST /api/panel/apply/:id/report` takes one of
  `{ state: 'needs_you', reason: 'sign_in'|'captcha'|'question'|'changed_page'|'blocked', questions?: { question, options? }[] }`,
  `{ state: 'submitting' }`, `{ state: 'applied', proof }`, `{ state: 'unconfirmed' }`, `{ state: 'stopped' }`.
  `submitting` is sent before the last press: after it, a lost lease becomes `unconfirmed`, never a second try.
- `GET /api/panel/apply/:id/resume` gives the PDF.

## How it is proved

Against copies of the forms served on this computer, with the confirmation pages, a CAPTCHA, a
sign-in wall, an unknown question and a changed page. **No test sends an application to a real
company.** The first real Naukri run is by a person, for a job they want.
