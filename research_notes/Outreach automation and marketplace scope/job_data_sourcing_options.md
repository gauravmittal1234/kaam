# Job-opening data sourcing options for an India job-hunt product (listing + apply link only)

Research date: 25 December 2026. All prices in USD unless stated. "Vendor claim" = figure taken from the seller's own page and not independently verified. Where the only source was a search-result summary of a page (not the page itself), the item is marked "(via search snippet)". Earlier research on Naukri/LinkedIn ToS, IT Act s.43 and the Greenhouse/Lever/Ashby endpoints is not repeated here except where a new fact changes the picture.

---

## 1. Third-party job-data vendors (buy data, do not scrape yourself)

### Takeaway
Two self-serve vendors give broad India inventory today at roughly $1.15–$9 per 1,000 jobs: TheirStack (India volume about 812k postings in Nov 2026, sourced mainly from Indeed, Naukri and LinkedIn, and its pricing page explicitly permits showing postings on public pages) and Fantastic.jobs (320k+ career sites on 106 ATS plus LinkedIn/Wellfound/YC). Apify actors cover the Indian boards the big vendors miss (foundit, Instahyre, Cutshort, Hirist, IIMJobs, Internshala, Naukri) at about $0.3–$2 per 1,000 jobs, but they are low-usage community scrapers whose terms put legal responsibility on the buyer.

### Cited Findings

**TheirStack (ranked #1 among vendors for India)**
- India: 17,363,326 postings since 2021; 811,891 in Nov 2026 (Oct 839,208; Sep 843,450; Dec 2025 551,725); 28,872 distinct sources. Vendor claim, page dated Dec 2026 — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- India source share, current month: indeed.com 41.5%, naukri.com 20.1%, linkedin.com 17.7%, myworkdayjobs.com 2.6%, oraclecloud.com 1.5%, smartrecruiters.com 0.8%, builtin.com 0.4%, keka.com 0.4%, workable.com 0.3%, ey.com 0.3%. Foundit, Instahyre, iimjobs and Shine do not appear in the top list. Vendor claim — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- Freshness: busiest sources checked every 10 minutes; 71% of new jobs found within 3 hours. Same role on several boards is merged into one posting; staffing/IT-services reposts under different company names are not merged. Vendor claim — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- Pricing (1 job = 1 API credit; monthly or one-time, same price): 1,500 credits $19; 5,000 $45; 10,000 $69; 20,000 $85; 50,000 $155; 100,000 $225; 200,000 $429; 500,000 $799; 1,000,000 $1,399; 2,000,000 $2,300; 5,000,000 $5,500. Free tier 350 credits/month. Repeat calls for the same record are charged again via API. Unused paid credits valid 12 months. Full dataset (296M jobs, ~500k new/day, 60+ fields, Parquet/CSV to S3/GCS/Snowflake/BigQuery) is priced by sales — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset)
- Older/third-party pages quote a $59/month entry price for 1,500 credits; this conflicts with the live table above — [Bright Data comparison](https://brightdata.com/blog/web-data/best-job-apis) (via search snippet); [TheirStack blog: jobs up to 3x cheaper](https://theirstack.com/en/blog/jobs-are-now-up-to-3x-cheaper)
- Display terms: use within your own product is permitted, including publishing postings on public, search-indexable pages and showing data to your customers; reselling as a raw feed needs a written agreement; free-plan data is for evaluation only. States it uses only public data and each job links to its original publication page. No indemnity is mentioned on the page — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset)

