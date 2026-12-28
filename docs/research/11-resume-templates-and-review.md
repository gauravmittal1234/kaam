# Resume templates, resume review and web resumes

Research, 29 December 2026. What to build next in the Resume section: more print templates, a reviewer
that asks for the exact missing thing, and web resumes that look truly different from each other.

**How to read the marks**

- **[V]** I opened the source itself. Long web pages were read through a tool that sums them up; the PDFs and
  Word files (IIT Madras, Yale, MIT Sloan, Wharton, MIT UPOP, Tuck, Bock, Naukri template) were read as text.
- **[S]** Second-hand: seen in a search summary or in someone else's report. The source itself did not open.
- **[U]** Unverified: often repeated, no method found.
- **[J]** Our own judgement. No source claims it.

---

## The short answer

1. **Most of the difference between roles is content and order, not looks.** Career offices push one plain,
   near-identical format and change what goes in it. So a "marketing template" should be a different
   *recipe* (sections, order, prompts) with a modest change of look. The web resume is where looks can differ.
2. **Safe layout is one column, real text, plain headings, contact lines in the body.** Two columns are a real
   risk in some systems and fine in others. Our Modern format has a side column, so it needs a parse test.
3. **The reviewer can be mostly plain rules.** Of the 29 checks below, 21 need no AI, 5 use a rule first and
   AI only to go further, and 3 need AI.
4. **Our profile is missing the fields that several templates need:** projects, marks, certificates, awards,
   publications, languages, and a target against a result. This comes before the templates (see F).

---

## Three famous claims, checked

| Claim | What we found | Use it? |
|---|---|---|
| "Recruiters spend 6 seconds on a resume" | From TheLadders, a job site. Reported as 30 recruiters over 10 weeks [S]. A 2018 repeat gave 7.4 seconds; news coverage gives no sample size [V, HR Dive]. It is the *first look*, not the whole read. A different study, a simulation by a resume-writing firm, timed 2 min 24 s for one page and 4 min 5 s for two [V, ERE]. | Say "the first look is quick". Do not print a number of seconds. |
| "75% of resumes are rejected by ATS" | Usually traced to a 2012 sales pitch by Preptel, a resume firm that closed about 2013 and is said never to have shown a method [S]. No original document found. A small study of 25 US recruiters: 23 said their system does not auto-reject for format or content [V, Enhancv, which sells resume tools]. | Never use it. |
| "Software never rejects anyone" | Also wrong. Employers do set knock-out questions; all 25 recruiters used them where present [V, Enhancv]. A Harvard Business School and Accenture survey of 2,275 executives reports that most believed their filters drop some able people, and about half filter on gaps over six months [S; the Harvard Gazette repeats the gap figure, V]. | Say: "Answer the form questions with care. They filter more than the layout does." |

---

## A. Ways to build a resume

| Method | Helps | Hurts | Recruiters and ATS |
|---|---|---|---|
| **Newest first** (reverse-chronological) | Almost everyone with steady work | People changing field, or with thin work history | The default. Career offices ask for it [V: Harvard, MIT, Yale]. Parsers expect it. Two of 25 recruiters named oldest-first order as a dislike [V]. |
| **Skills only** (functional) | Very few people | Nearly all. It hides where and when | Recruiters in a Microsoft recruiter's 2006 blog thread disliked it strongly; old and informal, but in line with later career sites [V]. Roche's parsing guide says to avoid it [V]. **Do not offer it.** |
| **Combination** | Career changers, people returning to work, freelancers, specialists | People with one clear path: it only adds length | Accepted when full dated jobs still follow. Roche lists it as fine for parsing [V]. |
| **Project-led** | Freshers, engineers, data people, designers, contract workers | Senior managers, whose scope is the story | Works if each project has a title, a date, your part and a result. IIT rules want course projects or self-projects labelled as such [V: IIT Madras, Kanpur, Guwahati]. |
| **One-page consulting or banking style** | Consulting, banking, MBA hiring | Anyone needing links, or long technical depth | Strict and plain. Yale says recruiters ask for this shared format [V]. MIT Sloan's analytics course: one page only [S]. |
| **Academic CV** | Research, teaching, PhD, fellowships | Company jobs | Complete, not short: about 2 to 4 pages early on, 4 to 7 later [V: MIT]. Adds research, teaching, grants, publications. |
| **Indian campus format** | Students in campus hiring | Anyone applying outside campus | The placement cell sets it. Name, roll number, marks first, proof for each point. See below. |
| **Bio-data** | Some government and family-style forms | Private jobs | Personal details first. Forms ask for these separately. Do not build now [J]. |
| **Career highlights first** (our Impact) | People with 3 or more strong figures | People without figures: the top looks empty | A summary or highlights block above dated jobs is widely accepted [V]. Hide this template's top block when there are under 3 figures [J]. |

### The Indian campus format in detail

