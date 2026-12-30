# Applying on job portals in India: what each one allows

Read on 30 December 2026. The question: how can we help a person find matching jobs on Indian portals, make a resume for each, and apply there, without getting their accounts blocked?

This is a reading of public pages, not legal advice. Nobody signed in, submitted a form or ran a scraper for it.

**How sure each fact is**

- **[S]** read at the source: the portal's own page, or the maker's own page about its own tool.
- **[I]** the portal's own page would not open for us, and we saw its text only through a search engine. It may be old.
- **[2]** a secondary source: press, a rival, a seller.
- **[N]** not found, or the page refused to load.
- **[J]** our own judgement.

## The answer in short

1. **No portal in the list offers a route for a candidate's tool to send applications.** Every official apply route we found belongs to the employer or its hiring system.
2. **Indeed and LinkedIn forbid it in plain words.** Indeed names bots that apply. LinkedIn names extensions and AI agents that automate. Cutshort forbids any automated process.
3. **Naukri is the unclear one.** Its terms bar crawling and scraping. We found no rule about filling a form and no report of a jobseeker blocked for it. We could not open the full terms, so this is not permission.
4. **Company career pages are the safe place to help.** Greenhouse, Lever and Ashby publish their jobs openly, and no job portal account is at stake there.
5. **So:** we find the job, make the resume and prepare the answers. The person presses submit. On company pages we can fill the form for them to check. On portals we open the job and offer copy buttons.

## Table by portal

"Fill" means our extension writes into the form in the person's own browser, and they press submit. "Submit" means a tool sends it.

### Portals

| Portal | Can we read its jobs? | Fill the form in their browser? | Submit for them? | Risk to the candidate |
| --- | --- | --- | --- | --- |
| **Naukri** | Not directly. Through a licensed supplier | Unclear. Not in the first version | No. It sells its own agent for this | Middle: the account matters most in India, and the penalty is unknown |
| **LinkedIn** | No. Through a supplier only | No. Its help page covers extensions | No | High: restriction is written down and used |
| **Indeed India** | Not directly. Supplier, or its own app inside ChatGPT and Claude | No. Automating Indeed Apply is barred | No | High: the guidelines say the account can be closed |
| **foundit** | Not without consent | Not addressed in what we read. No for now | No | Middle: it can stop access for crawling or misuse |
| **Shine** | Only what robots.txt permits, or with written consent | Not addressed. No for now | No: account sharing is barred too | Middle: suspension is named |
| **TimesJobs** | Unknown: terms did not show | Unknown. No for now | No | Unknown |
| **Instahyre** | No: crawling and scraping barred [I] | Unknown. No for now | No | Middle: accounts can be deleted for breaking the terms [I] |
| **Cutshort** | No. Its API is for hiring customers | No: any automated process is barred | No | High: scraping leads to permanent suspension |
| **Hirist, IIMJobs** | No. Same owner as Naukri, same style of terms | Not addressed. No for now | No | Middle: access can be stopped |
| **Apna** | No: robots, spiders and automated devices barred | Not addressed. No for now | No | Middle |
| **WorkIndia** | Unknown: site refused to load | Unknown. No for now | No | Unknown |
| **Internshala** | No: automated and even manual extraction barred | Not addressed. No for now | No: registering for another person is barred | Middle: it may close an account with or without reason |
| **Wellfound** | No: harvesting barred | Not clearly barred at human speed. Not first | No | Middle |
| **Glassdoor India** | No [2] | No: treat like Indeed, its owner | No | Middle to high |
| **National Career Service** | By agreement with the ministry | No rule found | No route found | Low, but nothing is confirmed |

### Company career pages

| System | Can we read its jobs? | Fill the form in their browser? | Submit for them? | Risk to the candidate |
| --- | --- | --- | --- | --- |
| **Greenhouse** | Yes, open. **We do already** | Yes, first version | Only with the employer's key | Low |
| **Lever** | Yes, open. **We do already** | Yes, first version | Only with the employer's key | Low |
| **Ashby** | Yes, open. **We do already** | Yes, first version, with care: it checks for bots | Only with the employer's key | Low if a person submits |
| **Workable** | Yes, a public list for each company | Second | Only with the employer's token | Low, but tool-sent applications get a label |
| **SmartRecruiters** | Yes, public postings for each company | Second | Customers and approved partners | Low |
| **Workday** | No official open feed found | Later: long forms, often an account for each company | No route found for us | Low to middle |
| **Darwinbox** | No official open feed found | Later | No route found | Not known |
| **Keka** | Career pages are open to robots. Feed is not documented | Later | No route found | Low |
| **Zoho Recruit** | Career pages are open to robots. API belongs to the employer | Later | No route found for us | Low |

