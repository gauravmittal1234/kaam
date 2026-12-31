# What we know of each site

One row for each site that Rolish can apply on. **Seen** means that we looked at the real page.
**Assumed** means that it comes from somebody else's public code, or from what such pages usually
do. Nothing was typed into a real form or sent to a real company while these were built.

A wrong guess does not send anything: a page that is not as the recipe expects ends as "The page
has changed", and the panel offers "Copy form details", which can be sent to us to mend the recipe.

| Site          | Date        | Seen                                                                                                        | Assumed                                                                                                 | Last press                               |
| ------------- | ----------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Greenhouse    | 30 Dec 2026 | The form, its fields, lists and file box, on public jobs                                                    | The page after sending, from its public code                                                            | Rolish                                   |
| Lever         | 30 Dec 2026 | The form and its fields, on public jobs                                                                     | The page after sending                                                                                  | Rolish                                   |
| Ashby         | 30 Dec 2026 | The form and its fields, on two public jobs. The names of its success and failure boxes, in its public code | How the success box looks                                                                               | Rolish                                   |
| Naukri        | 31 Dec 2026 | Nothing: it refused our browser                                                                             | All of it, from open-source projects: the Apply button, the chat with questions, "successfully applied" | The person's the first time, then Rolish |
| LinkedIn      | 31 Dec 2026 | Nothing behind the sign-in                                                                                  | All of it. See below                                                                                    | The person's the first time, then Rolish |
| Indeed        | 31 Dec 2026 | Nothing behind the sign-in                                                                                  | All of it. See below                                                                                    | Always the person's                      |
| The 12 others | 31 Dec 2026 | Nothing                                                                                                     | Nothing: there is no recipe. See the end                                                                | Every press is the person's              |

## Naukri: the resume on the profile

Naukri sends the resume that is on the person's own profile. So the job's one is put there first
(`resume-part.ts`), and their usual one goes back afterwards. We have not seen this page. What
public projects say of it, read on 31 December 2026 (their code was read, not run and not copied):

| Project on GitHub                                  | Licence | Last change | What it says                                                                                                                                                       |
| -------------------------------------------------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| navchandar/Naukri                                  | GPL-3.0 | 1 Dec 2026  | The address `/mnjuser/profile`. The file field is `#attachCV`, or `#lazyAttachCV`. A button "Update resume". The date is in `.updateOn`, and is today's afterwards |
| kartikeyporwal/naukri.com_resume_update_scheduler  | GPL-3.0 | May 2022    | The same address and `#attachCV`. It presses "Update Resume" afterwards                                                                                            |
| KunjMaheshwari/Naukri-Resume-Automation            | none    | 6 Dec 2026  | The same two fields. The file name under `.resume-name-inline`. The page says "Resume has been successfully uploaded"                                              |
| parth-17512/Naukri-resume-Daily-Updater            | none    | 29 Nov 2026 | "Update resume" opens the choice of a file. Afterwards the page says "Uploaded on Sep 14, 2026", with that day's date                                              |
| Pavan4912/naukri-resume-auto-uploader              | MIT     | 10 Oct 2026 | `#attachCV`, and nothing to press after the file is chosen                                                                                                         |
| Two more (Kunal260899, rachit-patial)              | none    | 2026        | `#attachCV`                                                                                                                                                        |
| shubhamvbuilds/daily-naukari-profile-update-script | none    | Feb 2025    | Moved there from stroller15. Only partly read                                                                                                                      |

What Rolish does with it:

- the field is looked for by its two names, beside a button "Update resume", under a heading "Resume",
  and by its label. When two ways find two different fields, or none finds one, it stops
- the page gets the file once. Then it is loaded again, and has to show our file name **and** today's
  date. The page must also have said that it took the file, or have shown another file or day before
- words like "failed", "too large" or "try again" that were not there before end it
- nothing on the profile is pressed, and nothing else on it is changed

Still a guess:

- that no button has to be pressed after the file is chosen. The oldest project presses one
- that Naukri shows the file name as we gave it. Every upload has a new name, with its date and time,
  so another name than before is proof without any message. A name that the page cuts short looks the
  same twice on one day: then only the message is proof, and without it Rolish does not apply
- that the resume stands under a name with its date in one part of the page
- whether the page of a job, or its chat, ever names the resume. If it names another one, Rolish stops
- which resume an employer sees after it was replaced. Step 8 of the first try answers that

## LinkedIn, Easy Apply

From open-source projects, one of which keeps copies of the window from a signed-in session of
September 2026:

- the button on the job is called "Easy Apply" or "Easy Apply to (job) at (company)"
- the window is a dialog, on the page or in the open shadow root under `#interop-outlet`
- its buttons are called "Continue to next step", "Review your application", "Submit application"
- the resume list, with an upload field, and the newest file first
- the number of a phone and its country are two fields; a city must be picked from a list
- "Follow (company)" is ticked by LinkedIn. Rolish takes the tick away
- the window at the end says "Application sent" or "Your application was sent to (company)"
- the words of the daily limit, and of the pause for applying too fast. Both switch the site off in Rolish

Our own guess: after an upload the new resume shows its file name and is the chosen one. If Rolish
cannot see that, it stops and sends nothing.

Fields that LinkedIn has filled in from the person's own profile stay as they are, unless Rolish has
its own value. Pay, notice period, right to work, disability, gender and caste do not count: a
required one of these needs an answer that was saved for that very question.

## Indeed

From open-source projects, October 2026 and before:

- the button on the job: "Apply now" or "Easily apply". "Apply on company site" leads away
- the form is on `smartapply.indeed.com`, a page for each step, with `continue-button` and
  `submit-application-button` as test names
- buttons with `hp-` in their test name are traps for bots. Nobody sees them, and Rolish uses only
  what a person can see
- the page at the end has `/post-apply` in its address

One project says that Indeed does not take a press of its buttons from a script. We do not get
round that. When a press does nothing, the page says "Read this, then press the button yourself",
and Rolish fills in the next step. The last press is the person's every time.

Our own guess: how the list of resumes looks after an upload. If Rolish cannot see that the new one
is chosen, it stops.

## The 12 others: opened and helped

Foundit, Shine, TimesJobs, Instahyre, Hirist, IIMJobs, Cutshort, Apna, Internshala, Wellfound,
WorkIndia, Glassdoor. No recipe, because one would be a guess. `help.ts` does the same on all:

- the person presses "Apply". Before that nothing is filled in
- only a form that this press brought up is touched, never a search box or a form for job alerts
- filled in: name, email, phone, city, notice period, pay, years, resume, cover note and saved
  answers, each only when the field's words and kind leave no doubt. Pay and years also need the
  unit in the form. What stands there already stays
- everything else gets a dashed line, until the person has filled it in
- a page with a sign-in, a check or a code is left alone. A CAPTCHA box inside the form counts:
  as long as it is in sight nothing is filled in
- after "Apply", "Submit" or "Send", when no form is left: "Did it go through?"

What may go wrong on a real page: a form without the usual HTML labels is not recognised, and a
form that says "Apply" on a link or button in other words does not start the help. Then the person
fills it in, and nothing worse happens.

**Instahyre** is the one of which we know more. An open-source project (its author says he looked at
the live page, signed in) describes a window without any field: one press on "Apply" sends the
profile, and the window then moves on to the next job, or offers to apply to all similar ones. A
recipe would save that one press and could send to a job nobody approved, so there is none.

## To try a recipe on the real site

By a person, signed in as themselves, with a job they really want: see `MANUAL_TEST.md`. Then
change the row above: what was seen, and the date.