- **IIT Madras, 2025-26 [V]:** A4; name and roll number; **no phone, email or address**; no picture; no logo
  except the institute's; CGPA exact, never rounded; class 12 marks not mixed with class 11; course projects
  labelled; proof needed for most claims. Sections: education, scholastic achievements, coursework,
  experience, positions of responsibility, projects, papers, extra-curricular, skills.
- **IIT Kanpur [V]:** heading with name, department, year and contact; then an education table with class 10,
  class 12 and CPI; exam ranks as absolute ranks with the year; one or two pages; mentor-signed proof for projects.
- **IIT Guwahati [V]:** follow the official format; one page preferred; give the year for each achievement.
- **IIMs:** no official public template found. Student and coaching sites agree on one page, marks first,
  positions of responsibility, one line per point [S]. Treat as custom, not rule.

So two IITs disagree on contact lines. Our campus template needs a **"hide contact lines" switch**, and a line
that says "Your placement cell's format wins over ours."

### Length

- One page: Harvard's and MIT's norm for students; MIT allows two with an advanced degree or 10+ years [V/S].
- A 482-person simulation preferred two pages 2.3 to 1, but it was run by a resume-writing firm and the
  two-page versions also had about twice the words [V]. It does not show that padding helps.
- **Our rule [J]:** under 5 years aim for one page, otherwise two. Never more than two except the academic CV.

### Gaps and dates

A UK field experiment with 9,022 applications wrote "5 years" in place of start and end dates. Callbacks were
about 5 points higher than for a resume with a visible gap, and about 3 points higher than with no gap [V].
UK only, and the cover letter changed too. Many Indian employers check dates, so do not drop them; offer
**length and dates together** ("4 years, 2019 to 2023") [J].

---

## B. By role family

**Plain statement:** across all of these, the page looks nearly the same. What changes is which section comes
first, what counts as proof, and which links matter. Only design, and partly marketing, gain from a visible
change of style, and even there the work sample does the job, not the resume's decoration.

Evidence is good for software, marketing and business. For product it is mostly vendor blogs. For operations
and sales we found little beyond general career-office advice, so those rows lean on [J].

| Family | Order | Proof that counts | Looked at first | Layout change |
|---|---|---|---|---|
| **Product** | Summary (domain and stage) → experience → selected launches → skills → education | Outcome per launch: adoption, retention, revenue, time saved; the decision you made; users reached | Results from past products, over duties [V: Pragmatic Institute; S: others] | Small: one line of context under each company (what it does, size) |
| **Marketing** | Portfolio link in the header → summary → experience → campaigns → channels and tools → education | Budget, return on spend, cost per lead, reach, pipeline, by channel | Experience first; numbers such as click rate and return on ad spend [V: Univ. of Houston Bauer] | Small: a strip of 3 or 4 headline figures |
| **Software, data** | Links → skills, grouped → experience → projects → education. Freshers: education and projects up | Scale (users, requests, rows), speed, uptime, cost; your own part; code link | Whether you meet the stated needs, fast [V: MIT EECS]. A Google researcher's own guide puts code links in the header and languages with level [V] | Small: a "built with" line under each job or project |
| **Consulting, finance** | Education → experience → leadership → additional | Money, deal or project size, exam scores, awards with how many competed | Achievement, leadership, analysis, communication, presence, initiative [V: Tuck, banking] | Strict: one page, serif, no colour |
| **Sales** | Summary → numbers against target → experience → tools → education | Target and result, deal size, sales cycle, new against existing accounts, territory, rank in team | Whether target was met, and in what market [J] | Small: a "Target / Achieved" line under each job |
| **Operations** | Summary → experience → improvements → certificates → education | Volume handled, team size, cost, time per unit, error rate, sites | Size of what you ran [J] | Small: a "Scope" line under each job: people, sites, volume, budget |
| **Design** | Portfolio link, large → experience → 3 to 5 selected projects → tools → education | Problem, your part, what changed for users and the business | The portfolio. Hiring people want the process, not only the final screen, from 3 to 5 projects [V: NN/g, 204 hiring people] | Real: good type and spacing are a sample of the work. Still one column for text |
| **Fresher** | Education → projects or internships → skills → responsibility → achievements | Project result, rank with field size, marks if strong, code or work link | Education first for new graduates [V: Bauer; IITs] | Medium: education block at top, short line lists |

---

## C. Layout facts for machine reading

