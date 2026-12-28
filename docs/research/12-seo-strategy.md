# SEO strategy for rolish.in

Research, 29 December 2026. What is wrong today, what to build, in what order, and the exact words for the
first pages.

**How to read the marks**

- **[V]** I opened the source or ran the check myself. Long pages were read through a tool that sums them up.
- **[S]** Second-hand: seen in a search summary or in someone else's report.
- **[J]** Our own judgement. No source claims it.

**Limits of this research.** There was no paid keyword tool, so there are no search volumes here and nobody should
add any. The web search used is US-based, so the "who ranks" notes show who competes, not the exact order in India.
Google's autocomplete was read with the country set to India. Search Console is not connected, so index status is unknown.

---

## The short answer

1. **The technical base is good.** Fast, light, clean redirects, real 404s. The gaps are few: nothing for a searcher
   to land on, no structured data, brand-only titles, no named person, no contact and no privacy page.
2. **We cannot win on volume of pages.** Rivals have thousands, and Google's scaled-content rule is aimed at sites that
   try. Fourteen pages, each with a working tool or a file and facts others have wrong, is the plan.
3. **Our edge is tools that run in the browser, need no login and say how they count**, plus current Indian facts. The
   provident fund limit changed on 17 September 2026. Some calculators have caught up; others have not.
4. **AI answer engines are an opening.** Naukri and Internshala block ChatGPT's and Perplexity's search crawlers. We allow them.
5. **Expect months, not weeks.** A new domain with no links will first win long, exact searches.

---

## 1. Technical audit

Checked with curl on 28 and 29 December 2026, and in `site/build.py` and `deploy/server/bin/rolish`.

### What is already right (leave alone) [V]

| Item | Fact |
|---|---|
| Redirects | `http://` gives 308 to `https://`. `www` gives 301 to the bare domain. `http://www` takes two steps, which is fine. |
| 404 | A wrong address returns a true 404 with a helpful page marked noindex. |
| Speed of answer | First byte in about 0.1 to 0.2 seconds from this computer. HTTP/2, and HTTP/3 is offered. |
| Compression | Home page 18.4 KB, sent as 6.3 KB. CSS 51.5 KB, sent as 14.6 KB. JS 28.5 KB, sent as 11.3 KB. |
| First load on a phone | About 138 KB: page, CSS, JS, one font (73 KB) and the first picture (33 KB). Light. |
| Pictures | WebP, sized for the screen, width and height set, later ones load lazily, the first has high priority. |
| Canonical, language, mobile | Canonical on each public page. `lang="en-IN"`. Viewport set. |
| App | `app.rolish.in` sends noindex while the invite lock is on. Private pitch links always send noindex. |

### What to fix

Ordered by how much it matters.

| # | Fact | Why it matters | Exact fix |
|---|---|---|---|
| 1 | Six pages are in the sitemap. None answers something a stranger would type. [V] | Only a person who already knows the name can find us. | Build section 5. This is the real fault; the rest is tidying. |
| 2 | `/privacy.html` gives 404. No contact address, no About page and no person is named anywhere. [V] | Google calls trust the most important part of E-E-A-T and asks for clear authors and an About page [V]. It is also what makes a bold site feel like a scam [J]. | Publish `/about/`, `/contact/` and `/privacy/`, linked in the footer. Needs the founder. |
| 3 | Titles are slogans: "Rolish · Stop applying. Start pitching.", "Rolish pricing". [V] | They hold no words people search for, and do not say what Rolish is. | See the table below. |
| 4 | No structured data at all. [V] | Google cannot tie the name, logo and site together. "Rolish" is close to common words, so this helps. [J] | Add the Organization and WebSite block in 1.2 to the home page. Breadcrumbs and Article on new pages. |
| 5 | Menus link to `index.html`, which also answers 200. The canonical says `/`. [V] | Two addresses for one page. The canonical mostly solves it, but our own links should agree. | In `build.py` link to `/`. In Caddy: `redir /index.html / permanent`. |
| 6 | Every link and file path is relative (`site.css`, `img/...`). [V] | A page in a folder such as `/tools/x/` will load with no style and broken links. **This will bite the first build.** | Use paths from the root (`/site.css`). Do not use `<base href="/">`: it breaks `#section` links. |
| 7 | No `Cache-Control` on anything. Files have an ETag only. [V] | Repeat visits ask again for the font, CSS and pictures. | Fonts and pictures: `public, max-age=2592000`. CSS and JS: add `?v=<hash>` in the build, then `max-age=31536000, immutable`. Pages: `no-cache`. |
| 8 | The sitemap has no `lastmod`. `start.html` is listed. [V] | A true date helps re-crawling. The sign-in explainer is not a search page. | Add `lastmod` from the date the words last changed, never the build date. Drop `start.html`. |
| 9 | `insiders.html` is 122 words including menus, about something not open. [V] | Thin. A promise that is not open yet also costs trust. | Put `noindex` on it and drop it from the sitemap until sessions open. |
| 10 | One share picture for every page. It shows the slogan. [V] | On WhatsApp and LinkedIn every link looks the same. | One simple picture per tool or guide: page name on a plain ground. Set `og:type` to `article` on guides. |
| 11 | Favicons are SVG, 32 px and a 180 px touch icon. [V] | Google's list of formats has no SVG, and it recommends larger than 48 px [V]. | Add a 96 px PNG and `/favicon.ico`. |
| 12 | The 404 answer lacks the security headers the other pages have. [V] | Small. Not a ranking matter. | Repeat the `header` block inside `handle_errors`. |
| 13 | `/hiring` gives 404; only `/hiring.html` works. [V] | People type the short form. | `redir /hiring /hiring.html permanent`, and the same for the others. Do not rename live pages now. |

**New titles for the pages we have**

| Page | Title | Description |
|---|---|---|
| Home | `Rolish: find jobs in India and pitch the hiring manager` | Rolish finds roles that fit you, helps you write one honest idea for each team, and sends it from your own Gmail after you approve it. In private testing. |
| Hiring | `Hire from ideas, not a pile of resumes \| Rolish` | Post a role. Candidates reply with a short email and a one-page idea for the work, so you see how they think before the first call. |
| How we work | `How Rolish works: what it does and what it never does` | Email goes out only after you approve it, from your own Gmail. Claims are traced to your profile. Your pay is never shown to a hiring team. |
| Pricing | `Rolish pricing: free during private testing` | Rolish is free for candidates and hiring teams during private testing. There are no paid plans today. |

