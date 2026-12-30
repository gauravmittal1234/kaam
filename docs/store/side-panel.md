# Chrome Web Store: the side panel

Everything to paste into the store's forms. Nothing has been sent to the store. The privacy page on rolish.in must carry the new text (`site/policies/privacy.md`) before the listing is sent in.

## Build and zip

```bash
cd extension && ROLISH_ORIGIN=https://app.rolish.in npm run build:panel && (cd dist-panel && zip -rq ../rolish-side-panel.zip . -x '.*')
```

The zip is not kept in git. Raise `version` in `extension/package.json` for every upload.

## Listing

**Name:** Rolish: save and follow jobs

**Summary** (132 letters at most): Save a job, a hiring post or a hiring manager from the page you are on. It reads that page only when you click.

**Category:** Workflow and planning. **Language:** English.

**Description:**

> Found a job on Naukri, IIMJobs, LinkedIn, Indeed or a company's own page? Press the Rolish icon and keep it.
>
> SAVE A JOB FROM THE PAGE YOU ARE ON
> The title, company, city, experience, pay and job text are read from the page and shown to you. Correct anything, then save. If you have saved or applied to it before, Rolish says so.
>
> SEE HOW IT FITS YOU
> Before you save, see what matches your own experience and what is missing.
>
> SAVE HIRING POSTS
> When a manager writes "we are hiring" in a post, keep the opening and the person together.
>
> ADD THE HIRING MANAGER
> Put them on the job, set a reminder and copy a short note. You send it yourself.
>
> ANSWERS FOR APPLICATION FORMS
> Notice period, experience by skill and your resume, one press each.
>
> TODAY
> Replies, interviews, people to get back to and saved jobs that wait for you.
>
> WHAT IT DOES NOT DO
> It does not read pages in the background. It does not follow what you visit. It does not send messages, fill in forms or change any page.
>
> You need a Rolish account.
>
> Rolish is not connected with Naukri, IIMJobs, LinkedIn, Indeed or any other site named here. The names are theirs.

**Pictures**, 1280 by 800, in `docs/store/pictures/`: `1-save-a-job.png`, `2-hiring-posts.png`, `3-hiring-manager.png`, `4-answers.png`. They are made from the panel itself with `PICTURES=1 npm run test:e2e:extension -- panel-pictures.spec.ts` in `app/`. The opening in them was on Razorpay's careers page on 30 December 2026; the two people are examples, and each picture says "Example". Before sending: decide whether to keep a real company's name in a store picture, since it may read as if Razorpay agreed to it.

**Icon:** `extension/static/icons/icon-128.png`.

## Privacy form

**Single purpose:** Save and follow jobs: keep a job, and the people who hire for it, from the page a person is on.

| Permission | Why, in the words for the form |
| --- | --- |
| `sidePanel` | The whole extension is shown in Chrome's side panel, beside the job. |
| `activeTab` | To read the job, hiring post or profile on the page the person is looking at, only after they click the icon or use its shortcut. |
| `scripting` | To run the script that reads that one page once, after that click. The script is in the package. It changes nothing on the page. |
| `storage` | To keep the connection to the person's Rolish account, and, until the browser closes, what was read on the last click. |
| Host: `https://app.rolish.in/*` | The person's own Rolish account, where jobs are compared and saved. It is the only server the extension talks to. |

**Remote code:** No. Everything is in the package.

**Data it uses:**

- Personally identifiable information: yes. The first name of the account, and the name, job title, profile address and email address of a person they choose to save.
- Personal communications: no.
- Website content: yes. The text of a job or hiring post on the page they click on.
- Authentication information: yes. The token that connects this browser.
- Web history: no. The address of a page is sent only with a job, a post or a profile they clicked on.
- Location, health, financial information, user activity: no. Pay is the person's own answer for forms, shown on a press and not collected by the extension.

**Certify all three:** not sold; not used for anything but the single purpose; not used for lending. The [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) statement is in the privacy page.

**Privacy policy address:** https://rolish.in/privacy

## For the reviewer

The extension needs a Rolish account. Rolish signs people in with a code by email, which a reviewer cannot receive, so a test account with a way in has to be arranged first. Then give these steps: sign in, open `/network/side-panel`, press "Get a code", paste the code in the panel, open any public job page, click the icon.

## After it is accepted

Set the store address in `app/src/app/(candidate)/network/side-panel/page.tsx` (`storeUrl` of `TesterSetUp`). Then link to the page from Jobs, Home and the guided tour (decision 528).