| Topic | What is known | What we do |
|---|---|---|
| **Columns** | Vendors differ. Greenhouse lists multi-column layouts as a cause of failed parsing [V]. Textkernel says its parser detects columns, but reports its older rules rendered only 62% of a column sample well, and the newer model 90% [V]. Bullhorn says its newer parser reads columns better [V]. Lever example by Jobscan (which sells a scanner): work history read, skills and contact lost [V]. | All new templates: one text column. Label Modern "Best for emailing to a person". In the PDF, write the main column in full before the side column. |
| **Tables** | Greenhouse and Roche advise against them [V]. Campus formats often want a marks table [V]. | Draw the marks as aligned text lines, not a true table, in PDF and Word. |
| **Headers, footers, text boxes** | Name or contact there can be lost [V: Greenhouse, Roche] | Everything in the body. Page number only in the footer. |
| **Icons and pictures** | Greenhouse lists graphics, photos and word art as causes [V]. Text inside pictures may not be read [V: Recruit CRM]. | No icons for contact lines: write "Phone", "Email". No skill bars. |
| **Letter spacing** | Letters spaced apart break parsing even when they look normal [V: Greenhouse]. | No wide-spaced capitals in print templates. Easy to miss: designers love it. |
| **Fonts** | Common fonts advised [V: Roche, MIT]. Size 10 to 12 pt [V: MIT]. | A PDF with fonts inside and a correct text layer is what matters [J]. Body never under 9.5 pt. |
| **Headings** | Plain names [V: Roche]. | "Work Experience", not "My journey", in every print template. |
| **File** | Greenhouse limit 2.5 MB [V]. Roche prefers Word [V]. Recruit CRM: PDF, DOC, DOCX [V]. Scans need extra reading and may fail [V]. | Keep PDF, Word and text. Offer Word first when a site has trouble. |
| **Job titles** | Shortened titles and company names without a marker (Ltd, Inc.) can be missed [V: Greenhouse]. | Reviewer suggests the full title. |

**Photo and personal details**

- **US:** no photo, age or gender [V: Harvard]; no marital status or birth date either [V: MIT UPOP, Yale].
- **India:** mixed and moving. Naukri's own downloadable template, which looks old, still has a box for a passport
  photo, date of birth, nationality and a signed declaration [V]. Naukri's newer advice says no photo unless
  asked, and leave out personal data the job does not need [S: pages refused to open]. IIT Madras bans pictures [V].
- **Germany and nearby:** photos are more common; we did not find one firm official rule [S].
- **Names carry signal too:** a study of 3,160 made-up resumes around Delhi found no caste gap for software jobs
  but a gap for some groups in call-centre jobs [S]. A reason not to add more personal detail than needed.
- **What we do:** no photo, birth date, father's name, marital status, religion, caste, Aadhaar or PAN in any
  print template. Government forms ask for what they need. A photo is allowed on the web page only, by choice.

**Test before launch [J].** Save every template as PDF and Word with one sample profile. Read each file back with
two or three parsers or plain text extraction. Pass only if name, contact, every job title, company, date and
skill come back, in order. Run it in our tests so a later design change cannot break it.

---

## D. The reviewer

### Frameworks in one line each

- **XYZ** (Laszlo Bock, then at Google, 29 Sept 2014): what you achieved, how it was measured, how you did it.
  He also asks for a base to compare against [V, copy hosted by Cal State LA].
- **STAR** (situation, task, action, result): best for interviews; too long for a line.
- **SAR** (situation, action, result): used by Yale and Wharton for resume lines [V].
- **PAR** (problem, action, result): MIT UPOP; each line starts with a different verb; number in the result [V].
- **CAR** (challenge, action, result): the same idea by another name.

They are one idea. Use one shape in the product: **did what → for what size → with what result**.
Yale adds a useful escape: when there is no number, say what changed or who acted on it [V].

### What known reviewers check

Harvard's five common mistakes: spelling, missing email or phone, passive wording, hard to skim, no results [V].
MIT's checklist adds dates, full names of schools, tense, keywords and scale [V]. VMock groups checks as impact,
presentation and competencies [S]. Resume Worded names impact, growth, length, verbs, filler, sections and
machine reading [V]. Both give a score out of 100. **We should not**: we found no published proof that such a
score predicts interviews, and our plan already says no score.

### Rules for our reviewer [J]

1. **Never invent a number.** Every blank is filled by the person. In code: after any AI rewrite, take every
   figure (digits and number words) in the result. If one is not in the old line or in the answer, throw the rewrite away.
2. **Point at one line, ask one question, offer 2 to 4 options, put the answer in place.** Before and after side by side.
3. **"I don't have this number" is always an answer.** Then offer, in order: a range, a count, how often, how
   many people used it, or the result in words.
4. **Rough is fine if marked.** "About 40" stays "about 40".
5. **Show the best five first.** Newest job first; missing results before style. Then "Show the rest".
6. **Rules run free and at once. AI runs once per review, only on lines the rules picked,** on the cheapest model
   that holds quality.
7. **Skip for good.** A dismissed point does not come back unless the line changes.

### The 29 checks

**Rule** = plain code decides. **Rule + AI** = a rule finds it, AI words the options. **AI** = needs reading.
`[__]` is a blank only the person can fill. "Today" marks what `improve.ts` already does in some form.

**Results and figures**

