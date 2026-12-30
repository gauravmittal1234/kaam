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

**One switch, and it is in Rolish.** It shows the rules, keeps the day and the wording, works from a
phone, and holds for every browser. The panel has no switch and no rules of its own: it asks Chrome
once for permission to open the site, which only Chrome can give, and then names the site in `next`.

## Contract between the server and the extension

All under the panel's pairing token, JSON, validated on both sides. The server's copy is
`app/src/modules/apply/runner-contract.ts`. Somebody else's application is 404 everywhere.

**Sites:** `greenhouse`, `lever`, `ashby`, `naukri`, `linkedin`, `indeed`, `foundit`, `shine`,
`timesjobs`, `instahyre`, `hirist`, `iimjobs`, `cutshort`, `apna`, `internshala`, `wellfound`,
`workindia`, `glassdoor`.

### `POST /api/panel/apply/next` `{ sites: string[] }`

`sites` are the ones that Chrome lets this browser open. Those switched off in Rolish are left out by
the server. It leases one approved application for ten minutes and gives `{ task: null }` or `{ task }`:

| Field | What it is |
|---|---|
| `id`, `site`, `url`, `title`, `company` | The job, and the address of its form |
| `resume: { name, url }` | The PDF. The address answers only the browser that has the lease |
| `fields: Record<string, string>` | `fullName`, `firstName`, `lastName`, `email`, `phone`, `city`, `currentCompany`, `currentTitle`, `totalExperience`, `linkedin`, `github`, `website`, `noticePeriodDays`, `currentPayInr`, `expectedPayInr`, `workPermission`, `relocation`, `why`, `coverNote`. Only those that are known |
| `answers: { question, answer }[]` | What the person answered to forms before |
| `leaseUntil` | When the lease ends |
| `mayPress: boolean` | False until one application of this person has gone through on this portal. The runner then fills in the form, leaves it open, and reports `needs_you` with `send`. Always true on Greenhouse, Lever and Ashby |
| `resumed: boolean` | True: `submitting` was reported for this one before, and the site then asked for something. Carry on with that. **Never press Apply again.** |

One application at a time for a person. Others of a site wait while one there needs a sign-in, or
waits for the person to press send.

### `POST /api/panel/apply/list` `{}`

Gives `{ waiting: [{ id, site, title, company }], needsYou: [{ id, site, title, company, reason, questions }], sites: string[] }`,
50 of each at most. `sites` are the ones switched on in Rolish.

### `POST /api/panel/apply/:id/report`

- `{ state: 'needs_you', reason, questions?: { question, options? }[] }`
- `{ state: 'submitting' }`, before the last press. **Press only after a 200.** A 409 means do not press:
  the lease is gone, or `mayPress` is false.
- `{ state: 'applied', proof }`, with the site's own words
- `{ state: 'unconfirmed' }`
- `{ state: 'stopped' }`

| `reason` | When |
|---|---|
| `sign_in` | The site asks them to sign in |
| `captcha` | A check that they are a person |
| `code` | A one-time code |
| `question` | The form asks something with no saved answer. `questions` go with it |
| `send` | Filled in and left open, because `mayPress` is false |
| `other_site` | The job is applied for on the company's own site |
| `changed_page` | The runner did not find its way |
| `blocked` | The site says stop, warns, or says that a limit is reached. It is off for this person until they switch it on again in Rolish |

After `submitting`:

- `needs_you` with `question`, `sign_in`, `captcha`, `code`, `other_site` or `blocked` is kept as it is,
  with its questions. When the person has answered, the task comes again with `resumed: true`.
- `needs_you` with `changed_page` or `send` becomes `unconfirmed`: nobody can say if it went.
- `stopped` is `stopped`. It is sent only when nothing was pressed. For a `resumed` task it becomes
  `unconfirmed`, because the first press was taken.
- A lost lease becomes `unconfirmed`, never a second try. The same goes for a `resumed` task.

`applied` is taken without a lease for a task in `needs_you` or `unconfirmed`: the person finished the
form by hand, and the page said so.

### `GET /api/panel/apply/:id/resume`

The PDF. On Naukri it is not used: Naukri sends the resume saved in the person's profile there, and
Rolish says so before they approve.

## How it is proved

Against copies of the forms served on this computer, with the confirmation pages, a CAPTCHA, a
sign-in wall, an unknown question and a changed page. **No test sends an application to a real
company.** The first real Naukri run is by a person, for a job they want.