### 1.1 Speed numbers we do not have

Google's targets: main content shown in 2.5 seconds, response to a tap in 200 milliseconds, layout shift under 0.1, each
for three out of four visits [V]. I did not run a browser speed test, and Google's real-user figures need more visits than
we have. Before release, run Lighthouse on a slow phone setting for the home page and one tool. **Budget [J]:** a guide
stays under 150 KB on first load, a tool under 200 KB. The PDF reader for the resume checker loads only when a file is chosen.

### 1.2 Structured data: what applies and what does not

| Type | Status in Google Search | Use on rolish.in |
|---|---|---|
| Organization | Listed [V] | Yes, home page. No address, founding date or legal name until they are true. |
| WebSite | Used for the site name [J, from general knowledge; confirm in Google's site name page] | Yes, home page. |
| BreadcrumbList | Listed [V] | Yes, every page below the home page. |
| Article | Listed [V] | Yes, on guides. Real author, real dates. |
| ProfilePage | Listed [V] | Optional, on `/about/` once a person is named. |
| WebApplication (a kind of SoftwareApplication) | Listed, but needs a rating or a review to show [V] | We have neither and must not invent them. Harmless without, but it earns no stars. Use it only as a plain description. |
| FAQPage | **Gone.** Stopped showing from 7 May 2026; the document was removed on 15 June 2026 [V] | Do not add. Questions on the page are fine for readers. |
| HowTo | Not in the current list [V] | Do not add. |
| Estimated salary, course info, learning video, practice problems | Retired in 2025 and January 2026 [V] | Do not add. |
| JobPosting | Listed [V] | Not now. Only for one job per page, open to read without login, taken down when it closes. Failing to remove expired jobs can bring a manual action [V]. Later, for roles that hiring teams post with us. |
| Review, AggregateRating | Listed [V] | Never, until there are real reviews. |

```html
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
 {"@type":"Organization","@id":"https://rolish.in/#org","name":"Rolish","url":"https://rolish.in/",
  "logo":"https://rolish.in/img/icon-180.png",
  "description":"A job-hunting platform for people looking for work in India."},
 {"@type":"WebSite","@id":"https://rolish.in/#site","name":"Rolish","url":"https://rolish.in/",
  "inLanguage":"en-IN","publisher":{"@id":"https://rolish.in/#org"}}]}
</script>
```

Add `sameAs` only when a real LinkedIn page exists. The site is written to pass a strict policy with no inline scripts.
No such policy is sent on rolish.in today; if one is added, test that this data block still passes.

### 1.3 Language

One language needs no hreflang. Google does not use `lang` or hreflang to detect language [V]. If Hindi pages come, each
pair must list itself and the other (`en-IN`, `hi-IN`), and the Hindi page must be written, not machine translated.

### 1.4 Index status

A `site:rolish.in` search returned nothing from our domain [V]. That tool may not support the operator, so this proves
nothing. Search Console is the only real answer.

### 1.5 AI answer engines

- **Google:** no special file, markup or writing style is needed. A page must be indexed and able to show a snippet. Google
  says `llms.txt` neither helps nor hurts [V]. Sites are included in AI features by default; the switch is in Search
  Console under Settings, "Search generative AI" [V]. **Leave it on.**
- **ChatGPT:** `OAI-SearchBot` decides whether a site can show in ChatGPT search. `GPTBot` is for training only [V]. Our
  robots file allows all. Keep it.
- **`llms.txt`:** Ahrefs checked 137,210 domains in May 2026. Of the files found, 97% had no request that month [V]. A
  separate study of about 300,000 domains found no clear link with being cited [S]. **Skip it.**
- **The opening:** Naukri and Internshala disallow GPTBot, OAI-SearchBot and PerplexityBot. AmbitionBox and Glassdoor name
  several AI crawlers in theirs too [V]. Their pages are less able to be the cited source, so a small, exact page has a
  better chance there than in normal results [J].

---

## 2. What people search for

### How demand and difficulty were judged

- **Demand:** what Google's autocomplete offers in India for about 60 starting phrases [V]. If Google offers many exact
  variants, people type it. That shows interest, not size.
- **Difficulty [J]:** who came up. **Hard** = Naukri, Internshala, Indeed or big resume brands with a page built for the
  query. **Medium** = a mix of those and small sites. **Open** = mostly small tools, HR glossaries and forums.

### By intent

| Need | What Google offers [V] | Who shows up [V] | Difficulty |
|---|---|---|---|
| Resume format | "for freshers", "for freshers pdf download in word", "for job", "for teacher", "for freshers with no experience" | Naukri (several pages), Novoresume, Resume Genius, foundit, Template.net, WPS | Hard |
| Resume checker | "ats score", "free", "with job description", "resume score naukri" | Naukri (several), Novoresume, TripleTen, many small tools | Hard for the main words, open for "no upload" and "no score" |
| Resume maker | "free", "for fresher", "sarkari", "ai free" | Not checked in depth | Hard. Do not chase: our maker is behind an invite |
| In-hand salary | "for 12 lpa", "10 lpa", "35 lpa", "12 lpa in tcs" | Flexiple, Jupiter, Topmate, Taxguru, many small sites | Medium |
| Notice period | "calculator", "buyout", "waived off meaning", "in tcs", "kya hota hai" | Zoho, Keka, Weekday, Intervue, small tools | Open to medium |
| Last working day | "calculator", "message to team", "mail" | Small calculators | Open |
| Notice mail | "to hr", "to manager", "format", "subject" | Naukri, Internshala, Jobrise, forums | Medium |
| Mail to HR for a job | "with resume", "how to mail hr for job vacancy", "cold email to hr for internship", "subject line" | Masai School, Jobrise, GUVI, Indeed, G2 | Medium |
| Follow-up | "after interview to hr", "when you haven't heard back", "1 week", "2 weeks" | Coursera, Naukri, Apna, Michael Page | Medium |
| Referral | "on linkedin as a fresher", "message template" | Not checked in depth | Unknown |
| Current and expected CTC | "means", "meaning in hindi", "answer", "for fresher" | Naukri, Internshala, Hirist, GeeksforGeeks | Medium to hard |
| Career gap | "for women", "format", "sample", "objective" | Womensweb, Jobrise, Jobipo, StylingCV | Open to medium |
| Interview questions | "for data analyst", "for bpo", "product manager ... pdf" | Not checked in depth | Assume hard [J] |
| Full and final settlement | "law in india 2026", "time", "rules" | LiveLaw, Taxguru, Goodreturns, Angel One | Medium, and a money and law topic |
| EPF change | "epf 25000 limit effective date", "notification" | News sites and law firms | Hard for the news itself |

### By role

Google offers the same shape for each role: "resume for X", then "fresher", "with experience", "word format" [V]. It appears
for product manager, data analyst, software engineer, sales executive, marketing executive, customer support executive, HR,
accountant and operations executive. For customer support, Naukri has at least three separate pages [V]. For operations and
sales, an AI-written gallery (Goodspace) shows up beside Naukri [V], which suggests the bar is lower there [J].

### Hindi and Hinglish

People ask for meaning first: "notice period kya hota hai", "expected ctc ka matlab", "resume headline me kya likhe",
"resume kaise banaye mobile se", "interview kaise de" [V]. Small sites publish Hinglish pages at speed (Jobrise,
StylingCV) [V]. **Our choice [J]:** put a short Hinglish answer box on the English page now. Write full Hindi pages only
after Search Console shows such searches and a fluent person can write them.

### How the big sites win

Page counts are from public sitemaps read on 29 December 2026 [V]. "Partly read" means only some of the files were opened.

| Site | What brings the traffic | Size seen |
|---|---|---|
| Resume.io | Examples by job title, plus blog | 588 resume examples, 356 cover letters, 392 posts |
| Enhancv | Examples by job title, in many languages | 1,678 resume examples and more (partly read) |
| Novoresume | Blog, templates, a few tools, translated copies | 880 pages |
| Teal | Examples, "resume synonyms", career paths, job pages | 334 examples, 900 synonyms, 585,000 job pages (partly read) |
| Jobscan | Blog, examples, skills pages, templates | 902 pages |
| Careerflow | Examples and blog | 204 examples, 210 posts |
| Huntr | Blog | 260 pages, 217 of them posts |
| Simplify | Company and job pages | Over 100,000 (partly read) |
| Naukri, Instahyre, Cutshort | Job pages by skill and city. Cutshort also has 592 salary pages | Very large (partly read) |
| AmbitionBox, Glassdoor | Reviews and salaries written by users | Not counted |
| Internshala, Apna | Listings, plus a large career blog | Not counted |
| Zety | Did not open | Not checked |

### What is spam, and what got hit

- **Scaled content abuse:** many pages made mainly to rank, with little value, however they are made [V]. Google's AI guide
  repeats that a page for every variant of a query breaks this rule [V].
- **Doorway pages:** near-copies that funnel people to one place [V]. "In-hand salary for 11 LPA", "12 LPA" and so on as
  separate pages is close to this. We will use one page with one table.
- **Site reputation abuse:** outside content hosted on a strong site to borrow its ranking [V]. Never pay to be placed on
  a newspaper or college site this way.
- **Link spam:** paying, swapping goods for links, large link exchanges, widely spread footer links [V]. **Watch out:** a
  "Made with Rolish" link on every web resume is a widely distributed link. Mark it `nofollow`.
- **Back button hijacking** became a policy in April 2026 [V]. No exit traps.
- **March 2026 updates:** an analyst using Sistrix data reported that job aggregators, ZipRecruiter and Glassdoor among
  them, lost visibility while employer sites and specialist platforms gained [V, a news report; no sizes given, and a spam
  update overlapped]. A reason not to build a job-listing copy.
- **Claims with no source are normal in this niche.** One Indian guide says cold emails get 12 to 18% replies and that
  software rejects about 75% of applications, with no source [V]. Our own check found no method behind the 75% claim (see
  `11-resume-templates-and-review.md`). Saying so plainly is a real difference.

---

## 3. The strategy

**One line:** be the most exact and honest small site for a person in India who is changing jobs.

### 3.1 Pillars

| Pillar | Why us | Leads to |
|---|---|---|
| **A. Leaving and joining** (notice, last day, buyout, mails) | Weak tools rank. A date is something code gets right. | Finding the next role |
| **B. Pay in plain numbers** (in-hand, current and expected CTC) | Rules changed in 2025 and 2026. Careful pages stand out. | Pay research in Rolish |
| **C. Resumes that show proof** (checker, templates, freshers, gaps, roles) | Fourteen templates and a rule-based reviewer are being built already. | The Resume section |
| **D. Writing to a real person** (mail to HR, hiring manager, follow-up) | This is what the product does. | The pitch |

Interview preparation is a fifth pillar for later. It is crowded and needs real interview experience behind it.

### 3.2 Page map

New pages use folders (`/tools/name/`). Caddy serves `index.html` in a folder with no new setting.

| Address | Main search | Intent | Truly better because | Links to | Call to action |
|---|---|---|---|---|---|
| `/tools/` | free job search tools | Browse | Short list; each says what it does with your data | All tools | Open a tool |
| `/tools/notice-period-calculator/` | notice period calculator | Do | Shows both ways of counting, weekend and leave, gives the mail | Notice mail, in-hand, follow-up | Copy the mail |
| `/tools/in-hand-salary-calculator/` | in hand salary calculator | Do | New provident fund limit; three PF cases side by side; two offers compared | CTC answer, notice | Compare two offers |
| `/tools/resume-checker/` | resume checker free | Do | Runs in the browser, asks for the missing fact, gives no fake score | Templates, freshers, gap | Fix the first line |
| `/tools/follow-up-email/` | follow up email after interview | Do | Five questions, one short mail, no AI, dates worked out | HR mail, interview | Copy the mail |
| `/resume-templates/` | resume templates word free | Get a file | Direct Word and PDF files, no login; tested for reading by software | Each role page | Download |
| `/guides/resume-format-for-freshers/` | resume format for freshers | Learn and get a file | One full sample per situation, with the file | Checker, templates | Download |
| `/guides/mail-to-hr-for-job/` | mail to hr for job with resume | Copy | One mail for each case, marked up line by line | Follow-up, checker | Copy |
| `/guides/email-hiring-manager/` | how to cold email a hiring manager | Learn | A full worked idea, not only a mail | HR mail, home | See how a pitch looks |
| `/guides/notice-period-mail/` | notice period mail to hr | Copy | Resign, early release, buyout, date confirmation in one place | Calculator | Copy |
| `/guides/resume-with-career-gap/` | resume for career gap | Learn | Uses a field study; exact lines for study, family, health, layoff | Checker, templates | Copy a line |
| `/guides/current-and-expected-ctc/` | expected ctc answer | Learn | Meaning, sum, answer and Hinglish box | In-hand | Work out your number |
| `/resume/sales-executive/`, `/resume/customer-support-executive/`, `/resume/product-manager/` | resume for (role) | Example | Weak line and strong line with the question that links them | Checker, templates | Download |

**Link rule:** each page links to its hub, two siblings and one tool, inside sentences. The home page links to `/tools/`
and to three tools. Add "Free tools" to the menu.

**Call to action rule:** the app is by invitation and the site collects nothing. So the main button is always the free
thing itself. At the end, one quiet line: "Rolish is in private testing. See how it works." No pop-ups, no countdown.

### 3.3 Free tools from code we already have

| Tool | What exists | Work left |
|---|---|---|
| Resume checker | Rules in TypeScript (`resumes/review/`, still being written on the `review` branch): figures, verbs, openings, skills, gaps. Mostly plain functions, one uses `zod` [V] | Bundle for the browser. Start with pasted text. PDF and Word reading second. Test that no request carries the text. |
| Template gallery | Fourteen templates on the `cv` branch, with PDF and Word output [V] | Make sample files once with an invented person and store them as static files. |
| In-hand salary | Nothing | New. About one small script. Test table in section 5. |
| Notice period | Nothing | New. Dates only. Handle month ends. |
| Follow-up mail | Rolish drafts these with AI inside the app [V] | New, with fixed sentences and no AI. |

Do not offer "resume maker free" until people can finish and download without an invitation.

### 3.4 Earning links without paying or spamming

1. **Tools worth citing.** Show the method and the sources on the page, so a blogger or HR writer can point to it.
2. **College placement cells.** Offer the fresher and campus files, free, with no logo or link asked for. A person sends
   each mail by hand. Ten careful mails, not a list.
3. **One honest study, later.** For example, "how many of N job posts we read showed the pay", from public postings, with the
   method and the raw count. Publish only when the number is real and the source terms allow it.
4. **Answer in public** where the founder already takes part. Say who you are. Link only when it is the answer.
5. **Founder's LinkedIn.** One tool or finding a week. These links rarely pass ranking value, but people see them [J].
6. **Correct others kindly.** Tell a site whose calculator still uses the ₹15,000 limit. Do not ask for a link.

### 3.5 Trust with one founder and no company

- Name the founder with a true, short background. Do not imply a team. If the founder has not hired people, do not say so.
- Say what is true: "Rolish is run by one person in India and is in private testing. It is not a registered company yet."
  Get the exact wording checked by a lawyer.
- Every guide shows: written by, last checked on, what changed, sources. Update the date only when something was checked.
- Say how it was made: "Drafted with AI help. Facts checked by (name) against the sources below." Only if that check
  happened. Google suggests this openness where a reader would wonder [V].
- Pay, tax and labour law are money topics where Google wants more proof of trust [V]. Link the official source, mark
  estimates as estimates, and ask an accountant to check the calculator. Name them only with their consent.
- Mark every sample person as invented.

### 3.6 Measurement

- **Google Search Console** as a domain property, through a DNS record at GoDaddy. Submit the sitemap. It also reports
  impressions from AI Overviews and AI Mode [S]. Add **Bing Webmaster Tools** too.
- **Visits:** count from the web server's own log, for `rolish.in` only, with the visitor's address removed. Caddy can delete
  a field with `request>remote_ip delete` [V]; delete `request>client_ip`, cookies and the referring address's query too.
  The app must stay unlogged because some of its addresses are secrets. `docs/SERVER.md` says no list of visitors is kept,
  so update it and the privacy page first.
- **If a screen is wanted:** GoatCounter. No cookies, about 3.5 KB, can be self-hosted, and it can read log files [V].
  Google Analytics is not worth the consent burden now [J].
- **Tool use:** an empty request such as `/count/notice-copy`, with no content from the form. Never send salary, dates or
  resume text.
- **Look weekly at:** pages indexed, searches with impressions, searches at positions 8 to 20, tool uses. Ignore domain scores.

### 3.7 Plan

**Days 1 to 30 (to 28 January 2027)**
- Technical fixes 3 to 13. About, contact and privacy when the founder has answered.
- Search Console, Bing, sitemap.
- Publish pages 1 to 7 of the first batch, two or three a week, each checked by a person.

**Days 31 to 60 (to 27 February)**
- Publish pages 8 to 14.
- **1 February is the usual Budget day.** Check that evening whether tax slabs change from April, and add a dated note to
  the salary page the same day.
- Read the first Search Console searches. Rewrite titles where impressions come without clicks. Ten placement cell mails.

**Days 61 to 90 (to 29 March)**
- Improve pages at positions 8 to 20 before writing new ones.
- Prepare the salary page for the tax year starting 1 April 2027.
- Choose the next five from real searches. Likely: full and final settlement in 2026, asking for a referral, resume headline
  for Naukri, operations and data analyst resumes.
- Decide on Hindi with data.

**Stop rule [J]:** if a page has almost no impressions after 90 days and is indexed, merge it into a stronger page or
rewrite it. Do not add ten more like it.

### 3.8 What not to do

- No page per salary, city, company or job title from a template.
- No fake score, "beat the ATS", "75% rejected", "6 seconds", reply rates, user counts, stars or logos.
- No bought links, link swaps, guest-post packages or paid directory lists.
- No copy of job listings to catch searches.
- No FAQ or HowTo markup, and no `llms.txt`.
- No company names in titles ("TCS notice period") unless we have a public source for that company's rule.
- No date changes to look fresh.
- No listing of web resumes by default. They stay noindex unless the owner chooses to be listed, as now [V]. Watch for
  spam once sign-up opens.
- No email wall in front of a file.

---

## 4. Rules for every new page

- **Head:** canonical, unique title under 60 characters, description under 155, own share picture, BreadcrumbList.
- **First screen:** H1, one sentence that answers, then the tool or file. No large photo above it.
- **Shape:** short answer, tool or sample, explanation, common mistakes, sources, "last checked".
- **Must work without JavaScript:** a tool page still shows its formula, a filled table and the mail text.
- **Look:** the calm version of the site. Dark text on white, one accent, no scroll effects. A calculator must feel like a
  form from a good bank.
- **Words:** plain English, "resume", rupees as ₹12,00,000 or ₹12 lakh.
- **Guides use this block**, with real values. Leave out `author` until the founder agrees to be named; never use a made-up one.

```json
{"@context":"https://schema.org","@graph":[
 {"@type":"Article","headline":"H1 here","datePublished":"2027-01-05","dateModified":"2027-01-05",
  "inLanguage":"en-IN","image":"https://rolish.in/img/og/page-name.png",
  "mainEntityOfPage":"https://rolish.in/guides/page-name/",
  "author":{"@type":"Person","name":"FOUNDER NAME","url":"https://rolish.in/about/"},
  "publisher":{"@id":"https://rolish.in/#org"}},
 {"@type":"BreadcrumbList","itemListElement":[
  {"@type":"ListItem","position":1,"name":"Guides","item":"https://rolish.in/guides/"},
  {"@type":"ListItem","position":2,"name":"Page name"}]}]}
```

**Tools use** BreadcrumbList plus a plain WebApplication: `name`, `url`, `applicationCategory: "BusinessApplication"`,
`operatingSystem: "Any"`, `offers: {price: 0, priceCurrency: "INR"}`. Expect no rich result from it.

---

## 5. The first batch

Fourteen pages, in build order. Also build two small hubs, `/tools/` and `/guides/`, as plain lists.
**Batch 0** comes alongside: About, Contact and Privacy.

The order weighs four things [J]: can a new site rank, does it match the product, can it be finished well, does it bring
the next page's reader.

### 1. Notice period calculator

- **Address:** `/tools/notice-period-calculator/`
- **Title:** `Notice Period Calculator India: Last Working Day | Rolish`
- **Description:** `Enter your resignation date and notice period to get your last working day, days left, earliest joining date and a rough buyout cost. Free, no login.`
- **H1:** Notice period calculator
- **Inputs:** resignation date; length (15, 30, 45, 60, 90 days, or 1, 2, 3 calendar months, or your own); "my company counts
  the day I resign as day 1" (off); leave days the company agreed to adjust; days you want bought out; monthly pay used for buyout.
- **Output:** last working day with weekday; the same date under the other way of counting; earliest joining date; days left;
  buyout estimate; a calendar file; a mail to confirm the date.
- **Outline:** the tool; how we count, with one example; days or months; weekend and holidays; leave; buyout; if the company
  disagrees; a short Hinglish box "Notice period kya hota hai"; sources.
- **Facts:**
  - Tools differ by one day because some count the resignation day [V, Weekday; S, others]. Show both.
  - Buyout estimate: monthly pay ÷ 30 × days not served. Some companies use basic, some gross [V, Weekday]. Label it a guess.
  - The contract decides. Buyout is usually the company's choice [V, Weekday].
  - Wages due on resignation are payable within two working days: Code on Wages 2019, section 17(2), in force 21 November 2025. One
    legal writer reads the two days as starting from the last working day, and lists gratuity and commission as outside
    it [V, LiveLaw]. Say "wages", not "full settlement".
- **Tests:** 5 January 2027 with 60 days gives Saturday 6 March, or Friday 5 March if day 1 counts. With 2 months it gives
  5 March. 31 December 2026 with 2 months gives 28 February 2027.
- **Schema:** WebApplication, BreadcrumbList.

### 2. In-hand salary calculator

- **Address:** `/tools/in-hand-salary-calculator/`
- **Title:** `In-Hand Salary Calculator India FY 2026-27 | Rolish`
- **Description:** `Turn CTC into monthly in-hand pay with FY 2026-27 tax slabs and the new ₹25,000 PF limit. Compare two offers side by side. Nothing you type is sent.`
- **H1:** In-hand salary calculator for 2026-27
- **Inputs:** yearly CTC; variable pay inside it; basic as a share (50% to start, can change); PF: on the ₹25,000 limit, on full
  basic, or none; gratuity inside CTC (yes or no); professional tax a year. A second column for another offer.
- **Output:** monthly in-hand without variable pay; variable pay shown apart; a line for every cut; the same offer under each PF choice.
- **Outline:** the tool; why in-hand is less than CTC ÷ 12; a table for 6, 8, 10, 12, 15, 20 and 25 lakh; what changed on
  17 September 2026; what the 50% wage rule does and does not say; questions to ask HR; what we leave out; sources.
- **Facts:**
  - New-regime slabs: nil to ₹4 lakh, then 5, 10, 15, 20 and 25% for each next ₹4 lakh, and 30% above ₹24 lakh. Rebate up to
    ₹60,000 when taxable income is not above ₹12 lakh. Cess 4%. Surcharge starts above ₹50 lakh [V, Income Tax Department page
    for income earned in 2025-26]. The slabs stay the same for 2026-27 [S, several news reports].
  - Standard deduction ₹75,000 in the new regime [S]. Just above ₹12 lakh, tax cannot be more than the income above ₹12 lakh [S].
  - The Income-tax Act 2025 applies from 1 April 2026. The rebate is now section 156 and the new regime section 202 [S].
    The department's own pages did not open for me: the builder should check them.
  - PF wage limit went from ₹15,000 to ₹25,000 a month on 17 September 2026 [V, All India Radio, SCC Online, Nishith Desai]. At
    12%, the capped share goes from ₹1,800 to ₹3,000. **Not everyone's PF changes.** People who already pay on full basic
    are a separate case.
  - 50% rule: if the excluded parts pass half of total pay, the extra is treated as wages. It does not force basic to be
    half of CTC [V, S.S. Rana]. Do not say "basic must be 50%".
  - Karnataka professional tax: ₹200 a month and ₹300 in February, from 1 April 2025 [V], for pay of ₹25,000 or more [S].
    Delhi, Haryana and Uttar Pradesh have none, and Odisha ended it from April 2026 [S]. Sources clash on other states, so
    **start with a plain box for the yearly amount** and add states only from their official pages.
  - Some calculators still explain PF with the ₹15,000 limit, and some do not state a limit. Topmate and Resumevera already
    use ₹25,000 [V]. So **do not claim to be the only one**. Our edge is showing the PF cases together and comparing two offers.
- **Test table (our own sums [J]).** Basic 50%, employer PF and gratuity (4.81% of basic) inside CTC, professional tax ₹2,500,
  no variable pay, new regime, full year at today's rules. In-hand a month:

| CTC | PF on ₹25,000 limit | PF on full basic |
|---|---|---|
| ₹6 lakh | ₹42,590 | ₹42,590 |
| ₹8 lakh | ₹58,856 | ₹56,856 |
| ₹10 lakh | ₹75,122 | ₹71,122 |
| ₹12 lakh | ₹91,388 | ₹85,388 |
| ₹15 lakh | ₹1,08,599 | ₹1,00,301 |
| ₹20 lakh | ₹1,41,876 | ₹1,29,332 |
| ₹25 lakh | ₹1,72,657 | ₹1,56,127 |

  Have an accountant check these before release. Label: "An estimate, not tax advice. Your payslip decides."
- **Schema:** WebApplication, BreadcrumbList.

### 3. Mail to HR for a job

- **Address:** `/guides/mail-to-hr-for-job/`
- **Title:** `Mail to HR for a Job: Format, Subject Lines, 6 Samples`
- **Description:** `Short mails you can copy: applying with a resume, asking about a vacancy, a fresher mail, a referral, an internship. With subject lines and what to change.`
- **H1:** Mail to HR for a job, with samples you can copy
- **Outline:** the shape in four lines (role, one proof, one question, contact); six samples (job with resume, vacancy, fresher,
  internship, someone gave me your name, reply when they ask for details); subject lines; one sample marked up; what to
  leave out; finding the right person fairly; when to follow up; a mail sent to many people at once, and why not.
- **Facts:** we know of no sound reply-rate figure for India, and say so. Masai School says the same [V]. A personal Gmail
  account stops at 500 mails a day [V]; nobody needs that many. All word limits are our advice, not data.
- **Better because:** no invented numbers, one mail for each real case, and each sample shows which words must change.
- **Schema:** Article, BreadcrumbList.

### 4. Follow-up email writer

- **Address:** `/tools/follow-up-email/`
- **Title:** `Follow-Up Email After Interview: Free Writer | Rolish`
- **Description:** `Answer five short questions and get a polite follow-up email after an interview, an application or a promised date. No AI, no login, nothing is sent.`
- **H1:** Write a follow-up email
- **Inputs:** what happened (interviewed, applied, HR gave a date that passed, offer promised, no reply to first follow-up);
  names; role; date; one thing you talked about; do you hold another offer with a deadline.
- **Output:** subject and mail under 90 words; a suggested sending day; copy; open in your own mail app.
- **Outline:** the writer; five finished samples as plain text; how long to wait; when to stop; mistakes; sources.
- **Facts:** guides differ on the wait, mostly 5 to 7 days for the first and about a week more for the second [S: Naukri,
  Jobrise, FactoHR]. Call it custom, not a rule. If HR gave a date, wait until one working day after it [J].
- **Care:** never offer a line that claims another offer unless the person says there is one.
- **Schema:** WebApplication, BreadcrumbList.

### 5. Resume checker

- **Address:** `/tools/resume-checker/`
- **Title:** `Free Resume Checker: No Upload, No Login | Rolish`
- **Description:** `Paste your resume and see which lines need a number, a clearer verb or a date. It runs in your browser, so your resume never leaves your device. No score.`
- **H1:** Resume checker that asks the right question
- **Works like this:** paste text; see at most five points first; each shows one line, one question and a blank to fill; copy
  the fixed text. A sample resume button for people who only want to look.
- **Start with checks** 1, 2, 5, 6, 10, 12, 14, 16, 21, 22, 27 and 28 of `11-resume-templates-and-review.md`. All can run as rules.
- **Outline:** the tool; what it checks, all listed; why there is no score; what software does with a resume; what it cannot
  see (looks, truth, fit); how to test that nothing is sent (open the network panel or go offline); sources.
- **Facts:** no published proof was found that a resume score predicts interviews, and "75% rejected by ATS" has no known
  method (see document 11). Rivals ask for a file; Novoresume shows a score out of 100 and asks for an email for the full
  report [V]. Others also say they run in the browser [S], so do not say "the only one".
- **Must be true before release:** no request leaves the page after pasting, nothing is stored, no analytics on the text.
  Add an automatic test for it.
- **Schema:** WebApplication, BreadcrumbList.

### 6. Resume templates

- **Address:** `/resume-templates/`
- **Title:** `Free Resume Templates for India: Word and PDF | Rolish`
- **Description:** `Fourteen plain resume templates by role and stage. Download Word or PDF with no login or watermark. Each one was read back by software to check the order.`
- **H1:** Resume templates you can download free
- **Outline:** pick by situation (first job, campus, sales, product, engineering, consulting, leader, changing field); the
  fourteen with a real preview, who it suits and who should skip it; the safest choice if unsure; Word or PDF; photo and
  personal details; how we tested them; sources.
- **Facts from document 11:** one column is safest; some systems trip on columns, tables and headers; no photo, birth date or
  ID numbers; a placement cell's own format wins.
- **Before release:** the read-back line in the description must be true. If the test has not been run, cut the sentence.
- **Pictures:** WebP previews with useful alt text, for example "First job resume template, education at the top".
- **Schema:** BreadcrumbList. No ratings, no Product.

### 7. Resume format for freshers

- **Address:** `/guides/resume-format-for-freshers/`
- **Title:** `Resume Format for Freshers: Word and PDF Samples | Rolish`
- **Description:** `Three full fresher resumes: engineering, B.Com and no experience at all. See what goes first, what to write without a job, and download in Word or PDF.`
- **H1:** Resume format for freshers, with three full samples
- **Outline:** the order in one picture; sample 1 engineering with projects; sample 2 B.Com for an accounts or support job;
  sample 3 no internship and no projects; how to write a project line; marks: when and how; summary or objective; campus
  or off campus; ten-point check; Hinglish box "Fresher resume kaise banaye".
- **Facts from document 11:** education first for new graduates; one page; IIT Madras wants exact marks, never rounded, and no
  contact lines, while IIT Kanpur wants them. So the placement cell decides.
- **Honest note:** the main search is hard. Aim for "with no experience", "in word" and "b.com" first.
- **Schema:** Article, BreadcrumbList.

### 8. Notice period and resignation mails

- **Address:** `/guides/notice-period-mail/`
- **Title:** `Notice Period Mail to HR and Manager: 6 Formats | Rolish`
- **Description:** `Copy a clear mail to resign, confirm your last working day, ask for early release, ask for a buyout, or follow up on your relieving letter and dues.`
- **H1:** Notice period mails to HR and your manager
- **Outline:** which mail do you need; six mails (resignation, confirming the last day, early release, buyout, relieving
  letter, pending dues); what to settle by talking first; keep everything in writing; do not fix a joining date before
  the release is confirmed; Hinglish box.
- **Facts:** as page 1. No general law sets the buyout; the contract does [S, Pazcare and Internshala]. Not legal advice.
- **Schema:** Article, BreadcrumbList.

### 9. How to email a hiring manager

- **Address:** `/guides/email-hiring-manager/`
- **Title:** `How to Cold Email a Hiring Manager, With a Full Example`
- **Description:** `Pick one problem the team has, bring one idea and one proof from your work, and ask one easy question. A full worked example with every line explained.`
- **H1:** How to email a hiring manager when you do not know them
- **Outline:** hiring manager or recruiter; find a problem from public facts; test the idea; the mail; the one-page idea;
  the example marked up; three weak mails repaired; when not to write; follow up once or twice, then stop.
- **Facts:** the example company and people are invented, and the page says so. No reply rates.
- **Call to action:** "See how Rolish helps you write this", to the home page. The one page where the product is the point.
- **Schema:** Article, BreadcrumbList.

### 10. Resume with a career gap

- **Address:** `/guides/resume-with-career-gap/`
- **Title:** `Resume With a Career Gap: Format and Lines to Copy`
- **Description:** `How to show a break for family, health, study, layoff or exams on your resume, with exact lines to copy, two full samples and what to say in the interview.`
- **H1:** How to write a resume with a career gap
- **Outline:** short answer: name it in one line, do not hide it; lines for each reason; sample 1 a return after childcare;
  sample 2 exam years; why "skills only" often backfires; the interview answer in three sentences; what you need not share.
- **Facts from document 11:** a UK study of 9,022 applications found that writing years of experience instead of dates raised
  callbacks by about 5 points against a visible gap. UK only, and the letter changed too. Many Indian employers check
  dates, so show both the length and the dates [J].
- **Care:** never advise a false date. Health details are private: "a personal break" is enough.
- **Schema:** Article, BreadcrumbList.

### 11. Current and expected CTC

- **Address:** `/guides/current-and-expected-ctc/`
- **Title:** `Current CTC and Expected CTC: Meaning and Best Answers`
- **Description:** `What CTC, in-hand and expected CTC mean, how to work out a fair number, and short answers for freshers, a big jump, a low current salary or an HR form.`
- **H1:** Current CTC and expected CTC: what to say
- **Outline:** meaning in two lines; Hinglish box "Expected CTC ka matlab"; CTC against in-hand with one sum; how to choose a
  number; six answers; filling the box in a form; fixed and variable; when they push; never state a false figure, since
  payslips are often asked for [J].
- **Facts:** in-hand figures only from our own calculator. No salary "averages".
- **Schema:** Article, BreadcrumbList.

### 12. Resume for a sales executive

- **Address:** `/resume/sales-executive/`
- **Title:** `Sales Executive Resume: Sample, Word File and Lines | Rolish`
- **Description:** `A full sales executive resume for India, in Word and PDF, with a fresher version. See how to show target, achievement, territory and deal size.`
- **H1:** Sales executive resume, with a sample you can edit
- **Outline:** full sample; fresher sample; the "target and achieved" line; ten weak lines and the question that fixes each;
  if you missed the target; if figures are private, use percent; field sales, inside sales and business development; tools.
- **Facts from document 11:** target and result, deal size, sales cycle, territory and rank are what to show. This is our
  judgement plus general career-office advice; say so.
- **Schema:** Article, BreadcrumbList.

### 13. Resume for a customer support executive

- **Address:** `/resume/customer-support-executive/`
- **Title:** `Customer Support Executive Resume: Fresher and Experienced`
- **Description:** `Two full customer support resumes for India, fresher and experienced, in Word and PDF. For voice, chat and email roles, with lines to fill in yourself.`
- **H1:** Customer support executive resume, fresher and experienced
- **Outline:** fresher sample; experienced sample; what to show (contacts a day, first-contact resolution, satisfaction score,
  quality score, languages, shifts); lines to fill in; shop, front desk or volunteer work as proof; voice or chat; photo: no.
- **Facts:** show blanks, never "good" benchmark numbers. Languages belong near the top [J].
- **Schema:** Article, BreadcrumbList.

### 14. Resume for a product manager

- **Address:** `/resume/product-manager/`
- **Title:** `Product Manager Resume: Full Sample With Notes | Rolish`
- **Description:** `A full product manager resume with a note on every section: the outcome of each launch, the decision you made, and the proof. Word and PDF, no login.`
- **H1:** Product manager resume, explained line by line
- **Outline:** full sample; summary with domain and stage; launch lines: what changed, for whom, by how much, your decision;
  moving in from engineering, analysis or support; associate version; links worth adding; eight repaired lines.
- **Facts from document 11:** hiring readers look at results over duties. Much product advice comes from vendor blogs.
- **Schema:** Article, BreadcrumbList.

### Check before each page goes live

- [ ] A person read every word and tried the tool on a phone.
- [ ] Each fact has a source on the page. Each sample person is marked as invented.
- [ ] Works with JavaScript off, as section 4 says.
- [ ] Links from two older pages. In the sitemap. Tested in Google's Rich Results Test.
- [ ] No sentence promises something Rolish does not do today.

---

## 6. What only the founder can do

1. Agree to be named, with a short true background, and choose a public contact address.
2. Approve the privacy page, with a lawyer. Testers already connect Gmail while no privacy page is live.
3. Add the Search Console DNS record at GoDaddy, and make the Bing account.
4. Find an accountant to check the salary calculator.
5. Decide whether visits may be counted without addresses, since our documents say no visitor list is kept.
6. Give a first-hand view for pages 9 and 14, if there is real experience behind it. That is the one thing rivals cannot copy.
7. Send the placement cell mails, and create a LinkedIn page for Rolish.

---

## Sources

**Google and web standards [V]**
- [Search updates log](https://developers.google.com/search/updates)
- [Structured data list](https://developers.google.com/search/docs/appearance/structured-data/search-gallery)
- [Software app markup](https://developers.google.com/search/docs/appearance/structured-data/software-app)
- [Job posting markup](https://developers.google.com/search/docs/appearance/structured-data/job-posting)
- [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- [Helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)
- [AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [AI features control](https://support.google.com/webmasters/answer/16908024?hl=en)
- [Language versions](https://developers.google.com/search/docs/specialty/international/localized-versions)
- [Favicons](https://developers.google.com/search/docs/appearance/favicon-in-search)
- [Core Web Vitals](https://web.dev/articles/vitals)
- [Gmail sending limit](https://support.google.com/mail/answer/22839?hl=en)

**AI crawlers and updates**
- [OpenAI crawlers](https://developers.openai.com/api/docs/bots) [V]
- [Ahrefs study of llms.txt](https://ahrefs.com/blog/llmstxt-study/) [V]
- [Optimizely on llms.txt, a round-up of other studies](https://www.optimizely.com/field-notes/articles/does-llms-txt-work/) [S]
- [Search Console AI reports](https://searchengineland.com/google-search-console-ai-performance-reports-and-search-generative-ai-control-rolling-out-globally-486269) [S]
- [March 2026 core update and aggregators](https://ppc.land/march-2026-google-core-update-hit-aggregators-harder-than-december/) [V]
- Robots files: [Naukri](https://www.naukri.com/robots.txt), [Internshala](https://internshala.com/robots.txt), [AmbitionBox](https://www.ambitionbox.com/robots.txt), [Glassdoor](https://www.glassdoor.co.in/robots.txt) [V]

**Tax, provident fund and labour law**
- [Income Tax Department: slabs for income of 2025-26](https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1) [V]
- [Budget 2026 keeps slabs](https://www.bwlegalworld.com/article/budget-2026-keeps-income-tax-slabs-unchanged-for-fy-2026-27-591689) [S]
- [Moneylife on Budget 2026](https://www.moneylife.in/article/budget-202627-no-change-in-incometax-slabs-fm-offers-compliance-relief-for-individuals/79540.html) [S]
- [Section 156 rebate, Taxmann](https://www.taxmann.com/post/blog/rebate-under-section-87a-section-156) [S]
- [All India Radio: PF limit raised](https://newsonair.gov.in/govt-raises-epf-wage-ceiling-from-rs-15000-to-rs-25000-per-month/) [V]
- [SCC Online: notification](https://www.scconline.com/blog/post/2026/09/19/labour-ministry-notifies-25000-wage-ceiling-under-social-security-code/) [V]
- [Nishith Desai: effect on pay](https://www.nishithdesai.com/research-and-articles/hotline/hr-law-hotline/raising-the-epfo-bar-central-government-increases-the-wage-ceiling-to-inr-25000-15634) [V]
- [King Stubb and Kasiva: existing members](https://ksandk.com/labour-employment/epf-wage-ceiling-25000-employer-compliance/) [V]
- [S.S. Rana: 50% wage rule](https://ssrana.in/articles/understanding-the-50-wage-rule-under-the-code-on-wages-2019-a-cap-on-exclusions-not-a-ceiling-on-wages/) [V]
- [LiveLaw: two working days](https://www.livelaw.in/articles/two-working-days-code-wages-employee-final-settlement-552780) [V]
- [Karnataka professional tax, 2025 Act](https://taxguru.in/corporate-law/karnataka-tax-profession-trades-callings-employments-amendment-act2025.html) [V]
- [Professional tax by state, CalcGuru](https://calcguru.in/professional-tax-india-state-wise-guide-fy-2026-27/) [S]

**Pages we compete with**
- [Weekday notice calculator](https://www.weekday.works/notice-period-calculator) [V]
- [Flexiple in-hand calculator](https://flexiple.com/tools/in-hand-salary-calculator) [V], [Topmate](https://topmate.io/calculators/in-hand-salary-calculator) [V], [Resumevera](https://resumevera.com/in/ctc-calculator) [V], [Jupiter](https://jupiter.money/resources/salary-calculator/) [V], [aaptaxlaw.com, still on ₹15,000](https://www.aaptaxlaw.com/income-tax-act-2025/ctc-to-in-hand-salary-calculator-2026-27.html) [V]
- [Masai School on cold email](https://www.masaischool.com/resources/cold-email-to-recruiters-templates) [V], [Jobrise](https://jobrise.io/en/blog/cold-email-to-recruiter-india/) [V]
- [Novoresume checker](https://novoresume.com/ats-resume-checker) [V], [Goodspace example page](https://goodspace.ai/resume-examples/operations-executive) [V]
- [Naukri templates](https://www.naukri.com/career-advice/resume-templates-ffid) [S, refused to open]
- [Internshala on buyout](https://internshala.com/blog/employer-notice-period-buyout/) [S], [Pazcare on buyout](https://www.pazcare.com/blog/buy-out-notice-period) [S]
- [Naukri on follow-ups](https://www.naukri.com/blog/how-to-write-follow-up-email/) [S], [Internshala on current CTC](https://internshala.com/blog/how-to-answer-what-is-your-current-ctc/) [S]
- Sitemaps: [Resume.io](https://resume.io/sitemap.xml), [Novoresume](https://novoresume.com/sitemap.xml), [Enhancv](https://enhancv.com/sitemap.xml), [Teal](https://www.tealhq.com/sitemap-index.xml), [Jobscan](https://www.jobscan.co/sitemap_index.xml), [Huntr](https://huntr.co/sitemap.xml), [Simplify](https://simplify.jobs/sitemap.xml), [Careerflow](https://www.careerflow.ai/sitemap.xml), [Cutshort](https://cutshort.io/sitemap_salary.xml) [V]

**Measurement**
- [GoatCounter](https://www.goatcounter.com/) [V], [Caddy log filters](https://caddyserver.com/docs/caddyfile/directives/log) [V]