| # | Trigger | By | Question | Answer | Before → after |
|---|---|---|---|---|---|
| 1 | Line has no figure (today, for the resume as a whole; make it per line) | Rule | "How big was this? Pick one you know." | Choice: number, percent, money, time, people; then the value | Handled customer calls → Handled `[__]` customer calls a day |
| 2 | Percent with no base or period | Rule | "20% of what? From what to what, over how long?" | Two numbers, time | Grew sign-ups 20% → Grew sign-ups 20%, from `[__]` to `[__]`, in `[__]` months |
| 3 | Says the work, not what changed | AI | "What was different afterwards?" | Choice: faster, cheaper, more, fewer errors, someone decided; then a value | Built a sales report → Built a sales report that cut weekly reporting from `[__]` to `[__]` hours |
| 4 | "Improved", "optimised", "enhanced", "streamlined" with no measure | Rule | "What got better, and by how much?" | Choice + number | Improved delivery process → Cut late deliveries from `[__]`% to `[__]`% |
| 5 | "Led", "managed", "mentored" with no people count | Rule | "How many people?" | Team size | Led the support team → Led a support team of `[__]` |
| 6 | "Budget", "revenue", "sales", "cost", "spend" with no amount | Rule | "Roughly how much? A range is fine." | Money (₹, lakh, crore) or "private" → percent | Managed the ad budget → Managed an ad budget of ₹`[__]` lakh a month |
| 7 | "Faster", "on time", "quickly", "reduced time" with no time | Rule | "How long before, and after?" | Two times | Made releases faster → Cut release time from `[__]` days to `[__]` |
| 8 | Rank or award with no field size | Rule | "Out of how many? Which level?" | Number + choice: college, city, state, national | Won a coding contest → Came `[__]` of `[__]` teams in a `[__]`-level coding contest |
| 9 | Sales job with no target (job title rule) | Rule | "What was your target, and what did you reach?" | Two values | Responsible for enterprise sales → Reached `[__]`% of a ₹`[__]` crore yearly target in enterprise sales |

**Wording**

| # | Trigger | By | Question | Answer | Before → after |
|---|---|---|---|---|---|
| 10 | Opens with "Responsible for", "Worked on", "Helped", "Assisted", "Involved in" | Rule + AI | "What did you do yourself?" | Choice of 3 or 4 verbs that fit; person picks the true one | Responsible for hiring → Hired `[__]` engineers in `[__]` months |
| 11 | "We", "our team", "the team" | Rule + AI | "Which part was yours?" | Short text or choice: led, built, designed, tested, sold | We launched the app → Built the `[__]` part of an app launched by a team of `[__]` |
| 12 | "I", "me", "my" | Rule | None: one-press fix | Yes / no | I created a dashboard → Created a dashboard |
| 13 | Past job in present tense, or mixed tense | Rule | "Is this job over?" | Yes / no | Manage vendors (2019 to 2021) → Managed vendors |
| 14 | Same first verb 3 or more times | Rule | "Pick another that is still true." | Choice | Managed ×4 → Managed, Negotiated, Planned, Hired |
| 15 | Line over about 30 words, or 3 printed lines | Rule + AI | "Split it, or keep the strongest part?" | Choice of two versions, no new facts | One 45-word line → two lines of about 18 words |
| 16 | Empty claim: "hard-working", "team player", "results-driven" | Rule | "Where did you show this? Or remove it." | Pick a line, or remove | Excellent leader → removed; the team-of-`[__]` line stays |
| 17 | Short form not explained once | Rule | "Will someone outside your company know this?" | Yes / write it out | Owned the CRP → Owned the `[__]` (CRP) |
| 18 | Spelling or grammar | Rule + AI | "Did you mean …?" | Accept / keep (names are kept) | Manger → Manager |

**Jobs, dates, sections**

| # | Trigger | By | Question | Answer | Before → after |
|---|---|---|---|---|---|
| 19 | A job with nothing under it (today) | Rule | "Name one thing you made, fixed, sold or ran here." | Guided: did what, size, result | (empty) → `[verb]` `[what]` for `[__]` `[whom]` |
| 20 | Newest job has fewer lines than an old one | Rule | "Your latest job is thin. Add one, or trim the old one?" | Choice | 2 lines now, 7 lines in 2014 → 4 and 2 |
| 21 | Missing or unclear dates (today) | Rule | "When did you start and finish?" | Month and year, "still here" | Analyst, ABC → Analyst, ABC, `[__]` to `[__]` |
| 22 | Gap of 6 months or more (today) | Rule | "What were you doing? You can also skip this." | Choice: study, family, health, freelance, travel, job search, skip | (gap) → `[choice]`, `[__]` to `[__]` |
| 23 | Two titles at one company shown as separate jobs | Rule | "Was this a promotion?" | Yes / no | Two entries → one company, "promoted to `[title]` in `[__]`" |
| 24 | Company the reader may not know | AI | "What does it do, in a few words? How big?" | Short text, number | XYZ Pvt Ltd → XYZ Pvt Ltd, `[what it does]`, `[__]` people |
| 25 | No summary (today), or one that fits anyone | Rule + AI | "Your field, years, and one thing you are known for?" | Three short fields | Seeking a challenging role → `[field]` lead, `[__]` years, known for `[one result from your lines]` |

**Fit, safety and format**

