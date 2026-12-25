# Technical feasibility of data and AI building blocks: India AI job-hunt automation platform (as of 25 Dec 2026)

Reading notes for the report writer:
- Every item under "Cited Findings" carries a URL. Items tagged **[search-summary]** came from a search-engine result summary that named that page; I did not open the page itself, so treat the figure as directional. Items tagged **[page read]** were fetched and read on 25 Dec 2026.
- Unsourced background knowledge is confined to "Gaps" and labelled as such.
- INR conversions use an **assumed** rate of ₹90 = US$1. I did not verify the December 2026 rate; rescale if needed.
- Feasibility verdict scale: easy / moderate / hard / blocked.

---

## 1. Resume / LinkedIn profile ingestion

### Takeaway
Resume upload parsed by an LLM is easy and costs well under ₹1 per parse; permitted LinkedIn import is limited to name/headline/photo/email via OpenID Connect, so the practical "connect LinkedIn" is "upload your LinkedIn PDF or data export". **Verdict: resume parsing = easy; rich LinkedIn import by API = blocked for Indian users (use PDF/export upload = easy).**

### Cited Findings
- Sign In with LinkedIn (OIDC) scopes are `openid`, `profile`, `email`; `profile` returns name, headline and photo, `email` returns the primary email. It gives "lite profile" only: no work history, education or skills. [search-summary] — [Microsoft Learn: Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- The older Sign In product (`r_liteprofile`, `r_emailaddress`) was deprecated on 1 Aug 2023. [search-summary] — [Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- LinkedIn's Member Data Portability API (third-party scope `r_dma_portability_3rd_party`, which does return full member data on consent) serves only members located in the EU/EEA and Switzerland; members elsewhere get errors when consenting to a third party's request. So it is unusable for India-based candidates. [search-summary] — [LinkedIn Help: Member portability APIs](https://www.linkedin.com/help/linkedin/answer/a6214075); scope description at [Microsoft Learn: Member Snapshot API](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/shared/member-snapshot-api)
- Dedicated parsers: Textkernel from $99/month and RChilli from $75/month are reported entry prices; no per-document price for Affinda was found. [search-summary] — [Pin: best resume parsing tools](https://www.pin.com/blog/best-resume-parsing-tools/)
- No independent, published accuracy benchmark exists for these parsers; all accuracy figures are vendor-reported. [search-summary] — [Pin: best resume parsing tools](https://www.pin.com/blog/best-resume-parsing-tools/)
- LLM token prices relevant to parsing [page read]: Claude Haiku 5.5 $0.10 in / $0.50 out per million tokens (prompts up to 100k tokens); Claude Sonnet 5.6 $2 / $10; Batch API is 50% off. — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- OpenAI small models [page read]: gpt-5.4-nano $0.20 / $1.25, gpt-5.4-mini $0.75 / $4.50 per million tokens. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

### Inferences
- LLM parse cost (my arithmetic, assumed sizes): a 2-page resume is roughly 2,000–4,000 input tokens plus about 1,500 output tokens of structured JSON. On Haiku 5.5 that is about $0.001 (under ₹0.10); on Sonnet 5.6 about $0.02 (about ₹2). Either is far below a dedicated parser subscription at early volume.
- Recommended ingestion design: (a) resume PDF/DOCX upload, (b) LinkedIn "Save to PDF" upload and/or the member's own data-export ZIP, both parsed by the same LLM pipeline into one structured profile, (c) OIDC sign-in only for identity and email. Then a short confirmation screen so the candidate corrects errors (this also creates the "ground truth" that later resume generation must not go beyond).
- Scanned/image resumes need a vision-capable model or OCR first; cost rises but stays in the low single-digit rupees.

### Gaps
- Affinda, RChilli, Textkernel exact per-document pricing in 2026: not found on pages I could read.
- Parser accuracy on Indian resumes (multi-page, tables, photo, CGPA/percentage formats): no source found. Needs an in-house test set.
- Whether LinkedIn's "Save to PDF" and data-export archive formats changed in 2026: not checked. LinkedIn scraping/automation routes are owned by the other researcher.

---

## 2. Company universe for India with industry + funding stage

### Takeaway
The data exists (Tracxn is the obvious India-first source) but every serious provider sells display/redistribution rights only by negotiated contract, with no public price. **Verdict: moderate technically, commercially gated: budget a five-figure USD annual licence or start with a cheaper/assembled dataset.**

### Cited Findings
- Tracxn's pricing page shows no dollar amounts (checked Dec 2026); API/data access is a separate quote-based licence, and the page describes "Commercial Redistribution License Packs" for building commercial tools on Tracxn data, priced by volume of unique companies accessed. [search-summary; my direct fetch of the page returned empty content] — [Tracxn pricing](https://tracxn.com/pricing)
- Tracxn seat pricing reported from its annual report: $6,600/yr for 1 user, $13,200 for 3, $26,400 for 7 (seats, not API). [search-summary] — [privateequitylist.com: Tracxn pricing](https://privateequitylist.com/intelligence/tracxn-pricing)
- Crunchbase: free Basic API access is discontinued; full API needs an Enterprise or Applications licence, contact-sales. Reported (not official) figures: $25k–$40k+/yr base and $70k+ with API per one source, $30k+/yr per another. Pro is $49/mo (annual), Business $199/mo. [search-summary] — [multiples.vc: Crunchbase API pricing and alternatives](https://multiples.vc/compare/crunchbase-api-alternatives); [ZoomInfo Pipeline: Crunchbase API review](https://pipeline.zoominfo.com/sales/crunchbase-api); [dev.to: Crunchbase API in 2026](https://dev.to/agenthustler/crunchbase-api-in-2026-free-tier-gone-what-startup-data-hunters-do-now-1177)
- People Data Labs: self-serve starts about $98/month for 350 person records (about $0.28/record), billed per match; free tier about 100 records/month; company-data pricing above entry tier is not public and sources disagree ($100/month vs about $2,500/month); Vendr median contract $12,500/yr. [search-summary] — [cleanlist.ai: PDL pricing guide](https://www.cleanlist.ai/blog/2026-09-01-people-data-labs-pricing-guide); [Vendr: People Data Labs](https://www.vendr.com/marketplace/people-data-labs)
- TheirStack company search costs 3 credits per company (credits from $19 per 1,500 up to $799 per 500,000), an inexpensive way to get a "companies currently hiring in India" list, though not funding stage. [search-summary] — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset); [TheirStack: jobs are now up to 3x cheaper](https://theirstack.com/en/blog/jobs-are-now-up-to-3x-cheaper)

### Inferences
- A product that shows Tracxn/Crunchbase-derived fields (stage, last round, investors) to end users is "redistribution/display", which is exactly the tier both vendors gate behind custom contracts. This is a commercial negotiation, not an engineering problem.
- A workable phase-1 alternative is an assembled dataset: start from companies with live India job postings (jobs feed), then use an LLM with web search to classify industry and funding stage from public funding news, and cache per company. At roughly 5 searches + about 30k tokens per company on a mid-tier model this is on the order of $0.10–0.15 per company (my estimate), i.e. about $1,000–1,500 for 10,000 companies, refreshed quarterly. Accuracy on stage will be lower than a curated database and needs spot-checks.
- Funding stage is the stalest field in any source: rounds are announced late or not at all, so show "last known round + date" rather than a bare stage label.

### Gaps
- Not researched (no sources gathered): PitchBook, Dealroom, Harmonic, PredictLeads, Coresignal company data, The Companies API, Inc42 Datalabs, Venture Intelligence, MCA data, Startup India registry. Pricing, licence terms and India coverage for each remain open.
- Unsourced background (verify before relying): MCA master data and Startup India/DPIIT recognition lists identify legal entities and incorporation dates but do not carry venture funding stage; PitchBook and Dealroom are generally enterprise-contract only.
- No independent measurement of Tracxn vs Crunchbase India coverage or freshness was found.
- Actual Tracxn redistribution licence price: requires a sales quote.

---

## 3. Job openings data (and whether applications can be submitted programmatically)

### Takeaway
Reading jobs is easy for companies on modern ATSs with public endpoints, but in India about 80% of indexed posting volume sits on Indeed, Naukri and LinkedIn; a licensed aggregator (TheirStack and similar, about $0.002–0.013 per job) is the pragmatic route. Programmatic application submission is not available to a candidate-side product: apply APIs need the employer's key, so deep-link to the application page. **Verdict: job discovery = moderate; auto-submit = blocked via official APIs (deep link = easy).**

### Cited Findings
- TheirStack India dataset [page read, Dec 2026]: 17,363,326 India postings since 2021 from 28,872 sources. Share of current-month India volume by source: indeed.com 41.5%, naukri.com 20.1%, linkedin.com 17.7%, myworkdayjobs.com 2.6%, oraclecloud.com 1.5%, smartrecruiters.com 0.8%, builtin.com 0.4%, keka.com 0.4%, workable.com 0.3%, ey.com 0.3%. Greenhouse and Lever are not in the top 10. — [TheirStack: Job postings data for India](https://theirstack.com/en/job-postings-data/india)
- Same page: busiest sources are checked every 10 minutes; 71% of new jobs are found within 3 hours; the same role on several boards is merged into one posting, but staffing/IT-services firms reposting one requirement under different company names cannot be merged. — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- TheirStack pricing: free 350 credits/month; $19/month for 1,500 credits; $45 for 5,000; up to $799 for 500,000; 1 credit per job returned, 3 per company; counting matches for a filter is free. (The Hindi-language pricing page shows a different, probably stale, $59 figure.) [search-summary] — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset); [TheirStack credits docs](https://theirstack.com/en/docs/pricing/credits)
- Fantastic.jobs (ATS/career-site feeds): third-party review dated Dec 2026 gives $45/month for 5,000 jobs up to $2,800 for 2 million; no webhooks (polling only); Apify listings for its actors show $4–6 per 1,000 jobs (career sites) and $1.20 per 1,000 (Workday); listings disagree with each other. [search-summary] — [syncgtm: Fantastic.jobs review](https://syncgtm.com/blog/fantastic-jobs-review); [Apify: Career Site Job Listing API](https://apify.com/fantastic-jobs/career-site-job-listing-api/api/cli)
- Greenhouse: the Job Board API reads published jobs without authentication; only application submission (`POST /v1/boards/{board_token}/jobs/{id}`) requires Basic Auth with the employer's Job Board API key; `questions=true` returns the per-job application fields. [search-summary of official docs] — [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)
- Lever: public postings at `https://api.lever.co/v0/postings/{site}?mode=json` need no key; the apply POST needs an API key issued on the employer side (Super Admin / Lever support). [search-summary] — [100hires: Lever API guide 2026](https://100hires.com/lever-api.html); [Lever developer documentation](https://hire.sandbox.lever.co/developer/documentation)
- Ashby: public endpoint `GET https://api.ashbyhq.com/posting-api/job-board/{JOB_BOARD_NAME}?includeCompensation=true` needs no auth and can include compensation. A third-party guide says submitting requires `applicationForm.submit` with an employer key holding candidatesWrite permission (unverified against Ashby's reference). [search-summary] — [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api); [Skyvern: job application automation API](https://www.skyvern.com/blog/job-application-automation-api/)
- Indian ATS landscape: no market-share data found; vendor guides position Zoho Recruit as the SME default (about ₹1,250–2,500 per recruiter/month), Keka and Darwinbox as HR suites with ATS modules, Greenhouse/Lever for MNCs and global-first startups, Naukri RMS for Naukri-centric teams. All are vendor-authored rankings. [search-summary] — [thehirehub.ai: best ATS India 2026](https://www.thehirehub.ai/blog/best-applicant-tracking-system-india-2026); [Keka: best ATS](https://www.keka.com/best-applicant-tracking-system)

### Inferences
- From the TheirStack source mix, direct ATS/career-site sources visible in the top 10 (Workday, Oracle, SmartRecruiters, Keka, Workable, EY) total roughly 6% of India posting volume; boards (Indeed, Naukri, LinkedIn) are about 79%. Volume share overstates the boards' importance for this product, though: board volume is dominated by staffing/IT-services reposts, while a funded-startup-focused product cares about company coverage, not posting count. The share of target companies reachable without touching Naukri/LinkedIn is unmeasured (see Gaps) and should be measured on a sample of 200 target companies before committing.
- Recommended stack: (1) licensed aggregator for breadth and dedup; (2) direct polling of free public ATS endpoints (Greenhouse, Lever, Ashby, Workable, SmartRecruiters) for the curated company list, which costs only compute and gives the canonical apply URL; (3) LLM extraction from career pages for companies on Keka/Darwinbox/Zoho/custom pages. Using an aggregator that itself sources from LinkedIn/Naukri moves the scraping risk to the vendor but does not remove it contractually; ask the vendor about provenance.
- "Complete automation of the application" should be scoped as: show the canonical apply link, pre-fill what can be pre-filled client-side, and let the candidate submit. Server-side form-filling bots against ATS pages are technically possible but sit outside the ATSs' supported APIs and will hit bot defences; treat as out of scope for v1.
- Ghost/expired postings and duplicate reposts are the main quality problems; use the ATS endpoint as the source of truth for "still open".

### Gaps
- Not researched: Workday CXS endpoints, Zoho Recruit / Keka / Darwinbox / Freshteam public job endpoints, Recruitee, Teamtailor, Coresignal jobs, JobsPikr, Techmap, Adzuna India API terms, JSearch (RapidAPI), SerpApi Google Jobs pricing.
- No data on what share of Indian funded startups use which ATS, nor on what share of their roles appear only on LinkedIn/Naukri.
- Share of Indian postings with disclosed salary: not stated by TheirStack; unknown.

---

## 4. Compensation data for India (fixed, variable, ESOP)

### Takeaway
No clean, licensable, India-wide compensation API was found; the realistic approach is a blended estimate (disclosed-salary postings + licensed/crowd data where obtainable + LLM web research) shown as a range with confidence. ESOP data at role level is essentially unavailable publicly. **Verdict: fixed-pay range = moderate; variable = hard; ESOP = hard, bordering on blocked for precise numbers.**

### Cited Findings
- Levels.fyi has an official API access request page with a benchmark endpoint (compensation percentiles by job family); access is by request, not self-serve. [search-summary] — [Levels.fyi API access](https://www.levels.fyi/api-access)
- Levels.fyi terms state the salary data is owned by Levels.fyi and consists of unverified third-party submissions; public terms do not grant redistribution. [search-summary] — [Levels.fyi Terms of Use](https://levels.fyi/about/terms.html)
- AmbitionBox: no official salary API found; only third-party scrapers on Apify (from about $1.45 per 1,000 records), data is self-reported with a per-role report count. [search-summary] — [Apify: AmbitionBox scraper](https://apify.com/thirdwatch/ambitionbox-scraper)
- Ashby's public job-posting endpoint can return compensation where the employer publishes it. — [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api)
- Qapita offers ESOP benchmarking as a consulting service (peer-group, sector and stage norms) and a gated "Equity Compensation Trends and Insights 2025" report; no public benchmark tables. [search-summary] — [Qapita ESOP benchmarking](https://www.qapita.com/in/esop-consulting/esop-benchmarking)
- An older Qapita/ESOP Direct "Equity Compensation Trends 2022" survey PDF is public (four years old). [search-summary] — [ESOP Direct survey 2022](https://www.esopdirect.com/survey/EquityCompensationTrends-2022.pdf)
- Entrackr reports Indian startup ESOP buybacks in Q1 2026 exceeded full-year 2024 and 2025, with about $2 Bn liquidity since 2020: buyback news is a usable public signal of ESOP "realness" per company. [search-summary] — [Entrackr](https://entrackr.com/report/indian-startup-esop-buybacks-in-q1-2026-beat-2024-and-2025-2-bn-liquidity-since-2020-11723960)
- LLM web research cost inputs [page read]: web search tool $10 per 1,000 searches on both Anthropic and OpenAI, plus tokens for the retrieved content. — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing); [OpenAI pricing](https://developers.openai.com/api/docs/pricing)

### Inferences
- Scraping AmbitionBox/Glassdoor is the obvious shortcut and the obvious liability; a product that displays scraped salary figures is exposed on terms-of-use grounds (detail belongs to the legal researcher). Prefer: licence request to Levels.fyi (strong on Indian product/tech companies), disclosed salaries from postings, and the platform's own crowd data collected from users at onboarding and at offer stage (this becomes a proprietary asset over time).
- An LLM-with-search estimate per role+company costs about $0.10–0.20 (about 5 searches and 30–40k tokens on a mid-tier model; my estimate) and can be cached per company+role+level, so marginal cost per application falls quickly with scale.
- Accuracy of LLM-only estimates is unverified; present a range with source count and confidence, never a single number. Variable pay and ESOP should be presented as "typical structure for stage" (e.g. whether ESOPs are usually offered, vesting norms, whether the company has done buybacks) rather than a rupee value.

### Gaps
- No source found on accuracy of LLM-based salary estimation for India.
- Not researched: Glassdoor API/licensing, 6figr, Weekday, Grapevine, LeetCode compensation posts, Blind, Aon, Mercer, Xpheno, TeamLease datasets, trica. Licensing availability and price for each is open.
- Levels.fyi API price and whether display to end users is permitted: requires contacting them.
- Role-level ESOP grant sizes for Indian startups: no public dataset found.

---

## 5. Contact finding (hiring manager / HR / founders)

### Takeaway
Email lookup is cheap ($0.01–0.05 per found email) and technically easy, but India accuracy is only vendor-claimed (about 70% for the big databases), identifying the actual hiring manager for a posting is the hard part, and the best-known vendor (Apollo) restricts API use to internal business purposes. **Verdict: founder/HR email lookup = moderate; correct hiring-manager identification = hard; vendor-terms fit = needs explicit written permission.**

### Cited Findings
- Hunter pricing [page read]: Free 50 credits/month; Starter $49/month (or $34/month billed yearly) for 2,000 credits; Growth $149 for 10,000; Scale $299 for 25,000. Email Finder / Domain Search cost 1 credit per email found; Verifier 0.5 credit; no charge when nothing is found. "Data Platform" API-only option: $6,500 for 1,000 Search credits and 200,000 Verification credits over up to 12 months. — [Hunter pricing](https://hunter.io/pricing)
- Apollo API Terms (last updated 13 Aug 2024) [page read]: licence is "solely for your internal business purposes" unless a separate Apollo Agreement says otherwise; selling, sublicensing, distributing or giving third parties access is prohibited; integrating the APIs into your products or services requires Apollo's authorisation; no use to replicate or compete with Apollo. — [Apollo API Terms](https://www.apollo.io/terms/api)
- Apollo's own guide says powering a customer-facing product or sharing data with customers needs a separate agreement with custom pricing. [search-summary] — [Apollo: using the API as a data source for your application](https://www.apollo.io/insights/how-can-i-use-the-apollo-api-as-a-data-source-for-my-own-application)
- Apollo Acceptable Use Policy restricts emailing addresses scraped from websites or purchased lists without consent. [search-summary] — [Apollo AUP](https://www.apollo.io/acceptable-use-policy)
- Apollo seat pricing: Basic $49/user/month annual ($59 monthly); 1 credit per email export (one test found about 2 in practice), 8 credits per phone. [search-summary, competitor-authored] — [Prospeo: Apollo pricing](https://prospeo.io/s/apolloio-pricing)
- Prospeo: free 75 emails/month, paid from $39/month, about $0.01 per valid email (vendor's own claim). Findymail: from $99/month, charged only for verified results. Hunter effective cost about $0.05 per valid email in vendor benchmarks. [search-summary, vendor-authored] — [Prospeo: email finder API](https://prospeo.io/s/email-finder-api); [Prospeo: Findymail pricing](https://prospeo.io/s/findymail-pricing); [Prospeo: Hunter pricing](https://prospeo.io/s/hunter-pricing)
- Only independent find-rate test located (Pin, 1.3 million lookups, Mar–May 2026, not India-specific, measures "found" not "deliverable"): Wiza 55.2%, ContactOut 48.2%, Forager 45.9%, RocketReach 29.8%. [search-summary] — [Pin: email finder vendor audit](https://www.pin.com/blog/email-finder-vendor-audit/)
- India-specific accuracy claims are all vendor-published: Apollo about 70% on Indian contacts (Prospeo); Saleshandy claims 89% for itself vs ZoomInfo 71%, Apollo 70%, Cognism 72%. [search-summary] — [Prospeo: B2B database providers in India](https://prospeo.io/s/b2b-database-providers-in-india); [Saleshandy: best B2B contact databases](https://www.saleshandy.com/blog/best-b2b-contact-databases/)
- Fantastic.jobs lists a "Hiring Manager API" actor on Apify (a jobs feed that attaches hiring-manager data). [search-summary; contents not inspected] — [Apify: Hiring Manager API](https://apify.com/fantastic-jobs/hiring-manager-api/api/cli)
- People Data Labs person records about $0.28 each at entry tier, billed per match. [search-summary] — [cleanlist.ai: PDL pricing](https://www.cleanlist.ai/blog/2026-09-01-people-data-labs-pricing-guide)

### Inferences
- Per application, looking up 3 contacts (hiring manager, HR/TA, one founder) costs roughly $0.03–0.15 with pay-per-found finders (Prospeo/Hunter-class), or up to about $0.85 with PDL-class person enrichment.
- With about 70% vendor-claimed accuracy on Indian contacts, a mandatory independent verification step plus a waterfall across 2–3 providers is needed before sending from the candidate's personal mailbox, because bounces damage the candidate's own sender reputation, not the platform's.
- Hiring-manager identification heuristic (no vendor solves this directly): parse the JD for "reports to"; map role function and seniority to the likely manager title (e.g. PM role at Series A: Head of Product or founder); for companies under about 50 people default to founders; for larger firms default to the TA/recruiter plus function head. Founders of early-stage startups are the easiest targets (names are public, email patterns are simple); mid-level managers at large enterprises are the hardest.
- Apollo cannot be the backbone without a negotiated agreement. Hunter's "Data Platform" and Prospeo/Findymail APIs are more naturally product-embeddable, but their terms on a consumer job-seeker use case were not checked: get written confirmation before building.

### Gaps
- Hunter, Prospeo, Findymail, RocketReach, Lusha, ContactOut, Snov, LeadMagic, Clay terms on embedding in a job-seeker product: not checked.
- ZeroBounce / NeverBounce pricing: not researched.
- No independent India-specific accuracy or bounce data for any provider. Run a 100-contact paid test per provider against a separate verifier.
- Lusha's India coverage is described as thin by one guide (search-summary only, no page-level check): [Prospeo: lead generation tools in India](https://prospeo.io/s/lead-generation-tool-in-india).

---

## 6. Sending and tracking email from the candidate's own mailbox

### Takeaway
Sending via Gmail API is straightforward (`gmail.send` is only a "sensitive" scope), but reading replies needs a "restricted" scope, which triggers Google's restricted-scope verification and an annual CASA security assessment (about $675–$5,400+ per year at published lab prices, about 6 weeks). **Verdict: send = easy; reply tracking in Gmail = moderate (compliance overhead, not engineering); deliverability of cold email with attachments = moderate risk.**

### Cited Findings
- Gmail scope classification [page read]: `gmail.send` = sensitive; `gmail.readonly`, `gmail.modify`, `gmail.compose`, `gmail.metadata` = restricted; `gmail.labels` = non-sensitive. — [Google: Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
- Apps that store or transmit restricted-scope data on servers must complete a security assessment by a Google-approved third party, and be reverified at least every 12 months. [search-summary of official doc] — [Google: Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
- CASA 2026 details (Stingrai article, read 25 Dec 2026; it promotes its own pre-assessment service, and its tier mapping is the author's reading) — [Stingrai: Google CASA assessment 2026](https://www.stingrai.io/blog/google-casa-assessment-2026):
  - In June 2026 the App Defense Alliance replaced Tier 2/Tier 3 with AL1 (developer-led testing reviewed by an authorised lab) and AL2 (lab tests the full application and infrastructure). Google assigns the level.
  - Google charges nothing; lab prices (read 13 Dec 2026): TAC Security AL1 $675 (basic) / $855 (unlimited revalidation) / $4,500 (enterprise), AL2 $5,400; Eydle AL1 $1,000–3,000, AL2 $3,000–9,000.
  - Google's estimates: brand verification 2–3 business days; sensitive-scope verification about 10 business days; restricted-scope verification including assessment about 6 weeks (not guaranteed). TAC: AL1 2–3 weeks, AL2 2–4 weeks.
  - Reassessment due every 12 months as a full test; critical/high findings must be fixed before the letter is issued.
- A Google developer-forum thread reports the free Tier 2 self-scan route is no longer available (2024-era statement; nothing found showing it returned). [search-summary] — [Google developer forum](https://discuss.google.dev/t/eligibility-for-free-casa-tier-2-assessment-gmail-restricted-scope/416538)
- Gmail sending limits (Workspace): 2,000 messages/day per paid user, 500 for trial accounts, rolling 24 hours; attachments up to 25 MB; exceeding limits blocks sending for up to 24 hours. [search-summary of official page] — [Google Workspace: Gmail sending limits](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace?hl=en)
- Gmail sender guidelines [page read]: all senders need SPF or DKIM, TLS, and a spam-complaint rate below 0.3% (recommended below 0.1%); bulk senders (over 5,000/day) additionally need DMARC and one-click unsubscribe; "Don't send messages to people who didn't sign up to receive them". The page says nothing about attachments. — [Google: Email sender guidelines](https://support.google.com/a/answer/81126)
- Unified email APIs: Nylas about $15/month including 5 connected accounts, then about $1.50–2 per additional account/month (third-party reports, mid-2026); Aurinko from $1 per account/month ($1–2 by data tier); EmailEngine self-hosted flat licence about $1,450 (or €1,200)/year for unlimited mailboxes; Unipile about $5/account/month (unverified third-party table). [search-summary] — [zeeg: Nylas API pricing 2026](https://zeeg.me/en/blog/post/nylas-api-pricing); [Nylas CLI guide: Aurinko vs Nylas](https://cli.nylas.com/guides/aurinko-vs-nylas); [EmailEngine: Nylas alternative](https://emailengine.app/nylas-alternative); [Unipile: email API providers](https://www.unipile.com/email-api-providers/)

### Inferences
- Design choice with real cost impact: request `gmail.send` only (sensitive: about 10 business days verification, no CASA) and track replies some other way, or request `gmail.readonly`/`gmail.modify` and accept CASA. Native in-app reply tracking, which the founder explicitly wants, needs the restricted scope. Using Nylas/Aurinko does not obviously remove the obligation, since the Google OAuth client and consent screen are normally the app's own; confirm with the vendor.
- CASA is a fixed annual cost (about ₹60,000–₹5 lakh/yr at the assumed rate) plus about 6 weeks of calendar time; start the verification early because it gates launch to non-test Gmail users.
- Volume limits are a non-issue: a job seeker sends tens of emails a day against a 500–2,000/day cap. The binding constraint is spam complaints: these are unsolicited emails from a personal address, and a handful of "report spam" clicks can hurt the candidate's own mailbox reputation. Mitigations: hard per-day caps (e.g. 10–20), verified addresses only, plain-text-first emails, links to hosted resume/voice note/case study instead of three attachments, and no bulk identical content.
- Reply detection is reliable through thread IDs / `In-Reply-To` headers once read access exists. Open tracking via pixel is unreliable (image proxying/prefetch inflates opens) and adds a spam signal; prefer link-click tracking on the hosted assets as the engagement signal.
- Audio attachments: link to a hosted player page rather than attaching MP3/OGG; some corporate gateways strip or quarantine audio (unsourced; see Gaps).

### Gaps
- Microsoft Graph (Outlook) scopes, verification requirements and sending limits: not researched.
- Personal @gmail.com daily limit (commonly cited as 500/day) was not confirmed from a page I read.
- No source on deliverability of cold emails carrying PDF + audio attachments specifically.
- Whether Google's limited-use policy restricts feeding mailbox content to third-party LLMs for reply classification was not checked in detail; a forum thread on that exact question exists: [Google developer forum](https://discuss.google.dev/t/does-a-personal-use-gmail-api-application-require-casa-when-using-a-third-party-ai-service/416817). Hand to the legal researcher.
- Nylas/Unipile official 2026 price pages not read directly.

---

## 7. Voice note in the candidate's cloned voice

### Takeaway
Instant voice cloning from 30 seconds to 2 minutes of audio is commodity technology and a 45–60 second note costs about ₹1.5–6; an India-built option (Sarvam) is the cheapest and built for Hindi-English mixing. **Verdict: easy technically; quality for Indian-accented English/Hinglish needs a listening test; consent capture is mandatory.**

### Cited Findings
- ElevenLabs API list prices [page read]: Flash/Turbo $0.04 per 1,000 characters; Multilingual v2 $0.08; v3 $0.08; dollar prices are the same on every plan; instant and professional clones in your library can be referenced by voice ID through the API. — [ElevenLabs API pricing](https://elevenlabs.io/pricing/api)
- ElevenLabs Instant Voice Cloning needs about 1–2 minutes of good audio; Professional Voice Cloning 30–180 minutes; the user must confirm they have the right and consent to clone the voice before saving. [search-summary of official docs] — [ElevenLabs docs: Instant Voice Cloning](https://elevenlabs.io/docs/creative-platform/voices/voice-cloning/instant-voice-cloning); [ElevenLabs: instant vs professional](https://elevenlabs.io/blog/instant-vs-professional-voice-cloning)
- Plan gating reported by third parties: Instant cloning from the $6/month Starter plan, Professional from Creator ($22); the free plan has no cloning. Sources conflict on the exact tier. [search-summary] — [activepieces: ElevenLabs pricing 2026](https://www.activepieces.com/blog/elevenlabs-pricing-2026-plans-credits-and-costs)
- Sarvam AI [page read]: Bulbul v3 ₹30 per 10,000 characters (pay as you go), Bulbul v4 Flash ₹20, Instant Voice Cloning ₹20 per 10,000 characters; prices exclude GST; ₹100 free credit at signup. — [Sarvam API pricing docs](https://docs.sarvam.ai/api/getting-started/pricing.md)
- Sarvam describes consent-based voice cloning from a 30–60 second sample and single-pass Hindi-English code-mixed speech (vendor claims); one third-party guide (Aug 2026) says there is no self-serve cloning, which the official price list contradicts. [search-summary] — [Sarvam text-to-speech](https://www.sarvam.ai/text-to-speech); contradicted by [invideo: TTS pricing compared](https://invideo.io/blog/ai-voice-model-pricing/)
- Cartesia: 10-second instant cloning included from the $5/month plan; professional cloning from $49 plan. MiniMax charges $1.50 per cloned voice. [search-summary] — [invideo: TTS pricing compared](https://invideo.io/blog/ai-voice-model-pricing/)
- OpenAI TTS [page read]: tts-1 $15 per million characters, tts-1-hd $30, gpt-4o-mini-tts $12 per million audio output tokens; the pricing page lists no customer voice-cloning product. — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- WhatsApp voice-message format: Ogg container with Opus codec, mono only, up to 16 MB; other encodings sent as "voice" fail. [search-summary of official docs] — [Meta: WhatsApp audio messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/audio-messages)

### Inferences
- Cost per 45–60 second note (about 110–150 words, about 700–900 characters; my arithmetic): ElevenLabs v2/v3 $0.056–0.072 (about ₹5–6.5); ElevenLabs Flash $0.028–0.036 (about ₹2.5–3.2); Sarvam instant clone ₹1.4–1.8 plus GST. Script generation by LLM adds under ₹1. Voice is not a cost driver.
- Per-user cloning is a one-time setup: record 30–120 seconds in-app reading a consent script (which doubles as the consent artefact and as the sample). Storing a voiceprint is biometric-type personal data; flag to the legal researcher.
- Generate once as high-bitrate audio, then transcode with ffmpeg to OGG/Opus mono (WhatsApp voice note) and MP3/M4A (email/web player).
- Product risk rather than technical risk: a synthetic voice presented as the candidate speaking can read as deceptive to a hiring manager if discovered. Options: have the candidate record the AI-written script themselves (zero cost, fully authentic) with cloning as the convenience tier, and/or label the note as AI-assisted.

### Gaps
- No independent evaluation found of clone quality for Indian-accented English, Hindi or Hinglish across ElevenLabs, Cartesia and Sarvam. Needs an internal blind listening test with 10–20 Indian speakers.
- Not researched: PlayHT, Resemble AI, Smallest.ai (search returned nothing), Cartesia per-character price and Hindi support, ElevenLabs output formats (whether Opus is offered natively).
- ElevenLabs "voice captcha"/verification for Professional cloning and full prohibited-use policy: not confirmed from an official page.
- Whether these vendors allow a platform to create clones on behalf of many end users under one API account (vs each user holding an account) was not checked; ask sales.

---

## 8. LLM generation of tailored resumes and company-specific case studies

### Takeaway
Generation is the product's core and is easy to build; the quality risks are fabricated resume claims and generic, shallow case studies. The case study's web research is the single largest variable cost (about $0.4–1.5 per package depending on model). **Verdict: tailored resume = easy (with a strict no-fabrication check); case study that genuinely impresses a hiring manager = moderate.**

### Cited Findings
- Anthropic prices per million tokens [page read]: Claude Fable 5.2 $8 in / $40 out; Opus 5.6 $4 / $20; Sonnet 5.6 $2 / $10; Haiku 5.5 $0.10 / $0.50 (prompts up to 100k tokens). Batch API 50% off. Prompt-cache reads cost 0.025x–0.1x of input price. — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Anthropic web search tool: $10 per 1,000 searches plus tokens for the search content; web fetch has no extra charge beyond tokens (an average 10 kB page is about 2,500 tokens). Newer Claude models' tokenizer produces about 30% more tokens for the same text. [page read] — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- OpenAI [page read]: gpt-6.3-astra $8 / $40; gpt-6.2-sol $2 / $10; gpt-5.6-sol $5 / $30; gpt-5.4-mini $0.75 / $4.50; web search $10 per 1,000 calls plus content tokens. Deep-research model prices are not listed on the page. — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)

### Inferences
- Recommended architecture: (1) one verified structured candidate profile (facts, metrics, dates) as the only allowed source of claims; (2) a cached company brief per company (product, customers, funding, recent news, hiring signals) built by a search agent and shared across all candidates applying there; (3) JD parsing into requirements; (4) resume generation as select-reorder-rephrase over profile facts into structured JSON; (5) a second-pass verifier that checks every bullet maps to a profile fact and flags any new number, title, employer, skill or date; (6) deterministic HTML-to-PDF rendering (single column, real text layer, standard headings, no tables/graphics for the ATS variant); (7) candidate review and approval before anything is sent.
- Fabrication is the key risk: models asked to "tailor to the JD" tend to add JD keywords the candidate cannot support. The verifier pass plus mandatory human approval is the control; never auto-send an unreviewed resume.
- Token-cost estimates per package (my assumptions on sizes; prices from the pages above):
  - Tailored resume incl. verifier pass: about 16k input + 5k output tokens. Sonnet 5.6 about $0.08; Opus 5.6 about $0.16; Fable 5.2 about $0.33.
  - Voice-note script + email draft: about 6k in + 1k out. Sonnet 5.6 about $0.02.
  - Case study with fresh research: about 10 searches ($0.10) + about 150k cumulative input tokens + about 6k output. Sonnet 5.6 about $0.46; Opus 5.6 about $0.82; Fable 5.2 about $1.54. If the company brief is already cached and only the candidate-specific synthesis runs (about 25k in, 5k out): Sonnet about $0.10, Opus about $0.20.
- So amortising company research across candidates is the main cost lever, and model choice the second. A sensible split: mid-tier model for research and resume, top-tier only for the final case-study write-up.
- Quality bar for the case study: it must cite something specific and recent about the company and propose an approach grounded in the candidate's real experience; a 1–2 page PDF or hosted page. Wrong facts about the company are worse than no case study, so keep citations and let the candidate edit.

### Gaps
- No sourced benchmark on hallucination rates in LLM-tailored resumes, or on hiring-manager response to AI-written case studies.
- Vendor "deep research" API pricing (OpenAI deep-research models, Gemini) not obtained; the Gemini pricing page redirected and was not read.
- Token sizes above are assumptions; measure on 20 real packages before fixing unit economics.

---

## 9. WhatsApp: can the candidate's own WhatsApp send the voice note programmatically?

### Takeaway
Not through any official route: the WhatsApp Business Platform requires recipient opt-in and is built for businesses messaging their own customers, not individuals cold-messaging hiring managers. The workable design is a click-to-chat deep link with pre-filled text, with the candidate attaching the voice note manually via the phone's share sheet. **Verdict: programmatic cold send = blocked; assisted manual send = easy.**

### Cited Findings
- Meta's WhatsApp Business messaging policy requires businesses to obtain opt-in before messaging people (opt-in may be collected through any channel); Meta may review opt-in flows. [search-summary of official doc] — [Meta: Get opt-in for WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in)
- Since 1 July 2025 Meta bills per delivered template message by category and recipient country; business-initiated messages need an approved template. India marketing-template rates are reported inconsistently: about ₹0.86 (2026 revision from ₹0.7846 to ₹0.8631), ₹1.09 (Oct 2026 update) or about ₹1.5; utility about ₹0.11–0.15; BSP fees and 18% GST are extra. [search-summary; sources conflict] — [Meta: WhatsApp pricing](https://developers.facebook.com/docs/whatsapp/pricing); [DoubleTick: updated template rates effective 1 Jan 2026](https://learn.doubletick.io/whatsapp-business-api/whatsapp-business-api-platform-updated-template-rates-effective-jan-1-2026); [MyOperator: WhatsApp API pricing India 2026](https://myoperator.com/blog/whatsapp-business-api-pricing-india-2026)
- Voice messages via the Cloud API must be Ogg/Opus mono, max 16 MB. [search-summary of official doc] — [Meta: audio messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/audio-messages)

### Inferences
- Even if the platform ran its own WhatsApp Business number, messages would come from the platform's business identity, not the candidate's personal number, would need a pre-approved template (a free-form voice note cannot be the first message), and would lack opt-in from the hiring manager: three independent blockers.
- Unofficial libraries that automate a personal WhatsApp session breach WhatsApp's terms and risk the candidate's number being banned; not a basis for a product.
- Practical flow: generate the OGG/Opus file and a short text; on mobile, use the OS share sheet to hand the audio file to WhatsApp so the candidate picks the contact and taps send; on desktop, offer a `wa.me/<number>?text=...` link plus a download button. This also requires having the hiring manager's mobile number, which is costlier and less available than email (Apollo charges 8 credits per phone vs 1 per email, per the competitor-authored source in section 5).

### Gaps
- I could not confirm from Meta documentation that `wa.me` links cannot carry attachments (the search did not return the click-to-chat page). Unsourced background: click-to-chat supports only a phone number and pre-filled text.
- Indian mobile-number coverage and price by provider: not researched.

---

## 10. Funnel tracking and negotiation assistance

### Takeaway
Both are application-layer features with no external data dependency beyond what is covered above: funnel tracking is a state machine fed by send events and reply detection; negotiation help is an LLM feature whose quality is capped by the compensation data in section 4. **Verdict: funnel tracking = easy (given mailbox read access); negotiation assistance = easy to build, moderate to make trustworthy.**

### Cited Findings
- Reply detection depends on mailbox read access, which for Gmail is a restricted scope requiring annual security assessment. — [Google: Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes); [Google: Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
- Classifying replies (interested / rejection / auto-reply / scheduling) is a small-model task: Haiku 5.5 at $0.10 / $0.50 per million tokens. — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Public ESOP benchmark data for India is limited to gated or dated reports. — [Qapita ESOP benchmarking](https://www.qapita.com/in/esop-consulting/esop-benchmarking); [ESOP Direct 2022 survey](https://www.esopdirect.com/survey/EquityCompensationTrends-2022.pdf)

### Inferences
- Funnel stages that can be detected automatically: discovered, package generated, applied (candidate-confirmed, since submission is deep-linked), email sent, opened/clicked (link clicks on hosted assets), replied, interview scheduled (calendar-invite detection), offer. "Applied" and ATS-portal status changes cannot be observed automatically without mailbox parsing of ATS confirmation emails, which the read scope enables.
- Reply classification costs well under ₹0.10 per email on a small model.
- Negotiation assistant: inputs are the offer letter (parsed), the comp range from section 4, and the candidate's current pay. Fixed/variable advice can be grounded; ESOP advice should be framed as a checklist (strike price, vesting, cliff, exercise window, buyback history, tax at exercise) rather than a valuation, because the data to value Indian startup options is not available.

### Gaps
- No research was done on existing India-specific offer/negotiation datasets.
- Tax treatment of ESOPs in India (relevant to negotiation advice) is outside this brief.

---

## 11. Roll-up: variable cost per application package

### Takeaway
A full package (discovery + comp research + tailored resume + case study + voice note + 3 contact lookups + send) should cost roughly $0.35–0.75 (about ₹30–70) at the leanest, about $0.6–1.0 (about ₹55–90) as a quality-first planning number with company-research caching, and about $2.0–3.5 (about ₹180–315) with top-tier models and fresh research every time. The case-study research dominates; voice, parsing and sending are negligible. The larger costs are fixed: company-data licence and annual Google security assessment.

### Cited Findings
- Unit prices used: Anthropic model and web-search prices — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing); OpenAI — [OpenAI pricing](https://developers.openai.com/api/docs/pricing); TheirStack credits — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset); Hunter credits — [Hunter pricing](https://hunter.io/pricing); ElevenLabs — [ElevenLabs API pricing](https://elevenlabs.io/pricing/api); Sarvam — [Sarvam pricing](https://docs.sarvam.ai/api/getting-started/pricing.md); CASA lab prices — [Stingrai](https://www.stingrai.io/blog/google-casa-assessment-2026); unified email API per-account fees — [zeeg: Nylas pricing](https://zeeg.me/en/blog/post/nylas-api-pricing).

### Inferences
All figures below are my estimates built from the cited unit prices and assumed volumes; INR at an assumed ₹90/$.

| Component | Assumption | Lean (USD) | Premium (USD) |
|---|---|---|---|
| Job discovery | 20 jobs surfaced per application via aggregator at $0.0016–0.0127/job; public ATS polling near zero | 0.03 | 0.25 |
| Company classification | cached per company, amortised | 0.01 | 0.15 |
| Compensation research | 5 searches + 30–40k tokens, cached per role+company | 0.03 (cached) | 0.20 (fresh) |
| Tailored resume + verifier | 16k in / 5k out | 0.08 (Sonnet 5.6) | 0.33 (Fable 5.2) |
| Case study | cached company brief vs fresh 10-search research | 0.10–0.46 | 0.82–1.54 |
| Voice note (45–60 s) + script | 700–900 chars | 0.03 (Sarvam/Flash) | 0.08 (ElevenLabs v3) |
| Contact lookup + verify | 3 contacts | 0.05 | 0.15–0.85 |
| Email send / mailbox sync | $1–2 per connected account per month over about 30 applications, or direct Gmail API at zero | 0.00–0.03 | 0.07 |
| Reply classification | small model | under 0.01 | under 0.01 |
| **Total** | | **about 0.35–0.75 (₹30–70)** | **about 2.0–3.5 (₹180–315)** |

- A realistic planning number for a quality-first v1 (mid-tier model for research and resume, top-tier for the case-study write-up, company briefs cached): about $0.6–1.0 per package, about ₹55–90.
- Cost drivers in order: (1) case-study research tokens, (2) model tier for resume/case study, (3) contact data if a per-record person-enrichment vendor is used, (4) fresh compensation research. Voice cloning, parsing, sending and tracking together are under ₹10.
- Fixed/annual costs that matter more than per-package costs at low volume: company-data licence (Tracxn/Crunchbase class: reported $25k–70k+/yr, unverified), Google restricted-scope assessment ($675–5,400+/yr), jobs-data subscription ($19–799/month), contact-data plan ($49–299/month), unified email API if used.
- At 30 packages per month per active user, variable cost is about ₹1,700–2,700 per user per month on the planning number, which sets a floor for pricing or a cap on free usage. Per-user caps on packages are needed anyway for deliverability reasons (section 6).

### Gaps
- All token volumes are assumptions pending measurement on real packages.
- USD/INR rate for December 2026 not verified.
- GST on imported SaaS/API services and payment-gateway costs are excluded.
- Fixed licence costs for company data and compensation data are unknown until quotes are obtained.

---

## Feasibility summary (for the report writer)

| # | Building block | Verdict | Main constraint |
|---|---|---|---|
| 1 | Resume upload parsing | Easy | None; LLM parse under ₹1 |
| 1 | LinkedIn profile import via API | Blocked (India) | OIDC returns only name/headline/photo/email; portability API is EU/EEA-only. Use PDF/export upload |
| 2 | Company universe + funding stage | Moderate | Redistribution licence is quote-only; LLM-assembled fallback is feasible but less accurate |
| 3 | Job openings | Moderate | About 80% of India posting volume is on Indeed/Naukri/LinkedIn; use licensed aggregator + public ATS endpoints |
| 3 | Programmatic application submit | Blocked | Apply endpoints need employer keys; deep-link instead |
| 4 | Compensation (fixed) | Moderate | No clean licensable India API; blend sources, show ranges |
| 4 | Variable pay / ESOP | Hard | No public role-level data |
| 5 | Contact email lookup | Moderate | India accuracy about 70% (vendor claims); vendor terms on embedded use |
| 5 | Identifying the right hiring manager | Hard | Heuristic only |
| 6 | Send from candidate's Gmail | Easy | `gmail.send` is sensitive-tier only |
| 6 | Reply tracking in Gmail | Moderate | Restricted scope: annual CASA, about 6 weeks, $675–5,400+ |
| 7 | Cloned-voice note | Easy | Consent capture; accent quality untested |
| 8 | Tailored resume | Easy | Fabrication control + human approval |
| 8 | Company-specific case study | Moderate | Research depth vs cost; factual accuracy |
| 9 | WhatsApp programmatic send | Blocked | Opt-in and template rules; use share-sheet / wa.me assist |
| 10 | Funnel tracking | Easy | Depends on mailbox read scope |
| 11 | Negotiation assistance | Easy to build, moderate to trust | Limited by comp/ESOP data |
