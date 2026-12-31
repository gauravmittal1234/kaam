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

|                      | In their own Chrome                                   | On our side                                             |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Used for             | Portals with a sign-in: Naukri first                  | Company pages with no sign-in: Greenhouse, Lever, Ashby |
| Signed in as         | The person, in the browser they already use           | Nobody                                                  |
| Works from the phone | It is queued, and runs when their Chrome is next open | Yes, at once                                            |
| What we hold         | No password, no cookie                                | Nothing of a portal                                     |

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

| Step | Sites                                                                                                               | Why                                                                                                            |
| ---- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1    | Greenhouse, Lever, Ashby                                                                                            | Every live job we have today is on these. No portal account is at risk                                         |
| 2    | Naukri                                                                                                              | The one that matters most in India. We found no rule about filling in forms, and could not open the full terms |
| 3    | LinkedIn (Easy Apply), Indeed (its own apply form)                                                                  | The founder's decision of 31 December 2026: every major portal has to work                                     |
| 4    | Foundit, Shine, TimesJobs, Instahyre, Hirist, IIMJobs, Cutshort, Apna, Internshala, Wellfound, WorkIndia, Glassdoor | One recipe each, in this order                                                                                 |

LinkedIn, Indeed, Cutshort and Apna forbid tools in plain words, and LinkedIn and Indeed say they can
restrict or close the account. They are off until the person has read that and chosen the site.

**The first application on Naukri and LinkedIn is filled in and left open: the person presses send.** After
the site has confirmed one, Rolish may send the next ones they approve. On Indeed the last press is always the
person's. The first one proves the recipe on the real page, and the person sees what is sent in their name.
On the 12 portals without a recipe Rolish opens the job, and the person fills in the form and sends it.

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
the server. It leases one approved application for ten minutes and gives `{ task, restore }`. Either can be null, and
they never come together. `restore` is under "The resume on Naukri". `task`:

| Field                                           | What it is                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `site`, `url`, `title`, `company`         | The job, and the address of its form                                                                                                                                                                                                                                                      |
| `resume: { name, url }`                         | The PDF. The address answers only the browser that has the lease                                                                                                                                                                                                                          |
| `fields: Record<string, string>`                | `fullName`, `firstName`, `lastName`, `email`, `phone`, `city`, `currentCompany`, `currentTitle`, `totalExperience`, `linkedin`, `github`, `website`, `noticePeriodDays`, `currentPayInr`, `expectedPayInr`, `workPermission`, `relocation`, `why`, `coverNote`. Only those that are known |
| `answers: { question, answer }[]`               | What the person answered to forms before                                                                                                                                                                                                                                                  |
| `leaseUntil`                                    | When the lease ends                                                                                                                                                                                                                                                                       |
| `mayPress: boolean`                             | Whether the runner may do the last press on `site`. When false it fills in the form, leaves it open, and reports `needs_you` with `send`. See the table below                                                                                                                             |
| `profileResume: { name, url, version } \| null` | Naukri only. Not null: put this PDF on the person's profile before Apply, as below. Null: **do not touch the profile**                                                                                                                                                                    |
| `resumed: boolean`                              | True: `submitting` was reported for this one before, and the site then asked for something. Carry on with that. **Never press Apply again.**                                                                                                                                              |

| Last press                                                                                                           | Sites                          |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Always Rolish                                                                                                        | `greenhouse`, `lever`, `ashby` |
| The person until the site has confirmed one, then Rolish                                                             | `naukri`, `linkedin`           |
| Always the person                                                                                                    | `indeed`                       |
| The person, who fills it in too: there is no recipe. The runner opens the job and reports `needs_you` with `by_hand` | the other 12                   |

"The site has confirmed" means its own page (`applied`) or its own email, for a form that Rolish
filled in. A person's word is never enough.

One application at a time for a person. Others of a site wait while one there needs a sign-in, or
waits for the person to press send.

### `POST /api/panel/apply/list` `{}`

Gives `{ waiting: [{ id, site, title, company }], needsYou: [{ id, site, title, company, reason, questions }], sites: [{ site, isOn, perDay, usedToday, mayPress, stopped, updatesResume }], restore }`,
50 of the first two at most, and every site. `isOn` is the switch in Rolish. `stopped` is null when nothing
stands in the way, or `off` (not chosen, or switched off by the person), `blocked` (the site said stop),
`limit` (all for today), `sign_in` or `send` (one there waits for the person).

### `POST /api/panel/apply/:id/report`

- `{ state: 'needs_you', reason, questions?: { question, options? }[] }`
- `{ state: 'updating_resume' }` and `{ state: 'resume_ready', fileName, shownDate, version }`: Naukri only, below
- `{ state: 'submitting' }`, before the last press. **Press only after a 200.** A 409 means do not press:
  the lease is gone, the person does the last press there, or the site of the form is off or full for today.
- `{ state: 'applied', proof }`, with the site's own words
- `{ state: 'sent_by_person' }`: the person says that they sent it. Taken for a task in `running`, `needs_you`
  or `unconfirmed`. Rolish shows it as told by the person, and it never proves anything about the site.
  "Not yet" needs no report: the task stays in `needs_you`.
- `{ state: 'unconfirmed' }`
- `{ state: 'stopped' }`

