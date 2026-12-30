# The side panel: what it should do for a job seeker

Written 30 December 2026. It decides what the Chrome side panel is for, what was built, and what was left out on purpose. The decisions are 810 to 819 in `docs/DECISIONS.md`; the store listing is in `docs/store/side-panel.md`.

## The job it has

People in India look for jobs in many places at once: Naukri, IIMJobs, Hirist, Instahyre, Foundit, Cutshort, Wellfound, LinkedIn, Indeed, the companies' own pages, and posts in which a manager says "we are hiring". Rolish is useful only for jobs that are in it. So the first job of the panel is to bring any job in with one press, and the second is to say what to do about it.

## What others do

Read on their store pages and help pages on 29 December 2026. Numbers are theirs.

| Tool | What it does well | What it asks for in return |
| --- | --- | --- |
| [Teal](https://chromewebstore.google.com/detail/teal-job-search-companion/opafjjlpbiaicbbgifbejoochmmeikep) | Saves in one click, says when a job is saved already, reminders, contacts and companies, notes, email templates. About 200,000 users, 4.7 of 5. | Its listing says the addresses of pages people visit go to its servers to detect jobs, also when they are signed out. |
| [Huntr](https://help.huntr.co/en/articles/9859408-the-huntr-chrome-extension) | Fills the fields from the page, lets people select text on the page to correct one, chooses a board and a stage, autofill. | Built around LinkedIn, Indeed, Glassdoor and ZipRecruiter. |
| [Simplify](https://chromewebstore.google.com/detail/simplify-copilot-autofill/pbanhockgagggenencehbnadejlgchfc) | Autofill on Workday, iCIMS, Taleo and others, missing keywords, a tracker. About 500,000 users, 4.8 of 5. | Personal data, location and website content. |
| [Careerflow](https://chromewebstore.google.com/detail/iadokddofjgcgjpjlfhngclhpmaelnli) | Saves from more than 45 sites with pay and recruiter, a board, a score for a LinkedIn profile. About 200,000 users, 4.3 of 5. | Personal data and website content. |

None of the pages we read names Naukri or IIMJobs. None of them connects the saved job to a written case study for the person who hires. Those two are our room.

## Every feature weighed

Value and cost are our judgement: high, middle or low.

| Feature | Value | Cost | Risk | Verdict |
| --- | --- | --- | --- | --- |
| Save a job from any page, checked before saving | High | Middle | Pages change; the reader falls back and the person can correct | Built |
| Never a second copy of a job; says saved, applied or pitched already | High | Low | None | Built |
| How it fits and why, before saving | High | Low | None: our own rules, no AI cost | Built |
| Save an opening somebody wrote as a post, with its author | High | Middle | Reads one LinkedIn page: see below | Built |
| Add the hiring manager, with a note and a reminder | High | Middle | As above | Built |
| A connection note and a message to copy | High | Low | None: never sent or typed for them | Built |
| "I applied" with the day, so that Applications is complete | High | Middle | None | Built |
| Answers for forms, one press each, and the resume | High | Low | Pay on a shared screen: shown only on a press | Built |
| Today: people to get back to, replies, interviews, saved jobs | Middle | Low | None | Built |
| The company at a glance: open jobs, whether it answers, whom they know | Middle | Low | None | Built |
| Warnings for postings that ask for money or use free mail | Middle | Low | None: existing rules | Built |
| Filling in application forms | High | High | A wrong answer sent in somebody's name; needs access to every site | Not now |
| Marking jobs in search results | Middle | High | Needs to run on every page, all the time | No |
| Finding jobs by reading lists | Middle | High | Against the sites' rules | No |
| Sending connection requests or messages | Middle | Middle | Against LinkedIn's rules, and people lose accounts | No |
| Scoring a LinkedIn profile on LinkedIn | Low | Middle | Rolish has the LinkedIn rewrite already | No |

**Why no filling in of forms yet.** To fill a form the extension must write into pages, on every hiring system, each built differently. A wrong notice period or a box ticked for somebody is worse than a copied answer. Copying covers the same questions with none of that. It is worth another look for one or two systems, such as Greenhouse and Lever, once people use the answers.

## How it reads a page

1. The person presses the Rolish icon, or Alt + Shift + S. Only then does Chrome let the panel read that one tab (`activeTab`, see [Chrome's page on it](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)).
2. The reader looks once, in this order: the job data that many sites put in the page for search engines, the known places on known sites, then headings and labels such as "Experience" and "Location". Words the person has selected win over all of it.
3. A list of jobs is not read. A page with no job, post or profile is not read either, and nothing of it leaves the browser.
4. What was read is shown. For a job and a post it is compared with the profile on our server, and kept only when the person saves it.

There is no AI in any of this. When a page cannot be read, the person types the job in. The optional AI call the brief allowed was not needed.

## The risk that stays

LinkedIn [does not permit](https://www.linkedin.com/help/linkedin/answer/a1341387) software that copies data from its pages, changes how they look or automates activity, and says it may restrict accounts. Reading one open page when a person presses a button is what common job trackers do. It is still not something LinkedIn allows, and we do not know that it will never act.

What we do about it: one page per press, nothing in the background, no lists, no walking from page to page, no change to the page, nothing sent. If LinkedIn objects, one setting builds a panel that reads nothing there (`ROLISH_PANEL_LINKEDIN=no`): jobs from every other site keep working. The other sites have rules of their own, and we have not had them read by a lawyer.

## What to measure once people use it

- Of the jobs looked at, how many are saved, and how many of those get a case study.
- How often people correct what was read, by site. A site with many corrections needs its reader repaired.
- How many saved posts have a hiring manager on the job.

## Next, in order

1. Try it by hand on real pages, signed in as a person, with the steps in `docs/TEST_GUIDE.md`.
2. Put it in the store, and only then link to it from the app.
3. Look again at filling in forms.