"Low" is our judgement. No portal account is involved, but an employer can still set aside an application that looks automatic.

## Evidence: portals

### Naukri

- The [terms](https://www.naukri.com/termsconditions) list crawling or scraping by automated means as not allowed. **[I]** The page refused every attempt to open it, so we have no clause number and cannot say what else is in it.
- Its Gulf sister site names browser extensions in the same kind of rule. That is [another site](https://naukrigulf.com/terms-and-conditions) with its own terms. **[I]**
- Limits: 50 applications a day, in the [older FAQ](https://www.naukri.com/faq/job-seeker-apply). [Another copy](https://company.naukri.com/landing-page/naukri_faq/new/job_seeker/apply.html) adds 150 a month. We do not know which is current. **[I]**
- Where people apply: both. A job marked "Apply on company website" cannot be applied to with a Naukri profile. **[I]**
- Naukri sells its own agent, [Neo](https://www.naukri.com/naukri360/neo-auto-apply-job-agent), in Naukri 360 Pro. It matches, adapts the resume and applies on Naukri in the background. **[I]** Price not confirmed. **[N]**
- Reading jobs: no public feed for others found. The known feed is for employers posting into Naukri; see the [earlier note](../../research_notes/Outreach%20automation%20and%20marketplace%20scope/job_data_sourcing_options.md).
- There is a [ChatGPT app](https://chatgpt.com/plugins/plugin_asdk_app_6960e27ea6488191898f73e8b20a30d7) whose consent text names Naukri. **[I]** The listing did not load for us, so we do not know what it can do.
- Enforcement: we found no report of a jobseeker blocked for a tool. **[N]** One [open-source script](https://github.com/lordzohar/Naukri-autoapply-bot) warns its users that it may happen. **[2]** Naukri did take an aggregator to court in 2005; see the earlier note.

### LinkedIn

- [User Agreement](https://www.linkedin.com/legal/user-agreement), section 8.2, in force since 3 November 2025: no software, including browser add-ons, to copy the service, and no bots or unapproved automated access. **[S]**
- [Help page on banned software](https://www.linkedin.com/help/linkedin/answer/a1341387): covers extensions and AI agents that copy data, change the page or automate activity. It also covers acting through a person's own use of the tool. So "they press the button" is no defence here. **[S]**
- [Help page on automated activity](https://www.linkedin.com/help/linkedin/answer/90586): an account can be restricted, and comes back at a stated time once the tool is off. **[S]** So enforcement is real. How often it happens is not published.
- Official routes: the [Job Posting API](https://learn.microsoft.com/en-us/linkedin/talent/job-postings/api/overview) takes no new partners and points to [Apply Connect](https://learn.microsoft.com/en-us/linkedin/talent/apply-connect/apply-connect-overview). That one serves hiring systems and their customers. Neither lets a candidate's tool read jobs or apply. **[S]**
- Where people apply: both, by Easy Apply or on the company's site. **[S]** The Apply Connect page describes both.

### Indeed India

- [Terms](https://in.indeed.com/legal), Job Seeker part, paragraph "Limits", updated 29 September 2026: Indeed may cap daily applications, and nobody may automate Indeed Apply outside its own vendors and tools. **[S]**
- [Jobseeker guidelines](https://in.indeed.com/help/job-seekers/articles/360028540531-indeed-jobseeker-guidelines) say: "Do not use third-party bots or other automated tools to apply for jobs." Breaking them can close the account. **[S]**
- [robots.txt](https://in.indeed.com/robots.txt) shuts robots out of job, apply and API paths. **[S]**
- Official ways to read jobs, both for the person and not for us as a feed:
  - Indeed's [connector for Claude](https://claude.com/marketplace/connectors/indeed) searches jobs and returns links. It needs a sign-in. **[S]** The [developer page](https://docs.indeed.com/mcp) says Claude only **[I]**; it refused to open for us.
  - Its ChatGPT app came to India on 30 April 2026. Applying still happens on Indeed. **[2]** [Indian Television](https://indiantelevision.com/mam/indeed-expands-chatgpt-job-search-app-to-india-and-50-plus-countries/)
- Indeed tried its own fully automatic "Apply for Me" in July 2026 and paused it on 4 August after employers objected. **[2]** [Resume Hog](https://resumehog.com/blog/posts/tool-review-why-indeed-paused-its-ai-auto-apply-feature.html)
- Where people apply: both. The terms cover Indeed Apply and leaving for another site. **[S]**

### foundit

- [Terms](https://www.foundit.in/info/terms-of-use), part "Use to be in conformity with the purpose", updated November 2023: no sharing of passwords. Copying or crawling for anything but a genuine purpose lets it stop access and claim damages. **[S]**
- [robots.txt](https://www.foundit.in/robots.txt) closes its inner API paths and the jobseeker pages, and publishes a list of today's jobs for search engines. **[S]** That list is not a licence to republish. **[J]**
- No API, feed or partner route for a candidate's tool found. **[N]**

### Shine

- [Terms](https://www.shine.com/termsandconditions), "Automated access and circumvention" and "Data-use limits": no robots, page scraping or similar tools except as robots.txt permits or with written consent. No account sharing. Suspension and legal action are named. **[S]**
- [robots.txt](https://www.shine.com/robots.txt) blocks the API paths and names Scrapy as shut out. **[S]**
- No open route found. **[N]**

### TimesJobs

- The [terms page](https://www.timesjobs.com/Terms) opened without its text. Rules unknown. **[N]**
- [robots.txt](https://www.timesjobs.com/robots.txt) allows most pages. **[S]** That alone is not permission.

### Instahyre

- [Terms](https://www.instahyre.com/terms/), "Rules and Conduct": no automated crawling, no scraping or harvesting. **[I]** The page refused to open, and the copy may be years old.
- The [help centre](https://help.instahyre.com/en/article/frequently-asked-questions-17oiwjp/) says accounts that break the terms can be deleted. **[I]**
- No open route found. **[N]**

### Cutshort

- [Terms](https://cutshort.io/terms), "User shall not", updated 7 September 2026: no automated process to access or use the service, and no automated collection. Scraping leads to permanent suspension. **[S]**
- Its API and its connector for AI models exist, but only for a customer's own hiring, by approval. **[S]**
- [robots.txt](https://cutshort.io/robots.txt) closes the apply pages. **[S]**

### Hirist and IIMJobs

- Both belong to Info Edge, which owns Naukri. The [Hirist](https://www.hirist.com/terms) and [IIMJobs](https://www.iimjobs.com/terms) terms say technical means keep robots out and users must not get round them. No password sharing. Access can be stopped. **[S]**
- No open route found. **[N]**

### Apna and WorkIndia

- [Apna terms](https://apna.co/terms-and-conditions), list of things not allowed, updated 30 October 2026: no robot, spider or other automated device to watch or copy the platform, and no building of a database from it. **[S]**
- [WorkIndia terms](https://www.workindia.in/terms/) and its robots.txt refused to load. Rules unknown. **[N]**
- No open route found for either. **[N]**

### Internshala

- [Terms](https://internshala.com/terms/): no automated systems, scripts or manual work to extract content without written consent. No registering on behalf of somebody else without authority. It may close accounts with or without a reason. **[S]**
- [robots.txt](https://internshala.com/robots.txt) closes job details, search and application pages, and shuts out AI crawlers from most of the site. **[S]**

### Wellfound

- [Terms](https://wellfound.com/terms), "You agree that you will not", updated 5 June 2020: no harvesting, no competing use of content, and no automated system that loads the site more than a person could. **[S]** That last rule is about load, so filling one form is not clearly barred. The rule on competing use is a problem for copying jobs. **[J]**

### Glassdoor India

- The [terms](https://www.glassdoor.co.in/about/terms.htm) were revised on 30 June 2026 and name Indeed as the company behind the site. **[I]** The page refused to open. Older versions bar software agents and scraping without written permission. **[I]**
- Applying may lead to Indeed or the company's site. We did not confirm how. **[N]**

### National Career Service

- The [terms page](https://ncs.gov.in/terms&condition) is a general disclaimer. It has no rule about automated access. **[S]** Silence is not permission. **[J]**
- The ministry signed agreements with private portals and employers in September 2023 to share vacancies, and some connect by API. **[2]** [Ministry release](https://labour.gov.in/sites/default/files/pib1956744.pdf)
- We found no public API document and no statement of who qualifies. **[N]** Agreements we saw were with established organisations. An unregistered company should expect to wait. **[J]**

For Shine, foundit, Instahyre, Hirist, IIMJobs, Apna, WorkIndia, Internshala, Cutshort and Wellfound we did not find a page that says how often applying leaves the portal. **[N]**

## Evidence: company career pages

- **Greenhouse.** The [Job Board API](https://developers.greenhouse.io/job-board.html) needs no key to read jobs, and can return the questions of each form. Sending an application needs the employer's key. Greenhouse says that key must stay secret. **[S]**
- **Lever.** The [Postings API](https://github.com/lever/postings-api) is open to read. Sending needs a key made by the employer's own administrator. **[S]** Its [robots.txt](https://jobs.lever.co/robots.txt) allows search and reference use, not training of AI. **[S]**
- **Ashby.** The [job postings API](https://developers.ashbyhq.com/docs/public-job-posting-api) is open and gives the apply link. [Sending](https://developers.ashbyhq.com/reference/applicationformsubmit) needs a key with the right to write candidates in that employer's account; Ashby's docs name this call as the one for job boards. **[S]** Partners can ask for a [feed of their own](https://developers.ashbyhq.com/docs/dedicated-partner-job-feeds), which each employer must switch on. **[S]** Ashby [checks applications](https://www.ashbyhq.com/blog/recruiting/candidate-fraud) for bots and fake people; a recruiter decides. **[S]**
- **Workable.** There is a [public list of jobs](https://help.workable.com/hc/en-us/articles/115012771647-Using-the-Workable-API-to-create-a-careers-page) for each company. [Adding a candidate](https://workable.readme.io/reference/job-candidates-create) needs the employer's token. **[S]** Workable [detects tools that apply for people](https://help.workable.com/hc/en-us/articles/35293126257815-Managing-AI-assisted-and-automated-job-applications), labels the person "AI-assisted", and lets recruiters filter them out. One sign is a made-up email address. **[S]**
- **SmartRecruiters.** The [Posting API](https://developers.smartrecruiters.com/docs/posting-api) gives a company's public jobs. **[S]** The [Application API](https://developers.smartrecruiters.com/docs/application-api) lets customers and partners send applications from their own site. It needs a key or a customer's consent. **[S]** Of the systems here, only this one and Ashby write of a job board sending applications. We did not check whether an unregistered company is accepted. **[N]**
- **Workday.** Its [site terms](https://www.workday.com/en-us/legal/site-terms.html) bar scraping of Workday's own sites. We could not tell whether that reaches employers' career sites. **[S]** One [career site's robots.txt](https://workday.wd5.myworkdayjobs.com/robots.txt) allows job pages. **[S]** The feed that scrapers use is not documented by Workday as open. **[2]**
- **Keka.** [robots.txt](https://keka.keka.com/robots.txt) on a career site allows the careers pages and nothing else. **[S]** The feed behind them is known only from [scraper makers](https://apify.com/nexgenwatch/keka-jobs.md). **[2]**
- **Zoho Recruit.** [robots.txt](https://recruit.zoho.com/robots.txt) allows job, apply and feed pages. **[S]** Zoho sends jobs out to boards, and employers can ask for a [new board](https://help.zoho.com/portal/en/kb/recruit/talent-sourcing/job-boards/overview/articles/job-boards-integration) to be added. **[I]** That is a route worth asking about.
- **Darwinbox.** No public document on reading jobs or applying found. **[N]**

For Greenhouse, Lever, Ashby, SmartRecruiters, Keka and Zoho Recruit we found no rule addressed to candidates about form fillers. **[N]**

## How other tools do it

| Tool | Where it runs | Who submits | Known complaints |
| --- | --- | --- | --- |
| **Simplify Copilot** | Own browser, 100+ sites, mostly company systems. Free [S] | The person [S] | Small sample: refunds, connection to the profile [2] |
| **Simplify Autopilot** | Paid, for Workday, Greenhouse, Ashby, Workable, Recruitee, Rippling [S] | Simplify, with no last look [S] | It says runs can fail on missing answers or checks [S] |
| **Jobright** | Extension fills the form [S]. An agent exists, details not confirmed | The person, for autofill [S] | No solid source found |
| **LazyApply** | Chrome extension for job boards [S] | The tool [S] | [Trustpilot](https://www.trustpilot.com/review/lazyapply.com) 2.1 of 5, 110 reviews: wrong names, "yes" to visa questions, refund requests unanswered [S] |
| **LoopCV** | Extension, emails and form filling [S] | The tool, or after a check [S] | See the [earlier note](../../research_notes/India%20AI%20job%20hunt%20platform%20discovery/global_ai_job_hunt_tools.md) |
| **AIApply** | Auto Apply, paid by credits [2]. Where it runs is not confirmed | The tool [S] | See the earlier note |
| **Sonara** | Its site did not load | The tool, after the person picks jobs [2] | Closed in 2024, back under a new owner [2] |
| **Naukri Neo** | Inside Naukri [I] | Naukri [I] | No independent review found |
| **FastApply** (India) | Extension, or its own servers on paid plans. ₹599 a month [S] | Either, by mode [S] | No independent review found |
| **myjobb** (India) | Takes sign-in cookies from the browser and runs each morning. About 4,000 users [S] | The tool [S] | Two ratings only |
| **ApplyCove** (India) | Its servers, with the person's stored session. ₹349 to ₹1,299 a month [2] | The tool [2] | No independent review found |
| **SmartApplAI** (India) | Extension for LinkedIn, Naukri, Indeed, foundit. 379 users [S] | Automatic by its description [S] | 13 ratings, 4.4 of 5 |

Sources: [Simplify Copilot](https://simplify.jobs/copilot), [Autopilot](https://help.simplify.jobs/articles/1787280-apply-to-a-job-with-autopilot), [failed runs](https://help.simplify.jobs/articles/4455305-autopilot-credits-and-failed-applications), [Jobright](https://jobright.ai/tools/ai-job-apply), [LoopCV](https://www.loopcv.pro/), [AIApply](https://aiapply.co/), [FastApply on Naukri](https://blog.fastapply.co/naukri-auto-apply-2026), [FastApply on Indian tools](https://blog.fastapply.co/best-auto-apply-tools-india-2026), [myjobb in the store](https://chromewebstore.google.com/detail/myjobb-ai-auto-apply-to-j/aeoggmbongnapneiobbkonlicmfagpfg), [SmartApplAI in the store](https://chromewebstore.google.com/detail/smartapplai-auto-apply-jo/bmobpdmhnagmiifameomabplgjpliokf).

**What this shows**

- Simplify Copilot, where the person submits, has 4.8 of 5 in the Chrome store. LazyApply, which submits for them, has 3.4 there and 2.1 on Trustpilot. **[S]** Two tools are not proof, but it fits our choice.
- Simplify names company systems for filling. For LinkedIn and Indeed it describes comparing the job's keywords with the resume. **[S]**
- FastApply, which sells this, says most LinkedIn cases it hears of are [short pauses of Easy Apply](https://blog.fastapply.co/can-you-get-banned-for-auto-applying-on-linkedin-2026). It gives no count. **[2]** Its silence on Naukri bans proves nothing.

## Buying job data for India

Buying moves the collecting to the supplier. It does not remove every risk for the one who shows the data. The earlier note has the full comparison; this is what was read again today.

| Supplier | India | Public price | May we show the jobs? |
| --- | --- | --- | --- |
| **[TheirStack](https://theirstack.com/en/pricing)** | About 812,000 new in November 2026, mostly Indeed, Naukri and LinkedIn (its own count, earlier note) | $19 for 1,500 jobs, $45 for 5,000, $85 for 20,000, $225 for 100,000. 350 free a month to try [S] | Yes, on public pages too, by its [terms](https://theirstack.com/en/docs/legal/terms-and-conditions) 4.3 [S] |
| **[Fantastic.jobs](https://fantastic.jobs/api)** | 320,000+ career sites worldwide. India share not stated | From $45 a month; $95, $175, $250 and up [S] | Not confirmed [N] |
| **[Adzuna](https://developer.adzuna.com/docs/terms_of_service)** | Has an India site [2] | Free key to try. Price of a paid licence not public [N] | Free only on public pages, with its logo and links, at no charge to users. **Behind a sign-in it needs a paid licence** [S] |
| **[Careerjet](https://www.careerjet.co.in/partners/api)** | Has an India site [S] | No price found | A key for each publisher site. It wants the IP address of the person searching [S] |
| **Jooble** | See the earlier note | Not found | Page refused to load [N] |

The Adzuna rule corrects the earlier note, which called it free of conditions beyond attribution.

None of the suppliers' pages we read says whether a company must be registered. **[N]**

## Recommended method

### What we have already

- Jobs read from Greenhouse, Lever and Ashby for a chosen list of companies, with search, matching and mail about new ones (`app/src/modules/job-search`, `app/src/adapters/job-feed`).
- A side panel that saves a job from the page a person has open, on one press, on all these portals (`extension/panel`).
- Answers for forms, one copy button each, and the resume, in the same panel (`app/src/modules/panel/answers.ts`).
- A resume adapted to one job, as part of a pitch, and a record of what was applied to.

The side panel plan put form filling off, because a wrong answer sent in somebody's name is worse than a copied one. That reason still stands. It is why stage 2 is narrow.

### Stage 1: every job, ready to apply (first version)

One screen: **jobs that match, each with its resume and its answers ready.** For each job: "Get ready", then "Open and apply", then "I applied".

New work:

1. **More jobs.** Try the TheirStack free plan and the $45 pack on 20 real searches. Measure matches, dead links and repeats before paying more. Show facts, a short extract and a link to the original.
2. **More company pages.** Add Workable and SmartRecruiters to the reader we have. Add more Indian companies to the list.
3. **Company link first.** When a job is on a portal and on the company's own page, send the person to the company's page.
4. **A resume for the job in one press**, without the whole pitch. Make it only when the person picks the job, so that cost stays low.
5. **On portals: open, copy, attach, submit by hand.** Nothing is typed or pressed for them. Keep a daily count and show it for Naukri, where a limit exists.

This touches no portal account. It can ship without any partner.

### Stage 2: fill the form on company pages

The panel fills a form on **Greenhouse, Lever and Ashby** after a press, in the person's own browser.

- Fill only what the person confirmed: name, contact, links, notice period, resume.
- Leave blank, and mark, anything we do not know. Never guess visa, gender, disability, caste, criminal record or consent boxes. Pay only on a separate press.
- Show what was filled. The person reads it and presses submit. We never press it.
- Use the person's own email address, never one we made.
- Stop at a CAPTCHA and leave it to them.

New work: writing into a page is new. Today a test forbids it in the panel. That needs a decision, a new test and a new store text. Forms placed inside a company's own site may not be reachable at first. **[J]** Then add Workable and SmartRecruiters, and later Zoho Recruit, Keka and Workday.

### Stage 3: official routes

- Ask **SmartRecruiters** about its partner programme, and **Ashby** and **Zoho Recruit** about a feed. Employers who switch us on can receive applications directly.
- Employers who use us can give their own Greenhouse, Lever, Ashby or Workable key. Then an application the person approved can go straight in, properly.
- Ask **Naukri**, **foundit** and the **National Career Service** in writing: may a tool fill a form that the person submits? Expect this to need a registered company. **[J]**
- For people who use Claude or ChatGPT: they connect Indeed's own app for the search, and ours for the resume. Each stays inside its own rules.

### Only after a written yes

Filling forms on Naukri, foundit, Shine, Hirist, IIMJobs, Instahyre, Apna, Internshala or Wellfound.

### What we should not do

- Send applications to portals for people, from our servers or from their browser.
- Ask for portal passwords, or take or store sign-in cookies.
- Fill or press anything on LinkedIn, Indeed, Glassdoor or Cutshort.
- Run our own scraper on any portal, or get round a block or a CAPTCHA.
- Walk through job lists in the background in the extension.
- Promise "apply to 100 jobs". Limits, labels at the employer and bad answers all work against the person.
- Say a portal approves of us when it does not.

### What to tell people

"We get everything ready. You press submit, so it is always you who applies." It is true, and it is the reason their account stays safe with us.

### What to measure

- Jobs made ready, opened, and marked as applied.
- Minutes from "Get ready" to "I applied".
- Fields corrected after filling, by system. Above a small share, switch that system off.
- Replies for each application, against people who apply without us.

## What we could not check

- Naukri's full terms and Neo's page, Instahyre's, Glassdoor's and WorkIndia's terms: all refused to open. TimesJobs' terms opened with no text. **Somebody should read these six in a normal browser before stage 2.**
- Whether any Indian portal has blocked a jobseeker for a form filler. Three searches found no report. That is weak evidence.
- Where applying happens, for most of the smaller portals.
- Darwinbox, in every respect.
- Whether suppliers and partner programmes accept a company that is not registered.
- What the Naukri app in ChatGPT does.
- Where AIApply and Sonara run, and today's price of Naukri 360 Pro.