**Fantastic.jobs**
- Plans (monthly, ex-tax): trial 14 days/500 jobs; $45 for 5,000 jobs; $95 for 20,000; $175 for 50,000; $250 for 100,000; $500 for 250,000; $900 for 500,000; $1,600 for 1M; $2,800 for 2M; enterprise 2M–15M custom. Expired Jobs API from the $95 plan; Modified Jobs API from $175 — [Fantastic.jobs API](https://fantastic.jobs/api)
- Coverage: 320,000+ career sites on 106 ATS polled hourly (3.5M+ career-site jobs/month) plus 9M+ LinkedIn, Wellfound and Y Combinator jobs/month; "all countries"; 20+ AI-enriched fields (salary, seniority, skills). No India-specific count is published. Recruiter/hiring-manager field and display terms are not stated on the page. Vendor claim — [Fantastic.jobs API](https://fantastic.jobs/api)
- Same data on Apify: Career Site Job Listing API listed at $4–$12 per 1,000 jobs across listing snapshots; Advanced LinkedIn Job Search API from $1.50–$2.00 per 1,000 jobs — [Apify: career-site-job-listing-api](https://apify.com/fantastic-jobs/career-site-job-listing-api); [Apify: advanced-linkedin-job-search-api](https://apify.com/fantastic-jobs/advanced-linkedin-job-search-api) (both via search snippet)

**Coresignal**
- Jobs API: 1 credit per record; search calls free. Plans: Mini $49/2,500 credits; Starter $199/12,000; Pro $499/35,000; Growth $1,000/150,000; Premium $1,500/1,000,000; Scale $3,000/4,000,000; Elite $5,000/10,000,000; 7-day trial. Sources and India counts not on the pricing page — [Coresignal pricing docs](https://docs.coresignal.com/pricing)

**Bright Data datasets**
- Four job datasets, 133M+ records: Indeed 50.5M, LinkedIn job listings 24.4M, LinkedIn-profile job listings 55M, Glassdoor 3M. Up to $0.0025/record ($2.50 per 1,000), $250 minimum order; monthly subscription discount "save 80%"; full dataset refreshed monthly, daily/weekly delivery available. Naukri and foundit are not on the jobs page. Vendor claim — [Bright Data jobs datasets](https://brightdata.com/products/datasets/jobs)
- A Bright Data TimesJobs dataset page exists (contents not read) — [Bright Data TimesJobs](https://brightdata.com/products/datasets/timesjobs.md)
- LinkedIn Jobs Scraper API: $1.50 per 1,000 records pay-as-you-go, $0.75–$0.98 on subscriptions — [Bright Data best job APIs](https://brightdata.com/blog/web-data/best-job-apis) (via search snippet)

**Apify store actors (India boards)**
- Naukri: about 20 community actors; prices from $0.22–$0.30 per 1,000 (benchmarked), $0.28–$0.40 (valig), $0.99 (santamaria), $1.00 (mlg14, louisdeconinck, hgservices), $1.25 (chronometrica), $1.50 (skinner), $3.99 (scrapio), $15 (scrapeai). There is no official Naukri actor — [benchmarked](https://apify.com/benchmarked/naukri-jobs-scraper); [valig](https://apify.com/valig/naukri-jobs-scraper/api/cli); [santamaria](https://apify.com/santamaria-automations/naukri-scraper); [hgservices](https://apify.com/hgservices/naukri-jobs-scraper) (via search snippet)
- "India Jobs Feed" (tenfoldfleet): Hirist, IIMJobs, Foundit, Instahyre, Internshala, Cutshort (not Naukri); no login or cookie; $1.80 per 1,000 jobs (header "from $0.90"); cross-board duplicates flagged and not charged; fields include salary min/max, experience, skills, applicant count, job URL; no recruiter-name field. Usage: 6 total users, 3 monthly. Disclaimer puts responsibility for board terms and law (names DPDP Act) on the user — [tenfoldfleet/india-jobs-feed](https://apify.com/tenfoldfleet/india-jobs-feed)
- "India Jobs from Employer Career Sites" (jobven): 270,000+ India jobs from 2,500+ employers via Workday, SuccessFactors, Greenhouse, Ashby, iCIMS, Oracle, Phenom, Radancy; from $3.33 per 1,000; boards checked at least daily; apply URL included. Usage: 2 total users. Vendor claim — [jobven/india-jobs](https://apify.com/jobven/india-jobs)
- "Jobs API: Greenhouse, Lever, Workday, Keka (India)" (pk07007): ~3M live jobs, 113,000 companies; 265,000+ India jobs; covers Keka, greytHR, Zoho Recruit plus Infosys, Wipro, HCLTech, Accenture, Capgemini career sites; from $1.00 per 1,000; 71 total users, 99.6% run success. Darwinbox not covered. Vendor claim — [pk07007/ats-jobs-api](https://apify.com/pk07007/ats-jobs-api)
- LinkedIn jobs actors: $0.25–$1.00 per 1,000 jobs, no login (hydedata $0.30; webdatatools $0.25; practicaltools from $0.70; crawlerbros from $1.00) — [hydedata](https://apify.com/hydedata/linkedin-jobs-scraper); [webdatatools](https://apify.com/webdatatools/linkedin-jobs-scraper); [practicaltools](https://apify.com/practicaltools/linkedin-jobs) (via search snippet)

**Official aggregator APIs**
- Adzuna: developer terms encourage publishing Adzuna listings and salary data provided attribution is shown (logo at least 116x23 px with link to the local Adzuna domain); all queries must go through Adzuna — contacting the underlying third party directly is a breach — [Adzuna API terms](https://developer.adzuna.com/docs/terms_of_service) (via search snippet)
- Jooble: REST API, POST /api/{api_key} with keywords — [Jooble REST docs](https://jooblehelpcenter.freshdesk.com/en/support/solutions/articles/60001448238-rest-api-documentation) (via search snippet)
- Careerjet: publisher API v4 at search.api.careerjet.net/v4/query, one key per publisher website — [Careerjet partners API](https://www.careerjet.im/partners/api) (via search snippet)
- JSearch (OpenWeb Ninja): job postings and salary data "from LinkedIn, Indeed, Glassdoor, ZipRecruiter" via Google for Jobs; Naukri not named; India not stated — [OpenWeb Ninja JSearch](https://www.openwebninja.com/api/jsearch). Third-party reports of pricing: free 100 requests/month, $25 for 10,000, $75 for 50,000, $150 for 200,000 — [scrape.do comparison](https://scrape.do/blog/openwebninja-alternatives/); [Prospeo review](https://prospeo.io/s/openweb-ninja-pricing-reviews-pros-and-cons) (via search snippet)

**Other vendors**
- JobsPikr: claims 70,000+ sources, daily XML feeds, S3/FTP export; prices conflict — Capterra "from $4,000/year", a Nov 2026 review says $72/$200/$400 per month billed annually — [Capterra](https://capterra.com/p/209085/JobsPikr/); [SyncGTM review](https://syncgtm.com/blog/jobspikr-review) (via search snippet)
- Techmap/JobDataFeeds: metered API $0.01 per request (10 postings per request) on AWS Marketplace; jobdatafeeds.com reportedly lists country feeds at $9–$699/month, techmap.io from EUR 333/month (sources conflict) — [AWS Marketplace](https://aws.amazon.com/marketplace/pp/prodview-3trqzbxxyaiaw); [SyncGTM Techmap review](https://syncgtm.com/blog/techmap-review) (via search snippet)

### Inferences
- Vendor ranking for an India launch: (1) TheirStack — only vendor found that publishes India volume, shows Naukri + Indeed + LinkedIn in the mix, and states public display is allowed; (2) Fantastic.jobs — best for ATS/career-site direct apply links and expired-job signals, India share unknown; (3) Apify India actors — cheapest fill-in for foundit/Instahyre/Cutshort/Hirist/IIMJobs/Internshala, but tiny user bases (2–71 users) mean bus-factor and breakage risk; (4) Bright Data — strong on Indeed/LinkedIn bulk, no Naukri, monthly refresh by default is too slow for a job feed unless daily delivery is bought; (5) Coresignal — expensive per record below the $1,500 tier ($16–$20 per 1,000 at Starter/Pro).
- At roughly 812k India postings/month, taking the whole TheirStack India feed needs about 1M credits ($1,399/month); a tech/startup/GCC slice of 100k–200k needs $225–$429/month.
- TheirStack's India numbers imply Indeed + Naukri + LinkedIn account for about 79% of its India source share (shares can overlap), so a single vendor contract gives most of the "big three" without the startup touching those sites.
- Recruiter name is not a standard field in any of these feeds; it has to come from a separate people-data step.

### Gaps
- Mantiks, LinkUp, Oxylabs, ScrapingBee and ScraperAPI pricing/India coverage were not retrieved.
- No vendor page found offers an explicit indemnity for job data; TheirStack's and Fantastic.jobs' full Terms were not read.
- Adzuna/Jooble/Careerjet India job counts and rate limits were not confirmed from official pages; Adzuna's overview page does not list supported countries.
- JSearch official pricing and India support not confirmed from the vendor.
- Apify actor "last modified" dates were not visible.

---

## 2. Google for Jobs as a meta-source

### Takeaway
Google Jobs is a cheap on-demand meta-source ($0.60–$25 per 1,000 queries depending on provider) and the legal cloud over SERP APIs eased when Google voluntarily dismissed its SerpApi suit on 17 Dec 2026, but how much Naukri inventory appears in Google Jobs India is unconfirmed (Naukri was not a 2018 launch partner).

### Cited Findings
- India launch partners (April 2018): Aasaanjobs, Freshersworld, Headhonchos, IBM Talent Management Solutions, LinkedIn, Quezx, QuikrJobs, Shine.com, T-Jobs, TimesJobs, Wisdomjobs; company sites can also appear via JobPosting markup — [Google India blog](https://india.googleblog.com/2018/04/making-it-easier-to-search-for-jobs-in.html) (via search snippet)
- Naukri.com was missing from the launch partner list; Google said it was in talks — [Business Insider India](https://www.businessinsider.in/google-search-can-now-assimilate-jobs-from-various-websites/articleshow/63894737.cms) (via search snippet)
- Monster India (now foundit) adopted JobPosting markup across all India listings; organic traffic to job pages rose 94% — [Google Search Central case study](https://developers.google.com/search/case-studies/monster-india-case-study?hl=hi) (via search snippet)
- DataForSEO Google Jobs endpoint: about $0.60 per 1,000 SERPs standard queue (5-minute turnaround), $1.20 priority; one SERP = 10 results; price does not vary by location — [DataForSEO pricing](https://dataforseo.com/pricing/serp/google-jobs-serp-api) (via search snippet)
- SerpApi: $25/1,000 searches (Starter), $75/5,000, $150/15,000, $275/30,000, $725/100,000, $1,475/250,000, $3,750/1M. "Legal Shield" on Production and above: up to $2 million coverage for scraping and parsing search-engine data, provided the customer's use is not illegal — [SerpApi pricing](https://serpapi.com/pricing)
- SearchApi: $40/month for 10,000 searches ($4 per 1,000), falling toward $2 per 1,000 — [Hackceleration SERP pricing index](https://hackceleration.com/labs/pricing-index/serp-api-pricing); [SearchApi pricing](https://searchapi.io/pricing) (via search snippet)
- Google sued SerpApi in Dec 2025; complaint dismissed with leave to amend on 20 Jul 2026; amended complaint dismissed again; Google voluntarily dismissed the whole suit without prejudice on 17 Dec 2026. Most detail is from SerpApi's own blog — [SerpApi blog](https://serpapi.com/blog/google-v-serpapi-google-drops-its-lawsuit/); [Search Engine Roundtable](https://seroundtable.com/google-drops-lawsuit-against-serpapi-42792.html) (via search snippet)
- JobSpy's README says its Google Jobs scraper is currently unavailable — [JobSpy GitHub](https://github.com/speedyapply/JobSpy)

### Inferences
- Best use is query-time lookup (user searches "product manager Bengaluru" and results are fetched and cached), not bulk ingestion; at 10 results per SERP, 100k queries/month costs about $60 (DataForSEO) to $725 (SerpApi).
- Google Jobs returns the apply options for each job (often several publishers), which is useful for choosing the employer's own link over a board link.
- Dismissal "without prejudice" means Google can refile; SerpApi's $2M shield is the only explicit legal-cost cover found in this research.

### Gaps
- No measured figure for the share of Naukri/LinkedIn/Indeed/foundit inventory visible in Google Jobs India in 2026. Needs a one-day empirical test (100 sample queries with gl=in).

---

## 3. Open-source scrapers (JobSpy and similar)

### Takeaway
JobSpy now lists Naukri alongside LinkedIn, Indeed and Glassdoor and is free (MIT), but Naukri's job API is gated by Akamai and reCAPTCHA so plain-HTTP scraping breaks, LinkedIn rate-limits around page 10 per IP, and running it makes the startup the scraper of record.

### Cited Findings
- Supported: LinkedIn, Indeed, ZipRecruiter, Glassdoor, SEEK, Naukri, HelloWork, Bayt, BDJobs; Google listed but "currently unavailable". Indeed and Glassdoor accept India as country. About 1,000 jobs cap per search. 5.2k stars, 22 open issues, MIT licence — [JobSpy GitHub](https://github.com/speedyapply/JobSpy)
- README: Indeed is "the best scraper currently with no rate limiting"; LinkedIn returns 429 on bursts and needs proxies for larger searches; Glassdoor limits above ~2 requests/second — [JobSpy GitHub](https://github.com/speedyapply/JobSpy)
- Fields: title, company, location, min/max salary, currency, interval, job_url, job_url_direct, date_posted, description, emails, skills — [JobSpy GitHub](https://github.com/speedyapply/JobSpy)
- Third-party review (Aug 2026): 4,071 stars, last commit Feb 2026 (conflicts with the 5.2k stars seen on GitHub today) — [Scrapfly](https://scrapfly.io/blog/posts/best-open-source-job-scrapers) (via search snippet)
- Naukri defences per scraper vendors: Akamai bot management blocks datacenter IPs; /jobapi/v3/search needs a signed "nkparam" header generated by obfuscated front-end JS; plain HTTP gets "406 recaptcha required" (one vendor dates this 9 Jul 2026); workarounds are headless Chromium sessions and Indian residential proxies. Vendor claims — [khadinakbar actor](https://apify.com/khadinakbar/naukri-jobs-scraper.md); [themineworks actor](https://apify.com/themineworks/naukri-jobs.md) (via search snippet)
- Residential proxy prices 2026: about $1/GB budget to $10+/GB enterprise; median entry $4/GB, $3/GB at 50 GB, $2.25/GB at 500 GB (Proxyway figures quoted by a vendor blog); Oxylabs ~$6/GB, Decodo ~$2/GB — [DataImpulse](https://dataimpulse.com/blog/residential-proxy-pricing-comparison/); [HackerNoon](https://hackernoon.com/10-best-residential-proxies-for-developers-2026?embedable=true) (via search snippet)

### Inferences
- Self-scraping Naukri in late 2026 means headless browsers plus Indian residential IPs, i.e. the most expensive and brittle route; an Apify actor at about $1 per 1,000 jobs is cheaper than building this in-house.
- Realistic maintenance is ongoing part-time engineering (anti-bot changes on Naukri/LinkedIn several times a year); no source gave a measured breakage rate.

### Gaps
- No dated 2026 JobSpy issue thread on Naukri breakage was retrieved; breakage evidence is from Apify vendor pages.
- No Reddit/HN threads were surfaced by search.

---

## 4. Direct employer sources at scale (ATS feeds and career pages)

### Takeaway
Direct career-site crawling is the lowest-risk and highest-quality route (the link is the employer's own apply page), and public keyless JSON exists for Greenhouse, Lever, Ashby, SmartRecruiters, Workday (CXS), Keka and Zoho Recruit career sites; it yields roughly 265k–270k live India jobs per vendor claims, which is a fraction of the ~812k monthly India postings.

### Cited Findings
- Keyless JSON endpoints: Greenhouse boards-api.greenhouse.io/v1/boards/{board}/jobs; Lever api.lever.co/v0/postings/{company}?mode=json; Ashby api.ashbyhq.com/posting-api/job-board/{org}; SmartRecruiters api.smartrecruiters.com/v1/companies/{company}/postings (offset paging, limit 100). Article dated 2 Jul 2026 — [DEV Community](https://dev.to/scrapemint/every-major-ats-has-a-public-json-api-for-job-openings-nobody-uses-them-f9j)
- Workday: unauthenticated POST to /wday/cxs/{tenant}/{site}/jobs with a job-detail endpoint for descriptions; GET returns 400. Described by scraper vendors, not Workday docs — [Apify Workday actors](https://apify.com/bovi/workday-jobs-scraper.md) (via search snippet)
- Keka: public endpoint {tenant}.keka.com/careers/api/jobs/{portal}/active; robots reportedly allows /careers/ — [nexgenwatch/keka-jobs](https://apify.com/nexgenwatch/keka-jobs.md) (via search snippet)
- Zoho Recruit: public career sites at *.zohorecruit.com/jobs/Careers with structured job data embedded; the official API is OAuth and own-org only — [automation-lab actor](https://apify.com/automation-lab/zoho-recruit-jobs-scraper); [JobsPipe Zoho Recruit](https://jobspipe.dev/sources/zoho-recruit) (via search snippet)
- In TheirStack's India data, employer-direct sources are small: Workday 2.6%, Oracle Cloud 1.5%, SmartRecruiters 0.8%, Keka 0.4%, Workable 0.3% — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- India jobs obtainable from employer ATS/career sites: 270,000+ from 2,500+ employers (jobven); 265,000+ (pk07007, includes Infosys, Wipro, HCLTech, Accenture, Capgemini sites). Vendor claims — [jobven](https://apify.com/jobven/india-jobs); [pk07007](https://apify.com/pk07007/ats-jobs-api)
- ATS positioning in India: Darwinbox serves large enterprises; Keka is SMB/mid-market (73.8% of G2 reviews mid-market); Zoho Recruit is a standalone ATS used by in-house teams and staffing agencies; SuccessFactors, Workday and Oracle HCM compete at enterprise scale. Sources are vendor/comparison blogs — [PitchNHire](https://www.pitchnhire.com/comparisons/darwinbox-vs-keka); [G2](https://www.g2.com/compare/darwinbox-vs-keka-vs-greythr); [ThePeoplesBoard](https://www.thepeoplesboard.com/tools/top-15-ats-tools-in-india-2026/) (via search snippet)
- LLM page extraction cost: Firecrawl charges 1 credit per page plus 4 credits for JSON (LLM) extraction; Standard plan 100,000 credits at $83/month billed annually (pricing effective 4 Sep 2026) — [Firecrawl billing docs](https://docs.firecrawl.dev/billing.md); [Firecrawl pricing](https://www.firecrawl.dev/pricing) (via search snippet)
- Google's JobPosting structured data is the standard markup employers and boards add to job pages — [Google Search Central](https://developers.google.com/search/docs/data-types/job-posting)

### Inferences
- Cost per company per crawl: public JSON ATS endpoints cost only compute (one HTTP call per company per poll, effectively under $0.001); LLM extraction of non-standard career pages is about $0.004 per page at Firecrawl list price ($83 / 20,000 JSON pages), so a 5,000-company long tail with 5 pages each crawled daily is about $3,000/month — worth doing only for a curated list, and far cheaper if pages with JobPosting JSON-LD are parsed without an LLM.
- Direct sources will cover funded startups (Greenhouse/Lever/Ashby/Keka/Zoho), GCCs and MNCs (Workday/SuccessFactors/Oracle/iCIMS) and large IT services firms, but not the SMB, consultancy and walk-in inventory that exists only on Naukri/Indeed.
- Company-to-ATS mapping is the hard asset; fastest path is to buy it (Fantastic.jobs or the Apify ATS actors return the ATS and apply URL per job) and then poll those endpoints directly.

### Gaps
- No public JSON endpoint was confirmed for Darwinbox, SuccessFactors, Taleo/Oracle, iCIMS, Freshteam, Kula, Springworks, TurboHire, Skillate, PeopleStrong, Recruitee or Teamtailor in this pass.
- No market-share data on which ATS Indian startups, GCCs and IT-services firms use.
- No standalone company-to-ATS mapping list was identified.

---

## 5. How existing AI job-search products source jobs

### Takeaway
The products with the least platform conflict (HiringCafe, Simplify) index employer career pages directly; Jobright says it aggregates LinkedIn, Indeed and career pages. No cease-and-desist against any of these job-search products was found.

### Cited Findings
- HiringCafe: AI discovers employers, finds their careers pages and each opening, and keeps rechecking whether it is still posted; open-source LLMs extract fields such as salary and experience; employers cannot post directly. 6.1 million US postings from about 288,000 employers as of 7 Dec 2026; 2.45 million monthly active users in Nov 2026; $6.8M pre-seed led by Spark Capital (Sept 2026). 25.5% of a 200-listing sample was not on either of two major boards. No legal dispute mentioned — [Fortune, 22 Dec 2026](https://fortune.com/2026/12/22/hiringcafe-ali-mir-hidden-jobs-job-boards/)
- Simplify: most openings are taken directly from each company's own job board; checks career pages of 50,000+ companies every hour — [Simplify](https://simplify.jobs/) (via search snippet)
- Jobright: says inventory is aggregated from LinkedIn, Indeed, company career pages and more, refreshed every few minutes — [Jobright blog](https://jobright.ai/blog/jobright-vs-linkedin/) (via search snippet)
- LinkedIn enforcement targets profile-data resellers: Proxycurl (about $10M revenue) shut down in July rather than fight LinkedIn's suit; LinkedIn v. ProAPIs (N.D. Cal. 3:25-cv-08393, filed Oct 2025) ended in a consent judgment — [Bloomberg Law](https://news.bloomberglaw.com/ip-law/linkedin-battles-online-scrapers-in-perpetual-struggle-over-data); [Digital Policy Alert](https://digitalpolicyalert.org/change/21602-lawsuit-alleging-large-scale-scraping-of-linkedin-member-data-through-fake-accounts-linkedin-corporation-v-proapis-inc-and-others-case-no-525-cv-08393-pcp) (via search snippet)

### Inferences
- The HiringCafe model is replicable for India but the US-style ATS density is lower; an India version needs the board-derived layer as well.
- LinkedIn's litigation pattern (fake accounts, member profile data) is a different fact pattern from showing public job listings with a link back.

### Gaps
- Sourcing methods of Weekday, Job Scout (Gravity), Teal's job search and Wellfound were not found.
- The year of Proxycurl's shutdown is ambiguous in the search summary (July 2025 or July 2026).

---

## 6. Client-side approach: browser extension reading pages the candidate views

### Takeaway
A "save this job" extension lets the product capture Naukri/LinkedIn jobs the user is already viewing in their own session without server-side scraping, but LinkedIn's policy prohibits extensions that scrape or automate, and LinkedIn actively fingerprints extensions including Simplify, Teal and Huntr.

### Cited Findings
- LinkedIn policy: third-party software, including browser extensions, that scrapes, modifies the appearance of, or automates activity on LinkedIn is not permitted; users risk account restriction — [LinkedIn Help](https://www.linkedin.com/help/linkedin/answer/a1341387) (via search snippet)
- LinkedIn's page script checked for 6,236 browser extensions by probing extension resource files and sent results to its servers; LinkedIn told BleepingComputer the data is used to protect the platform — [BleepingComputer](https://www.bleepingcomputer.com/news/security/linkedin-secretely-scans-for-6-000-plus-chrome-extensions-collects-data) (via search snippet)
- Simplify, Teal and Careerflow (job-search aids) are on the scanned list; the list also includes Grammarly and Adobe Acrobat, so presence is not a ban; of 6,153 extensions in the Feb 2026 file, 2,544 were gone by 13 Nov — [La Growth Machine](https://lagrowthmachine.com/linkedin-chrome-extension-detection/) (via search snippet)

### Inferences
- The extension route shifts the act of access to the user (their own logged-in session, pages they chose to open), which is the same pattern Teal/Huntr/Simplify have run for years without reported action against them; it gives tracking and enrichment, not discovery, so it complements rather than replaces a feed.
- Keep it passive (read the open job page on user click; no background crawling, no auto-pagination, no messaging automation in the same extension) to stay closest to the tolerated pattern.

### Gaps
- No source describing exactly how Teal/Huntr/Simplify parse pages, and no report of Naukri's stance on extensions.

---

## 7. Legal and risk allocation in practice

### Takeaway
US rulings protect logged-out scraping of public pages from CFAA and (in Meta v. Bright Data) from terms that bind only logged-in users, but hiQ still lost on breach of contract; in India the one directly relevant decision is the 2005 Delhi High Court interim order restraining Bixee.com from deep-linking to and copying Naukri content. Buying from a vendor moves the scraping act, not the liability for your own use.

### Cited Findings
- Meta v. Bright Data (N.D. Cal., Jan 2024): summary judgment for Bright Data; Meta's terms covered only logged-in use and Meta did not prove logged-in scraping; Meta dropped the case in Feb 2024 — [TechCrunch](https://techcrunch.com/2024/01/24/court-rules-in-favor-of-a-web-scraper-bright-data-which-meta-had-used-and-then-sued); [TechCrunch Feb 2024](https://techcrunch.com/2024/02/26/meta-drops-lawsuit-against-web-scraping-firm-bright-data-that-sold-millions-of-instagram-records/) (via search snippet)
- X Corp v. Bright Data (N.D. Cal., May 2024): dismissed; Judge Alsup held X could not claim a copyright-owner's right to exclude over user content while keeping safe harbours — [CNBC](https://www.cnbc.com/2024/05/10/elon-musks-x-loses-lawsuit-against-bright-data-over-data-scraping.html) (via search snippet)
- hiQ v. LinkedIn ended in a Dec 2022 consent judgment: $500,000 against hiQ, permanent injunction, deletion of scraped data and code; the court had found LinkedIn's anti-scraping and fake-account terms enforceable; the Ninth Circuit's CFAA holding on public data was unaffected — [Proskauer](https://www.proskauer.com/blog/hiq-and-linkedin-reach-proposed-settlement-in-landmark-scraping-case); [ZwillGen](https://www.zwillgen.com/alternative-data/hiq-v-linkedin-wrapped-up-web-scraping-lessons-learned/) (via search snippet)
- Info Edge v. Bixee.com: Delhi High Court (reported 29 Dec 2005) restrained Bixee from deep-linking, copying, downloading and reproducing naukri.com content; Naukri had blocked Bixee's IPs, Bixee came back on other IPs, and Naukri sued for Rs 50 lakh in Nov 2005. Interim order; final outcome not found — [Business Standard](https://www.business-standard.com/article/economy-policy/hc-tells-site-not-to-use-naukri-com-content-105122901007_1.html); [Dataquest](https://www.dqindia.com/the-deep-linking-conundrum) (via search snippet)
- No Indian court ruling from 2025–2026 on scraping under s.43 was found; s.43 is compensatory, s.66 criminal only with dishonest/fraudulent intent; commentators treat hiQ and Ryanair v. PR Aviation as persuasive only — [LawRato](https://lawrato.com/indian-kanoon/civil-law/is-web-scraping-legal-in-india-what-a-business-can-and-cannot-collect-3192); [IAPP](https://iapp.org/news/a/scraping-public-data-in-india-innovation-enabler-or-privacy-threat-); [Advocate Gandhi](https://advocategandhi.com/data-scraping-in-india-legal-perspectives-risks-and-regulatory-framework-explained/) (via search snippet)
- Vendor contracts: liability depends on negotiated terms; standard vendor indemnities are narrow (often IP only), capped, and void if data is used beyond authorised scope — [ScrapeHero](https://www.scrapehero.com/data-notes/what-should-you-include-in-a-web-data-vendor-contract/); [ZwillGen](https://www.zwillgen.com/privacy/eight-clauses-in-data-agreements-you-should-avoid-if-you-can/) (via search snippet)
- Concrete vendor postures found: TheirStack permits public display and links each job to its origin ([TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset)); SerpApi offers up to $2M Legal Shield on $150+/month plans ([SerpApi pricing](https://serpapi.com/pricing)); an Apify India actor states the user is responsible for board terms and the DPDP Act ([tenfoldfleet](https://apify.com/tenfoldfleet/india-jobs-feed))
- Info Edge's other reported litigation is trademark-based (Naukrinews, Naukriyan, 2015–2026), not scraping — [LiveLaw](https://www.livelaw.in/delhi-high-court-bars-infringement-naukri-com-trademark); [Legal Era](https://www.legaleraonline.com/from-the-courts/delhi-high-court-cancels-naukriyan-trademark-holds-it-deceptively-similar-to-info-edges-naukri-mark-982288) (via search snippet)

### Inferences
- Who carries the risk, by route: employer ATS/career pages — minimal (employers want distribution); licensed aggregator APIs (Adzuna, Jooble, Careerjet, Talent.com) — none if attribution terms are followed; data vendors (TheirStack, Fantastic.jobs, Bright Data) — vendor carries the access/scraping act, startup carries display/use risk; Apify actors — startup is the party instructing the scrape; self-run scrapers — startup carries everything; extension — access is the user's, product carries inducement/ToS-interference risk.
- The Bixee facts (IP-block evasion plus building a competing recruiter marketplace on Naukri's database) are the pattern to avoid. A product that also sells to employers (the planned hiring side) looks more like Bixee than a pure candidate tool does, so Naukri-derived listings should be bought via a vendor, shown as facts with a link to the original, and removable on request.
- Practical mitigations that follow from the cases: logged-out only; never circumvent a block or CAPTCHA yourself; store structured facts (title, company, location, salary, date, URL) plus a short snippet rather than full descriptions from boards; always link to the source; prefer the employer's own URL when the same job exists there; publish a takedown contact and act within days; no Naukri/LinkedIn trademarks in branding.

### Gaps
- No evidence found of Info Edge suing a scraper or aggregator after Bixee (search surfaced none; absence is not proof).
- Final outcome of the Bixee suit not found.
- Bright Data's and Apify's general terms on customer indemnity were not read.

---

## 8. Partnership and affiliate-feed routes

### Takeaway
No public publisher/affiliate feed was found for Naukri, foundit, Shine, Apna, Internshala or Instahyre; the sanctioned feeds available to a startup are global aggregators (Jooble, Talent.com, Adzuna, Careerjet) that pay per click or allow display with attribution. Indeed's publisher route is closed.

### Cited Findings
- Naukri's XML feed is employer-side job posting (bulk posting into Naukri, contact xmlposting@naukri.com), not an outbound publisher feed; ATS partners get keys from the Naukri integration team — [Naukri RecruiterZone](https://recruiterzone.naukri.com/now-job-postings-using-xml-feeds/); [Greenhouse support](https://support.greenhouse.io/hc/en-us/articles/16297968058651-Naukri-integration) (via search snippet)
- Jooble affiliate programme: CPC with dynamic rates via Cuelinks (an Indian affiliate network); PPC/SEM/Google Ads traffic banned; custom XML feed, negotiable rates, net-45 payment per a third-party guide; operates in 66–69 countries — [Cuelinks](https://www.cuelinks.com/campaigns/jooble-affiliate-program); [Cavuno](https://cavuno.com/blog/affiliate-programs-for-job-boards) (via search snippet)
- Talent.com publisher programme: 30M+ jobs in 79 countries; XML feeds to be refreshed 3–4 times a day; API needs a publisher ID from an account manager; CPC rates not published — [Talent.com publishers](https://employers.talent.com/publishers); [Talent.com XML docs](https://www.talent.com/docs/talent-xml) (via search snippet)
- Indeed: the old Publisher job-search API is retired (2023 or 2024 depending on source; vendor blog, no official notice found); current Indeed APIs (Job Sync, Job Update) are for posting jobs into Indeed; from 31 Mar 2026 single-source XML feeds lose free visibility where an Indeed Apply-integrated ATS exists — [JobsPipe](https://jobspipe.dev/blog/indeed-publisher-api); [Indeed India help](https://in.indeed.com/help/employers/articles/single-source-feed-policy-effective-march-31-2026) (via search snippet)
- Adzuna has an India site (adzuna.in) and operates in 19 countries — [Wikipedia](https://Www.wikipedia.org/wiki/Adzuna); [YourStory 2014](https://yourstory.com/2014/01/job-search-adzuna) (via search snippet)

### Inferences
- Aggregator feeds are a zero-risk backfill and a small revenue line (CPC), but the apply link goes through the aggregator's redirect, so they work against the "direct apply link" promise; use them only where no direct or vendor record exists.
- A Naukri/foundit data partnership is a business-development task for after traction; the planned employer-side marketplace makes the startup a competitor, which lowers the odds.

### Gaps
- No evidence either way on partner APIs at foundit, Shine, Apna, Internshala, Instahyre or JobHai.
- Adzuna/Careerjet India listing counts and any India CPC rates not found.

---

## 9. Dedup and quality

### Takeaway
Cross-source dedup needs a hybrid of exact keys, fuzzy text and embeddings; consultancy reposts of the same requirement under different company names are not solved even by the vendors.

### Cited Findings
- No single method works: combining string comparison, text embeddings and skill lookup lists performs much better than any alone; title/description/company matching alone is unreliable — [Engelbach et al., arXiv 2406.06257](https://arxiv.org/abs/2406.06257)
- Two-stage pipeline: embedding-based candidate filtering, then LLM validation of candidate pairs — [Thivaios et al., MDPI Information 17(3) 233](https://www.mdpi.com/2078-2489/17/3/233) (via search snippet)
- Simple production rule used by an India feed: match on company + title + first location posted within 7 days — [tenfoldfleet actor](https://apify.com/tenfoldfleet/india-jobs-feed)
- TheirStack merges the same role across boards but not staffing/IT-services reposts under different company names; notes much Indian volume is staffing firms hiring against client demand — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- Expiry signals available off the shelf: Fantastic.jobs Expired Jobs API ($95+ plans); jobven closes a job about 30 days after last seen; HiringCafe rechecks each posting — [Fantastic.jobs](https://fantastic.jobs/api); [jobven](https://apify.com/jobven/india-jobs); [Fortune](https://fortune.com/2026/12/22/hiringcafe-ali-mir-hidden-jobs-job-boards/)

### Inferences
- Recommended pipeline: (1) canonicalise company (domain) and location; (2) exact key on employer apply URL / ATS job ID; (3) blocking on company + normalised title + city within 14 days; (4) embedding similarity on description within blocks; (5) LLM check only for borderline pairs. Prefer the employer-direct record as canonical and attach board URLs as alternates.
- Stale detection: last-seen timestamp per source, daily HEAD/GET on the apply URL for jobs shown to users, hide after 30 days unseen. Consultancy detection: flag companies whose postings name a "client", post identical descriptions across cities, or are classified as staffing; show them under a separate label.
- Effort: roughly 3–4 engineer-weeks for a first version, then ongoing tuning.

### Gaps
- No aggregator engineering write-up on stale/ghost-job detection was found; effort estimate is judgement, not sourced.

---

## 10. Recommended layered sourcing stack for an India launch (ranked routes, coverage, cost)

### Takeaway
Rank: (1) employer ATS/career pages direct, (2) a licensed multi-source vendor (TheirStack, with Fantastic.jobs as ATS specialist), (3) Google Jobs via SERP API at query time, (4) Apify actors for India-only boards, (5) aggregator affiliate feeds as backfill, (6) user-side extension for capture, (7) self-run scrapers last. Estimated data spend is about $300–600/month at pilot, $1,500–2,500 at 10k users and $4,000–8,000 at 100k users, excluding engineering salaries.

### Cited Findings
- India market size anchor: about 812k new postings/month (Nov 2026) across 28,872 sources — [TheirStack India](https://theirstack.com/en/job-postings-data/india)
- Unit prices used: TheirStack $225/100k, $799/500k, $1,399/1M, $2,300/2M jobs — [TheirStack pricing](https://theirstack.com/en/pricing?tab=dataset); Fantastic.jobs $175/50k, $500/250k — [Fantastic.jobs](https://fantastic.jobs/api); India boards actor $1.80 per 1,000 — [tenfoldfleet](https://apify.com/tenfoldfleet/india-jobs-feed); Naukri actors about $1 per 1,000 — [mlg14](https://apify.com/mlg14/naukri-scraper); DataForSEO $0.60 per 1,000 SERPs — [DataForSEO](https://dataforseo.com/pricing/serp/google-jobs-serp-api); SerpApi $150/15k with Legal Shield — [SerpApi](https://serpapi.com/pricing); Firecrawl 5 credits per LLM-extracted page, $83/100k credits — [Firecrawl billing](https://docs.firecrawl.dev/billing.md)

### Inferences

**Route ranking (coverage / reliability / who carries risk)**

| Rank | Route | India coverage | Reliability | Cost | Risk carrier |
|---|---|---|---|---|---|
| 1 | Own polling of public ATS endpoints + JobPosting-markup career pages | ~265k–270k live jobs (startups, GCCs, MNCs, IT majors) | High (stable JSON) | Compute only; LLM pages ~$0.004 each | Minimal |
| 2 | TheirStack API (Indeed + Naukri + LinkedIn + ATS, deduped) | ~812k new/month | High; vendor absorbs breakage | $1.15–$9 per 1k jobs | Vendor scrapes; you carry display risk |
| 2b | Fantastic.jobs (ATS + LinkedIn/Wellfound/YC, expired-jobs API) | India share unpublished | High | $1.40–$9 per 1k | Same as above |
| 3 | Google Jobs SERP API at query time | Unknown Naukri share; strong for employer sites/LinkedIn | Medium-high | $0.60–$25 per 1k queries | SERP vendor; SerpApi $2M shield |
| 4 | Apify actors: foundit, Instahyre, Cutshort, Hirist, IIMJobs, Internshala, Naukri | Fills boards vendors miss | Medium-low (tiny user bases) | $0.3–$2 per 1k | You (actor terms say so) |
| 5 | Jooble / Talent.com / Adzuna / Careerjet feeds | Broad but low quality, redirect links | High | Free or pays CPC | None if terms followed |
| 6 | Browser extension "save job" | Whatever users view | High | Build cost only | User access; product ToS exposure on LinkedIn |
| 7 | Self-run JobSpy/headless + residential proxies | Any | Low | Proxies $2–6/GB + engineer time | You, fully |
| 8 | Direct Naukri/foundit partnership | Best | n/a | Negotiated | None — no public programme found |

**Stack and monthly data cost at three scales (arithmetic from the unit prices above)**

- Pilot (up to ~1k users; tech/product/startup/GCC roles in 5–6 metros; ~100k jobs/month): TheirStack 100k credits $225; own polling of ~2,000 ATS boards (compute ~$50); India boards actor ~30k jobs $55; Google Jobs on demand via DataForSEO or SerpApi Developer $10–75. Total about $350–600/month. Expected coverage: most startup/GCC/MNC roles plus the Naukri/Indeed/LinkedIn-derived records in the chosen categories.
- 10k users (all white-collar categories, top 20 cities; ~400–500k jobs/month): TheirStack 500k $799; Fantastic.jobs 50k–100k for expiry signals and direct apply URLs $175–250; Apify India boards + Naukri top-ups ~200k jobs $200–400; SerpApi Production (Legal Shield) $150–275; crawl/LLM extraction for a curated 1,000-company long tail ~$200–600. Total about $1,500–2,500/month.
- 100k users (full India feed incl. tier-2 cities and blue/grey collar; ~1M+ jobs/month with refreshes): TheirStack 1M–2M $1,399–2,300 (or negotiate the dataset with daily files); Fantastic.jobs 250k $500; Apify actors ~$500–1,000; SERP API 100k–250k queries $725–1,475 (or DataForSEO ~$60–150); in-house ATS crawler for 5–10k companies with LLM extraction $500–2,500; proxies/infrastructure $300–500. Total about $4,000–8,000/month, plus 1–2 engineers on ingestion, dedup and quality.

**Operating rules that keep the stack defensible**
- Canonical record = employer's own apply URL wherever it exists; board URL only as fallback.
- Never run logged-in or block-evading scrapers in-house; keep Naukri/LinkedIn-derived data arriving only through a vendor contract.
- Store facts and a short snippet for board-derived jobs; full description only for employer-direct jobs.
- Takedown address and source attribution on every listing.
- Before committing, run a one-week bake-off: pull the same 20 India queries from TheirStack, Fantastic.jobs, one Naukri actor and Google Jobs, and measure overlap, freshness and dead-link rate.

### Gaps
- Coverage percentages per layer are estimates; no independent measurement of India overlap between TheirStack, Fantastic.jobs and Google Jobs exists in the sources.
- Blue-collar/gig inventory (Apna, WorkIndia, JobHai) is not covered by any vendor found; relevant to the wider "hire anyone" marketplace scope.
- Cost totals are arithmetic from list prices as of 25 Dec 2026 and exclude GST, engineering salaries and LLM costs for matching/ranking.
