# Chrome Web Store: the side panel

Everything to paste into the store's forms. Nothing has been sent to the store. The privacy page on rolish.in must carry the new text (`site/policies/privacy.md`) before the listing is sent in.

## Build and zip

```bash
cd extension && ROLISH_ORIGIN=https://app.rolish.in npm run build:panel && (cd dist-panel && zip -rq ../rolish-side-panel.zip . -x '.*')
```

The zip is not kept in git. Raise `version` in `extension/package.json` for every upload.

**Without LinkedIn:** put `ROLISH_PANEL_LINKEDIN=no` before `npm run build:panel`. That build reads nothing on LinkedIn; every other site works as before. Set the same in the app's settings, so that its set-up page says the same, and take LinkedIn, the post and the second picture out of the listing below.

## The founder's hand check

Ten minutes, in Chrome on a computer, signed in to Naukri, LinkedIn and Indeed as usual.

1. In `extension/`, run `ROLISH_ORIGIN=https://app.rolish.in npm run build:panel`. The app there must already have this version.
2. Open `chrome://extensions`, turn on "Developer mode", press "Load unpacked", choose `extension/dist-panel`, and pin Rolish.
3. Press the Rolish icon: the panel opens on the right and asks for a code. Get one at `app.rolish.in/network/side-panel` and paste it: it connects by itself.
4. **Naukri:** open one job and press the icon. Title, company, city, experience and pay are those on the page, with "On Naukri", a fit and its reasons.
5. Press "Save this job": it says "Saved from Naukri". Press the icon again: still one job, already saved.
6. **LinkedIn job:** open one and press the icon. The same, with "On LinkedIn", and the person who posted it if the page names one.
7. **LinkedIn hiring post:** open the post by itself and press the icon. "Check it before you save" shows the job and the writer as hiring manager. Correct them, then save both.
8. **Indeed:** open one job and press the icon. The same as Naukri, with "On Indeed".
9. In Rolish, Jobs, Saved: every job is there once, with its site, and the writer of the post is under "People on this job".
10. Anything wrong or empty: send its address and a picture of the panel.