| # | Trigger | By | Question | Answer | Before → after |
|---|---|---|---|---|---|
| 26 | Skill listed but in no line; or a tool in a line but not in skills | Rule | "Where did you use this?" | Pick a job; "learning"; remove | Skill: SQL → line: Used SQL to `[__]` |
| 27 | Personal details: birth date, father's name, marital status, religion, Aadhaar, PAN, passport number, declaration | Rule | "Private jobs do not need this. Remove it?" | Remove (first choice) / keep. ID numbers: never print | DOB, PAN → removed |
| 28 | No email or phone (today); email that looks like a nickname; more pages than the limit (today) | Rule | "Which email should they use?" / "Which of these lines matters least?" | Email / pick lines to hide | 3 pages → 2 pages, lines hidden, not deleted |
| 29 | A chosen job asks for something the resume does not show | AI | "The job asks for `[need]`. Have you done it?" | Yes, at `[job]` / a little / no | (nothing) → a line the person writes from the prompt. "No" adds nothing |

**Freshers:** under 2 years of work, also ask for marks (exact, never rounded; IIT Madras rule [V]) and projects.
Run check 9 only for sales roles, and never call marks "low".

**Build first:** 1, 2, 3, 5, 6, 10 and 8 for freshers. They carry most of the "asks for the number" promise.

**Why spelling is worth it:** in an experiment with 445 recruiters, two errors cut the chance of an interview by
about 7 points and five errors by about 18 [S; abstract and press only; choices were hypothetical].

---

## E. Web resumes: ten different directions

These differ in **structure**, not colour. We opened the examples marked ✓ on 29 December 2026 on a wide screen and
a phone size. They are for ideas only. Do not copy layouts, drawings, words or code.

