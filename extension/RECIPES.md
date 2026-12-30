# What we know of each site

One row for each site that Rolish can apply on. **Seen** means that we looked at the real page.
**Assumed** means that it comes from somebody else's public code, or from what such pages usually
do. Nothing was typed into a real form or sent to a real company while these were built.

A wrong guess does not send anything: a page that is not as the recipe expects ends as "The page
has changed", and the panel offers "Copy form details", which can be sent to us to mend the recipe.

| Site       | Date        | Seen                                                                                                        | Assumed                                                                                                 | Last press                               |
| ---------- | ----------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Greenhouse | 30 Dec 2026 | The form, its fields, lists and file box, on public jobs                                                    | The page after sending, from its public code                                                            | Rolish                                   |
| Lever      | 30 Dec 2026 | The form and its fields, on public jobs                                                                     | The page after sending                                                                                  | Rolish                                   |
| Ashby      | 30 Dec 2026 | The form and its fields, on two public jobs. The names of its success and failure boxes, in its public code | How the success box looks                                                                               | Rolish                                   |
| Naukri     | 30 Dec 2026 | Nothing: it refused our browser                                                                             | All of it, from open-source projects: the Apply button, the chat with questions, "successfully applied" | The person's the first time, then Rolish |
| LinkedIn   | 31 Dec 2026 | Nothing behind the sign-in                                                                                  | All of it. See below                                                                                    | The person's the first time, then Rolish |
| Indeed     | 31 Dec 2026 | Nothing behind the sign-in                                                                                  | All of it. See below                                                                                    | Always the person's                      |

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
- the words of the daily limit, and of the pause for applying too fast. Both switch the site off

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

## To try a recipe on the real site

By a person, signed in as themselves, with a job they really want: see `MANUAL_TEST.md`. Then
change the row above: what was seen, and the date.