11. **Applying:** follow [`extension/MANUAL_TEST.md`](../../extension/MANUAL_TEST.md#try-applying-from-the-side-panel), one site at a time, for jobs you want.

## Listing

**Name:** Rolish: save and follow jobs

**Summary** (132 letters at most): Save a job, a hiring post or a hiring manager from the page you are on, and apply to jobs you approved in Rolish.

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
> APPLY TO THE JOBS YOU APPROVED
> Off until you switch a site on in Rolish, which tells you that site's rules first: some portals do not allow such tools. For each job you approved, it opens the form in a tab you can see, fills in your details and attaches your resume. Naukri sends the resume on your profile there: if you choose it, the one for the job goes there first, and your usual one goes back afterwards. The first time on Naukri and LinkedIn, and always on Indeed, you press send yourself. After that it is sent once for you. On Foundit, Instahyre, IIMJobs and nine more you apply yourself, and Rolish fills in what it is sure of. If the form asks something you have not answered, or wants a check or a code, it stops and leaves the page to you. Stop is always there.
>
> TODAY
> Replies, interviews, people to get back to and saved jobs that wait for you.
>
> WHAT IT DOES NOT DO
> It does not follow what you visit. It does not send messages. It fills in and sends a form only for a job you approved, on a site you switched on. It never makes up an answer, never solves a check for you and never sees your passwords.
>
> You need a Rolish account.
>
> Rolish is not connected with Naukri, IIMJobs, LinkedIn, Indeed or any other site named here. The names are theirs.

**Pictures**, 1280 by 800, in `docs/store/pictures/`: `1-save-a-job.png`, `2-hiring-posts.png`, `3-hiring-manager.png`, `4-answers.png`. They are made from the panel itself with `PICTURES=1 npm run test:e2e:extension -- panel-pictures.spec.ts` in `app/`. The first shows a real opening on Razorpay's own careers page: its text is fetched when the picture is made, so what the panel says about it is true, and no picture is made once it has closed. Make it again on the day the listing is sent. No person stands in it. In the pictures with a person the company, Brindlecart, is ours. Each says "Example".

**Icon:** `extension/static/icons/icon-128.png`.

## Privacy form

**Single purpose:** Help a person with their own job applications: keep a job, and the people who hire for it, from the page they are on, and fill in and send the application form of a job they approved.

| Permission | Why, in the words for the form |
| --- | --- |
| `sidePanel` | The whole extension is shown in Chrome's side panel, beside the job. |
| `activeTab` | To read the job, hiring post or profile on the page the person is looking at, only after they click the icon or use its shortcut. |
| `scripting` | To run two scripts, both in the package. One reads the page in front once, after that click, and changes nothing on it. The other works only in the tab that was opened for a job the person approved, on a site they switched on: it fills in the application form, attaches their resume, sends it once and looks for the site's confirmation. The first one on a job portal is sent by the person. On portals whose form it does not know, the person presses every button, and it only fills in fields it recognises. If a portal leads to the company's own form, it goes on there. A sign on the page says so, with Stop. |
| `storage` | To keep the connection to the person's Rolish account, which sites are switched on in Rolish, how many applications went out today, and which application is being sent, so that it is never sent twice. Until the browser closes: what was read on the last click, how the last applications ended, and, for a job they apply to themselves, what goes into its form, until its tab is closed. |
| `alarms` | Once a minute while a site is switched on: to see whether an approved job waits, and to end an application that got stuck. Chrome puts the extension to sleep, and this wakes it. With every site off, or while paused, there is no alarm. |
| Optional hosts: named job sites (LinkedIn, Naukri, IIMJobs and the others in the manifest) | Asked for inside the panel, never when it is installed. With them, the button "Read this one" in the panel can read the job in front after the person moves to another site. It still reads only on a press, and works without them through the icon. For applying, "Allow in Chrome" asks for one site alone, after the person has read that site's rules in Rolish and switched it on there. |
| Host: `https://app.rolish.in/*` | The person's own Rolish account, where jobs are compared and saved, and from where approved jobs, the person's answers and their resume come. It is the only server the extension itself talks to. What is put into a form goes to that site, as if the person had typed it. |

**Remote code:** No. Everything is in the package.

**Data it uses:**

- Personally identifiable information: yes. The first name of the account, and the name, job title, profile address and email address of a person they choose to save. For applying: the person's own name, email, phone, city, links, answers and resume, taken from their Rolish account and put into the form of a job they approved.
- Personal communications: no.
- Website content: yes. The text of a job or hiring post on the page they click on. While applying: the questions of the form that have no answer yet, and the site's words that it has the application. Never a cookie or a password. If a form is not as expected, how it is built can be copied by the person on a press; it is sent nowhere by itself.
- Authentication information: yes. The token that connects this browser.
- Web history: no. The address of a page is sent only with a job, a post or a profile they clicked on.
- Location, health, financial information, user activity: no. Pay is the person's own answer for forms: shown on a press, or put into a form that asks for it if they saved an answer to that question. The extension does not collect it.

**Certify all three:** not sold; not used for anything but the single purpose; not used for lending. The [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use) statement is in the privacy page.

**Privacy policy address:** https://rolish.in/privacy.html

## For the reviewer

The extension needs a Rolish account. Rolish signs people in with a code by email, which a reviewer cannot receive, so a test account with a way in has to be arranged first. Then give these steps: sign in, open `/network/side-panel`, press "Get a code", paste the code in the panel, open any public job page, click the icon.

## After it is accepted

Set the store address in `app/src/app/(candidate)/network/side-panel/page.tsx` (`storeUrl` of `TesterSetUp`). Then link to the page from Jobs, Home and the guided tour (decision 528).