| `reason`             | When                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `sign_in`            | The site asks them to sign in                                                                                                 |
| `captcha`            | A check that they are a person                                                                                                |
| `code`               | A one-time code                                                                                                               |
| `question`           | The form asks something with no saved answer. `questions` go with it                                                          |
| `send`               | Filled in and left open, because `mayPress` is false                                                                          |
| `by_hand`            | No recipe for this site: the person fills it in and sends it                                                                  |
| `other_site`         | The job is applied for on the company's own site                                                                              |
| `changed_page`       | The runner did not find its way                                                                                               |
| `resume_not_updated` | Naukri: the new resume is not on the profile, or the page does not say so. Nothing was pressed                                |
| `blocked`            | The site says stop, warns, or says that a limit is reached. It is off for this person until they switch it on again in Rolish |

`appliedOn?: site` goes with `needs_you`, `submitting`, `applied` and `sent_by_person` when the portal led
on to a form of another system we know, such as Greenhouse. From then on the application is counted,
limited, switched off by `blocked`, and confirmed for that system, **never for the portal**. The runner looks
in `list.sites` whether that system is on and may be pressed. The server checks it again at
`submitting`, and answers 409 when the person has not switched that system on or its day is full.
The runner then reports `needs_you` with `other_site`.

After `submitting`:

- `needs_you` with `question`, `sign_in`, `captcha`, `code`, `other_site` or `blocked` is kept as it is,
  with its questions. When the person has answered, the task comes again with `resumed: true`.
- `needs_you` with `changed_page`, `send` or `by_hand` becomes `unconfirmed`: nobody can say if it went.
- `stopped` is `stopped`. It is sent only when nothing was pressed. For a `resumed` task it becomes
  `unconfirmed`, because the first press was taken.
- A lost lease becomes `unconfirmed`, never a second try. The same goes for a `resumed` task.

`applied` is taken without a lease for a task in `needs_you` or `unconfirmed`: the person finished the
form by hand, and the page said so.

### `GET /api/panel/apply/:id/resume`

The PDF for a form that takes a file. Naukri's does not: it sends the resume of the person's profile.

### The resume on Naukri

Naukri sends the resume that is on the person's profile. So they choose, once, when they switch
Naukri on: **"Update my Naukri resume before each application"** or **"Always send the one that is
there"**. Until somebody has chosen, nothing is replaced. The task says it: `profileResume` is there or null.

With `profileResume`, before the Apply press, in this order:

1. If the job is applied for on another site, leave the profile alone, and go on there.
2. Report `{ state: 'updating_resume' }`. **Upload only after a 200.** 409: do not touch the profile.
   Another application may still need the resume that is there.
3. Get the PDF from `profileResume.url`, with the token. It is under 2 MB. Give it to the page under
   `profileResume.name`, such as `Asha-Sample-Resume-31Dec-154612.pdf`. The end is the clock in India when
   this lease began. No two uploads have the same name, also not for `restore`.
4. Wait until the page itself shows the new file. Proof is this very name, whole, with a date
   that fits. A name that the page cuts off proves nothing alone: then the page must also say that it took the file.
5. Report `{ state: 'resume_ready', fileName, shownDate, version }`: the name and the date as the page shows
   them, word for word, and `profileResume.version`. 409: do not press Apply.
6. Go to the job, and go on as always. `submitting`, and `needs_you` with `send`, answer 409 without
   a `resume_ready` in this lease for this application and this file.

If step 3 or 4 does not work, report `needs_you` with `resume_not_updated`. Do not press Apply.

A new lease starts again at step 1, also when the file is there already. A `resumed` task never
comes with a `profileResume`: its application is half way, and the profile stays as it is.

One Naukri application holds the profile from `updating_resume` until it is over: applied or stopped. While it
waits for the person, or ended as `unconfirmed` and they have not said how, no other one on Naukri starts.

**`restore`** `{ site: 'naukri', purpose, resume: { name, url, version }, leaseUntil }`: put this one resume on the profile, with no
application. `purpose: 'usual'` puts the person's usual one back. `purpose: 'try'` is the update they asked for to see that
it works. The steps and the report are the same for both; only the words in the panel differ. A tried one stays until the
person says "Put my usual one back", or for a day.
`next` gives it when a job's resume is, or may be, on the profile and no Naukri application waits, runs or is half
way. It also comes after a stop, and after they switched Naukri off, so keep asking `next` with `naukri` in `sites`. It is
leased like a task, and nothing else is given meanwhile. Doing it twice does no harm. Upload it as in steps 3 and 4,
press nothing else, and report to:

### `POST /api/panel/apply/restore/report`

- `{ state: 'restored', fileName, shownDate, version }`
- `{ state: 'not_restored', reason }`, with `sign_in`, `captcha`, `code`, `changed_page` or `blocked`. The person then
  finds it under "Needs you", with the file to download.

409: this browser does not have it any more. Do not upload.

`GET /api/panel/apply/restore/resume` and `GET /api/panel/apply/:id/profile-resume` are the addresses in `url`. They answer
only the browser that has the lease.

In the list, `restore` is null or `{ site, purpose, state }`: `held` (an application is not over), `due`, `running`, or
`failed` (it waits for the person).

**To check in the first real run:** whether employers applied to earlier see the new resume after it is replaced.
We found no word of Naukri on it, only one other guide that says they do not. No screen says anything about it.

## How it is proved

Against copies of the forms served on this computer, with the confirmation pages, a CAPTCHA, a
sign-in wall, an unknown question and a changed page. **No test sends an application to a real
company.** The first real Naukri run is by a person, for a job they want.