| # | Direction | What makes it distinct | Suits | Content needed | On a phone | Look at |
|---|---|---|---|---|---|---|
| 1 | **Case File** | Two to four pieces of work are the page. Each opens as problem, my part, what changed. Jobs shrink to a short list at the end | Product, design, consulting | 2 to 4 projects, each with a problem, a part, a result; pictures optional | Cards stack; each opens in place | [Seán Halpin](https://www.seanhalpin.xyz) ✓; [NN/g on case studies](https://www.nngroup.com/articles/ux-design-portfolios/) |
| 2 | **Career Line** | One line runs down the page, drawn to true scale: four years is twice as long as two. Overlaps, study and breaks all show | Long or varied careers, operations, returners | Good dates. Nothing else | Already vertical. Line hugs the left edge | [Mike Matas](https://mikematas.com) (work placed by year; page loads, look taken from [One Page Love](https://onepagelove.com/mike-matas)); [Brittany Chiang](https://brittanychiang.com) ✓ |
| 3 | **Scoreboard** | A wall of tiles in mixed sizes, each with one fact: a figure, a role, a tool, a quote. No reading order | Sales, growth marketing, founders | At least 5 true figures | One or two tiles across; biggest first | [Bento Grids](https://bentogrids.com) ✓ (gallery) |
| 4 | **Field Report** | Reads like a magazine feature: large opening line, a long column of prose, pulled-out lines, wide pictures | Writers, brand, leaders, non-profits | A 150 to 300 word story, 2 or 3 strong lines | Best of all: it is a reading page | [Craig Mod](https://craigmod.com) ✓; [Maggie Appleton](https://maggieappleton.com) ✓ |
| 5 | **Console** | Fixed-width type, a prompt and commands as headings. The page looks like a tool's own help text | Software, data, security | Skills by group, projects with links | Plain lines wrap well. No typing needed | [Sat Naing](https://terminal.satnaing.dev) ✓; [Bartosz Jarocki](https://cv.jarocki.me) ✓ (calmer) |
| 6 | **Poster** | The name fills the first screen. One sentence. Then giant role names as bands | Marketing, brand, creative, events | A strong one-line claim; 3 to 5 roles | Type scales to the width; very striking | [Cyd Stumpel](https://cydstumpel.nl) ✓; [Ryo Lu](https://ryo.lu) ✓ |
| 7 | **Deck** | One idea per screen, moving screen by screen, with a counter. Like a pitch | Consulting, sales, product, business development | 6 to 8 short screens | Swipe up, one card a screen; text must be short | [Rauno Freiberg](https://rauno.me) ✓ (side-by-side panels) |
| 8 | **Margin Notes** | A paper with side notes. Each claim has its source, date or method beside it | Research, data, policy, law, finance | Publications, or lines with proof links | Notes fold under the line they belong to | [Tufte CSS](https://edwardtufte.github.io/tufte-css/) ✓ (a style demo) |
| 9 | **Annual Report** | Chapters by year, each with small charts drawn from the person's own figures | Data, finance, operations | Figures over several years | Charts one per row; numbers written out too | [Feltron 2014](https://feltron.com/FAR14.html) ✓ |
| 10 | **Contents Page** | The first screen is only an index: numbered lines that lead to each part | Senior people with a lot to show, designers | Clear section names; 5 or more parts | The list is a perfect phone menu | [Lynn Fisher](https://lynnandtonic.com) ✓; [Paco Coursey](https://paco.me) ✓ |

**Left out on purpose [J]:** 3D worlds, desktop imitations, scroll games, and a terminal that makes you type.
They are slow on low-cost phones and hide the facts.

**Rules for all web templates [J]**

- Facts reach the reader on the first screen: name, role, place, download, contact (if chosen).
- Works with no script, as today's page does. Folding uses the browser's own open and close; moving between
  screens uses scroll snapping. Motion stops for people who ask for less motion.
- Real text in a sensible order, 4.5:1 contrast or better, 16 px body, buttons 44 px or larger.
- Light pages: aim for under 200 KB before pictures.
- **Each template says what it needs and checks it.** Under 5 figures, Scoreboard is shown as "needs 2 more
  figures" with a way to add them. This ties the reviewer to the web page.
- The person's choices (what is public, search listing, photo) stay the same across templates.
- The same page prints cleanly: printing gives the Classic resume, not the web look.

---

## F. What to build

### First, the shared parts

Our resume source holds name, headline, place, summary, jobs, education (no marks) and skills. Add, all optional:

- **Projects:** title, kind (work, course, self, freelance), dates, part, built with, link, lines.
- **Education:** marks and scale as typed, field rank.
- **Achievements:** title, year, place in field, field size. **Certificates. Languages. Publications.**
- **Job extras:** what the company does; scope (people, budget, sites, volume); target and result.
- **Headline figures:** 3 to 6 that the person picks from their own lines. Used by Campaign, Scoreboard and Deck.

Then a template is a **recipe**: section order, line limits, which extras show, the reviewer's questions, and a look.
On the picker, sort by "Best for your target role" and give the reason in one line. Any person may pick any one.

### Print set: eight new templates

All are one column, with plain headings, no icons, no photo and no wide-spaced letters. They work with the four accents.

1. **Placement** (campus). A4, one page, dense and orderly. Name on the left; roll number, department and year on the
   right; contact lines can be switched off. An education block comes first: degree, institute, year, marks, in four
   aligned positions with thin rules between, made of text and not a table. Then achievements, projects and
   internships, positions of responsibility, skills. Section names sit on a pale full-width band. One line per point,
   with the year at the right edge. Black, with one accent used only for the bands.

2. **Starter** (fresher, off campus). One airy page that does not look empty with little content. Large name, one line
   on what the person wants to do, links beside contact. Education, then two or three projects as the main event: each
   has a bold title, a kind label ("Course project"), a "Built with" line and two result lines. Skills in three short
   named groups. Bigger type (11 pt) and wider margins (20 mm), so half a page of facts still looks finished.

3. **Boardroom** (consulting, finance, MBA). One strict page in a serif face, black only. Name centred in capitals
   with normal spacing, thin rule below. Education, experience, leadership, additional. Company in bold with place at
   the right; title in italics with years at the right; at most four lines a job, each no more than two lines long.
   Tight and exact, 10 pt, 13 mm margins. The accent choice is turned off, and we say why.

4. **Builder** (software, data). Clean sans face. Links written out under the name. A skills block near the top in named
   rows ("Languages", "Data", "Cloud"), as running text. Each job and project ends with a "Built with" line in smaller
   grey text. Projects have the same weight as jobs. Left-aligned throughout, with the accent only on names of projects
   and links. For freshers, projects move above jobs by themselves.

5. **Launch** (product). A three-line summary in slightly larger type: domain, stage, what you are known for. Every
   company has one line of context below it (what it does, size). Under each job, the first line is the main outcome,
   set in semi-bold; the lines below explain how. A "Selected launches" section holds up to three: name, year, your
   decision, what changed. Calm spacing, with a thin accent rule at the left of launches only.

6. **Campaign** (marketing, brand, growth). The portfolio link sits beside the name at the same weight as the phone.
   Below the summary, a row of three or four headline figures: large number, short label, all in reading order as text.
   Then jobs, then "Campaigns" with channel, budget and result on one line each, then channels and tools. The most
   expressive print look: a heavy headline face and a solid accent bar above the name. With fewer than three figures, the row is hidden.

7. **Scorecard** (sales, operations). Each job opens with a scope line: "Team `[__]` · Region `[__]` · Budget `[__]`".
   Sales jobs add "Target / Achieved" and rank; operations jobs show volume, sites and error rate. Labels are small
   and figures bold. Two to four lines below say how. No charts and no bars. Strong horizontal rules between jobs let
   a reader compare them quickly down the page.

8. **Bridge** (changing field, returning, freelance). The combination method done honestly. A two-line summary says
   where the person is going. Then "Relevant strengths": three named strengths, each with two proof lines that end with
   the place they come from. Then full work history with dates **and** length, and a kind line for a break if the person
   wants one. Calm look with generous space; no part of the history is hidden, and the picker says so.

**Later:** *Scholar*, an academic CV of many pages: research, publications with the person's name in bold, teaching,
grants. Wait for demand, as it needs its own fields.

**Order:** Boardroom, Builder and Launch first (they need the fewest new fields), then Starter and Placement, then Campaign, Scorecard and Bridge.

### Web set: eight templates

1. **Case File.** The first screen has the name, a one-sentence role, and two to four large case cards. Each card shows a
   title, the year, and the one figure or change that matters. Opening one gives three short parts (Problem, My part,
   What changed) and a picture if there is one. After the cards: a plain job list, skills, contact. Quiet type, big
   margins; one accent colour per case so each piece of work has its own feel.

2. **Career Line.** A single line runs from today at the top to the first job at the bottom. Its length follows real
   time. Jobs are thick segments; study is thin; breaks are dotted and carry the person's own words or nothing. Role and
   company sit beside each segment, with two result lines, and more on opening. The current year stays in view while
   scrolling. The shape of the career becomes the picture, so it needs no images.

3. **Scoreboard.** A grid of rounded tiles in four sizes. The largest holds the name, role and a contact button.
   The next hold headline figures, set very large with a short label and the company it came from. Small tiles hold
   the current role, city, tools, languages, one line in the person's own voice. Two tile colours and white. Below the
   wall, the full history in plain rows, because tiles alone lose detail.

4. **Field Report.** Built like a long magazine story. A tall opening with a kicker ("Operations · Pune"), a headline the
   person writes, and a short standfirst. One reading column of about 65 letters, in a serif face, with a large first
   letter. Two result lines are pulled out at three times the size. Jobs appear as chapters with years as chapter marks.
   A fact box near the end holds skills, education and the download.

5. **Console.** Dark by default with a light choice; one fixed-width face. Headings are written as commands
   (`whoami`, `ls projects`, `cat experience`), with the answers already printed below. Projects list like files: name,
   language, year, link. Jobs read like a change log, newest first, with versions replaced by years. Nobody has to type.
   Screen readers get normal headings ("Projects") in place of the commands.

6. **Poster.** The first screen is only the name, as large as the width allows, on a full accent colour, with one bold
   sentence at the foot. Scrolling turns each role into a full-width band: a giant company name, small facts at the
   edge, alternating plain and coloured. The last band is contact, just as large. Very little text; opening a band shows
   its lines. Long Indian names must wrap by word and never be cut.

7. **Deck.** Six to eight full screens: who I am, what I do best, three results (one each), the path so far, how I work,
   contact. Each has one headline of up to twelve words and one supporting block. A small "3 / 8" sits in the corner and
   scrolling settles on each screen. On a phone each is a tall card. If text is too long the screen grows; it never
   clips. Good to send before a meeting.

8. **Margin Notes.** A cream page with one text column and a narrow side column. The main text is a tight account of
   the work; beside each claim sits a note: the date, the source, a link, the method. Publications or proof links get
   small numbers. Classic serif, no boxes, no buttons except the download. On a phone each note opens under its line.
   For people whose readers ask "how do you know?".

**Later:** Annual Report (needs figures over years) and Contents Page (needs a lot of content).

**Keep** today's page as "Simple": it always works, whatever the content. **Order:** Career Line first (needs only dates, so it
works for everyone), then Case File, Console and Scoreboard; then Poster, Field Report, Deck and Margin Notes.

---

## Open points

- No official public IIM template was found. Ask two or three placement-cell students for theirs.
- We have no parse test of our own files yet. Vendor claims are no substitute.
- We found no Indian recruiter study with a stated method on layout, photos or length. Five short recruiter
  interviews would beat any blog.
- Nobody publishes proof that XYZ-style lines raise interview rates. They are respected advice, not measured fact.

---

## Sources

**Opened [V]**

- Harvard, [Create a strong resume](https://careerservices.fas.harvard.edu/resources/create-a-strong-resume)
- MIT, [Resume checklist](https://capd.mit.edu/resources/resume-checklist/); [CVs](https://capd.mit.edu/resources/cvs/); [UPOP guidelines](https://upop.mit.edu/wp-content/uploads/2024/02/UPOP_Resume_Guidelines.pdf); [EECS CV and resume](https://mitcommlab.mit.edu/eecs/commkit/cvresume)
- MIT Sloan, [MBAn resume guidelines, class of 2021](https://cdn.cdo.mit.edu/wp-content/uploads/sites/67/2020/10/MBAnResumeGuidelines-2021-FINAL.pdf) (the one-page rule was seen in search text)
- Yale SOM, [Resume writing guide](https://som.yale.edu/sites/default/files/2022-01/Yale%20SOM%20CDO%20Resume%20Writing%20Guide-1%281%29%281%29.pdf)
- Wharton, [2018 resume tips](https://students.mbacareers.wharton.upenn.edu/wp-content/uploads/2018/09/2018-Resume-Tips-and-Resume-Book-Process-FINAL.pdf) (old)
- Tuck, [Resume for investment banking](https://www.tuck.dartmouth.edu/uploads/admitted/downloads/Tailoring_a_resume_for_Investment_Banking.pdf)
- Univ. of Houston Bauer, [Marketing resume](https://careercenter.bauer.uh.edu/?p=22511)
- IIT Madras, [Internship resume guidelines 2025-26](https://internship.iitm.ac.in/downloads/Internship_Resume_Guidelines_2025-26.pdf)
- IIT Kanpur, [For students](https://spo.iitk.ac.in/students); IIT Guwahati, [Student FAQ](https://iitg.ac.in/ccd/faq_students.html)
- InsideIIM, [CV for summer internships](https://insideiim.com/building-your-cv-for-summer-internships); [Academic achievements](https://insideiim.com/list-academic-achievements-resume-guide) (student writing)
- Naukri, [Resume template file](https://company.naukri.com/landing-page/snp/resume-template.doc) (no date on it)
- Greenhouse, [Unsuccessful resume parse](https://support.greenhouse.io/hc/en-us/articles/200989175-Unsuccessful-resume-parse)
- Textkernel, [Column resumes](https://www.textkernel.com/learn-support/blog/improving-extraction-from-column-resumes); [FAQ](https://textkernel.com/faq); [File formats](https://developer.textkernel.com/TKPlatform/master/file-formats)
- Bullhorn, [Parsing updates](https://kb.bullhorn.com/ats/Content/BHATS/Topics/parsingUpdates.htm); Recruit CRM, [Parsing failed](https://help.recruitcrm.io/en/articles/3639421-parsing-failed)
- Roche, [Resume parsing FAQ](https://careers.roche.com/global/en/resume-parsing-faq) (an employer's advice)
- Laszlo Bock, [My personal formula](https://www.calstatela.edu/sites/default/files/formula_for_a_winning_resume.docx) (copy; the LinkedIn original was not opened)
- Kristal and others, [Employment gaps experiment](https://pmc.ncbi.nlm.nih.gov/articles/PMC7614241), Nature Human Behaviour, 2023
- NN/g, [UX portfolios](https://www.nngroup.com/articles/ux-design-portfolios/), 2019
- Pablo Samuel Castro, [Preparing your resume](https://psc-g.github.io/posts/mentoring/resume), 2020 (own views)
- Pragmatic Institute, [Product manager resume](https://www.pragmaticinstitute.com/resources/articles/product/how-to-write-a-product-manager-resume/) (sells training)
- HR Dive, [7.4 seconds](https://www.hrdive.com/news/eye-tracking-study-shows-recruiters-look-at-resumes-for-74-seconds/541582/); ERE, [One or two pages](https://ere.net/one-or-two-page-resumes-best)
- Enhancv, [Does ATS reject resumes](https://enhancv.com/blog/does-ats-reject-resumes/) (25 people; sells resume tools)
- RezScore, [How many applicants software rejects](https://blog.rezscore.com/how-many-applicants-software-rejects-before-a-human-looks/) (sells resume tools)
- Harvard Gazette, [Hidden workers](https://news.harvard.edu/gazette/story/2021/09/new-study-says-hidden-workers-are-being-excluded/)
- Microsoft recruiter blog, [Chronological or functional](https://learn.microsoft.com/en-us/archive/blogs/heatherleigh/recruiter-question-7-chronological-or-functional), 2006
- Jobscan, [Tables and columns](https://www.jobscan.co/blog/resume-tables-columns-ats/) (sells a scanner); Resume Worded, [What it checks](https://resumeworded.com/llm-info) (about itself)
- The web examples marked ✓ in section E

**Not opened, second-hand [S]**

- TheLadders eye-tracking reports, 2012 and 2018: copies gave errors. Seen through [HR Dive](https://www.hrdive.com/news/eye-tracking-study-shows-recruiters-look-at-resumes-for-74-seconds/541582/) and search text, incl. [MarketingProfs](https://www.marketingprofs.com/charts/2014/25190/eye-tracking-study-how-recruiters-view-resumes)
- Harvard Business School and Accenture, [Hidden Workers](https://www.hbs.edu/managing-the-future-of-work/Documents/research/hiddenworkers09032021.pdf): link failed. Figures through RezScore and the Gazette
- Sterkens and others, [Spelling errors](https://pmc.ncbi.nlm.nih.gov/articles/PMC10075394/), PLOS ONE, 2023: abstract through search
- Banerjee and others, [Labor market discrimination in Delhi](https://dspace.mit.edu/handle/1721.1/52303), 2009: abstract through search
- Naukri, [Personal details](https://www.naukri.com/career-advice/personal-details-on-resume); [What not to include](https://www.naukri.com/campus/career-guidance/what-not-to-include-on-a-resume): refused to open
- Lever, [Understanding resume parsing](https://help.lever.co/hc/en-us/articles/20087345054749): opened empty
- Univ. of North Alabama, [VMock guide](https://una.edu/career/docs/vmock-resume-guide_una.pdf): link failed
- Harvard and MIT one-page norms for some groups: from search text of their own guides

**Claims we could not verify [U]**

- 75% rejected by ATS. No source with a method.
- Any exact weight inside a commercial resume score.
- "The big consulting firms discard two-page resumes." Coaching sites only.
