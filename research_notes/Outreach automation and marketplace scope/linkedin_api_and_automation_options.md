# LinkedIn: official APIs, automation tools, and options for in-product messaging (as of 25 Dec 2026)

Reading guide. Each finding is tagged by evidence class: **[OFFICIAL]** = LinkedIn / Microsoft Learn documentation or LinkedIn statement; **[VENDOR]** = a tool maker's own docs or marketing (self-interested); **[COMPETITOR]** = a blog by a company selling an alternative (self-interested, often unsourced); **[PRESS]** = news outlet; **[ANECDOTE]** = forum/practitioner report. Anything I could not source in this session is in "Gaps", including several points that are widely repeated background knowledge but were not verified here.

---

## 1. Official LinkedIn API products: what each allows, and is there any official member-to-member messaging, InMail, invitation, connections or inbox endpoint?

### Takeaway
No official LinkedIn API product available to a startup lets an app send member-to-member messages, InMail or connection requests, or read a member's inbox on demand. The only official routes that touch a member's connections or messages are (a) the DMA Member Data Portability API, read-only and restricted to members located in the EEA and Switzerland, (b) page-mailbox read APIs under DMA, and (c) compliance archiving for regulated firms. LinkedIn's help page explicitly classes giving a tool your credentials or session tokens as prohibited.

### Cited Findings
- **[OFFICIAL]** LinkedIn's "prohibited software and extensions" help page says it does not permit unauthorised third-party software "including crawlers, bots, and browser plug-ins/extensions" that copy data or automate activity; it lists as prohibited "using bots to add contacts, send messages", bypassing usage limits, and giving a tool your login credentials or session tokens instead of standard authorisation. Stated consequences: "degraded user experience, restricted functionality, or account restriction". It tells developers to connect through official APIs and approved partner workflows. — [LinkedIn Help a1341387](https://www.linkedin.com/help/linkedin/answer/a1341387)
- **[COMPETITOR, citing official]** User Agreement section 8.2 prohibits bots and automated methods for accessing the service, adding contacts or sending messages. — [Getcleed](https://www.getcleed.com/blog/linkedin-automation-crackdown-2026)
- **[OFFICIAL, weak]** A Microsoft Learn Q&A answer (AI-assisted, not formal documentation) states LinkedIn's public APIs do not expose a general-purpose messaging API for sending or automating DMs. — [Microsoft Learn Q&A](https://learn.microsoft.com/en-us/answers/questions/5821958/linkedin-api)
- **[OFFICIAL] Member Data Portability (Member) API (DMA).** Built in response to the EU Digital Markets Act. Scope `r_dma_portability_self_serve`. "At this time, this feature is available only for LinkedIn members located in the European Economic Area and Switzerland, so only those members are able to consent and generate an access token." Self-serve: create a developer app against LinkedIn's default "Member Data Portability (Member) Default Company" page, accept terms, access is granted. Two APIs: Member Snapshot (point-in-time data by domain, including history) and Member Changelog (interaction events from the moment of consent, queryable for the last 28 days only). Read-only. Docs last updated 15 Apr 2026, versions through 2026-11. — [Microsoft Learn: Member Data Portability (Member)](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-member)
- **[OFFICIAL] Pages Data Portability API (DMA).** Read-oriented endpoints for a company page's mailbox (threads and messages). Page-scoped, not member-to-member. — [Microsoft Learn: Pages Data Portability overview](https://learn.microsoft.com/en-us/linkedin/dma/pages-data-portability-overview)
- **[OFFICIAL] Compliance Events / Messages API.** Surfaces members' messaging activity for archiving by regulated-industry customers; it is an archive feed, not a send channel. — [Microsoft Learn: Compliance messages reference](https://learn.microsoft.com/en-gb/linkedin/compliance/integrations/compliance-events/resource-references/messages); [Compliance release notes](https://learn.microsoft.com/en-us/linkedin/compliance/release-notes)
- **[OFFICIAL] Sales Navigator Application Platform (SNAP).** Microsoft Learn states LinkedIn is "not currently accepting new partners for access to the LinkedIn Sales Navigator API" and that all integrations must be built by approved SNAP partners; LinkedIn's partner page says it is "currently not accepting new applications for the SNAP program". No reopening date. — [Microsoft Learn: Sales](https://learn.microsoft.com/en-us/linkedin/sales/); [LinkedIn sales partners page](https://business.linkedin.com/sales-solutions/partners)
- **[OFFICIAL] Marketing / Community Management.** The developer product catalog lists marketing-oriented products (pages/communities, advertising). — [LinkedIn product catalog](https://developer.linkedin.com/product-catalog); [Community Management overview](https://learn.microsoft.com/ru-ru/linkedin/marketing/community-management/community-management-overview?view=li-lms-2024-07)
- **[OFFICIAL] Talent Solutions** (covered in section 2): Apply Connect, Apply with LinkedIn, Job Posting API, CRM Connect, Recruiter System Connect. None is a messaging API. — [Microsoft Learn: Talent Solutions overview](https://learn.microsoft.com/en-us/linkedin/talent/)
- **[VENDOR]** Unipile states that LinkedIn (and WhatsApp, Instagram) "are reached by reverse engineering on user-connected accounts, since no official API covers these use cases". — [unipile.com/llms.txt](https://unipile.com/llms.txt)

### Inferences
- The capability matrix for a new startup in late 2026 is effectively: identity (OIDC) yes; posting on the member's behalf (Share) yes; page management/ads by approval; everything involving person-to-person messaging, invitations, connections list, inbox: no official route outside the EEA-only read-only portability API.
- The DMA portability API is the single official, ToS-clean way to read a consenting member's own LinkedIn data programmatically, but it is useless for an India-located user base because consent generation is geo-restricted to EEA/Switzerland members. It is also read-only, so it could never send.
- Because LinkedIn's help page names "giving a tool your login credentials or session tokens" as prohibited, every cloud automation tool and every Unipile-type API is, by LinkedIn's own published definition, an unauthorised tool, regardless of volume.

### Gaps
- Not verified this session (background knowledge only, treat as unconfirmed): exact current scopes for Sign in with LinkedIn (`openid profile email`) and Share on LinkedIn (`w_member_social`); whether Community Management API includes any page-messaging write endpoint; Lead Sync and Sponsored Messaging/Conversation Ads specifics; Learning API; Talent Hub status; the history of the legacy v1 Messaging API (commonly reported as restricted to partners in 2015 and later withdrawn). The Compliance release notes still reference a "messaging between connections" v1 doc, but I did not confirm dates.
- Which data domains the Member Snapshot API returns (whether it includes connections, invitations and inbox messages) was not confirmed; the overview page names only "Account History, Articles, Posts" as examples. The Member Snapshot API reference page should be read before relying on it.
- No official document states in one sentence "there is no member messaging API"; the conclusion rests on the absence of any such product in the catalog plus the help-page prohibition.

---

## 2. Hiring-side product: what can a recruiter-facing startup do officially?

### Takeaway
The official hiring-side integrations are built for ATS vendors and job distributors serving customers who already pay for LinkedIn Recruiter or Jobs; they cover job ingestion, apply flows and candidate sync, not messaging. Access is by partner application with no guaranteed acceptance, and LinkedIn says it prioritises integrations that serve its Recruiter and Jobs customers.

### Cited Findings
- **[OFFICIAL] Apply Connect:** ATS integration letting job seekers apply to customer jobs without leaving LinkedIn and optionally stay informed after applying; customers with Recruiter Corporate or Recruiter Professional Services licences also get LinkedIn data in their ATS to evaluate applicants. A variant "Apply Connect with Verifications" exists. — [Microsoft Learn: Talent Solutions](https://learn.microsoft.com/en-us/linkedin/talent/)
- **[OFFICIAL] Apply with LinkedIn (AWLI):** lets candidates on a customer's career site prefill an application from their LinkedIn profile (name, contact, location, employers, education). — [Microsoft Learn: Talent Solutions](https://learn.microsoft.com/en-us/linkedin/talent/)
- **[OFFICIAL] Job Posting API:** jobs created on an ATS, company site or job board can be ingested by LinkedIn; offered to customers, partner ATSs and job distributors. — [Microsoft Learn: Talent Solutions](https://learn.microsoft.com/en-us/linkedin/talent/)
- **[OFFICIAL] Recruiter System Connect (RSC):** synchronises candidate information between an ATS and LinkedIn Recruiter. **CRM Connect:** export member profiles from Recruiter to an external CRM and view CRM activity inside Recruiter. — [Microsoft Learn: Talent Solutions](https://learn.microsoft.com/en-us/linkedin/talent/)
- **[OFFICIAL]** Talent release notes (latest version 2026-03, with May 2026 updates): Easy Apply is fully deprecated and its APIs removed; unversioned (v2) API deprecation deadlines pushed to July 2028; partners told to contact their LinkedIn Business Development contact before migration work. A March 2024 note said LinkedIn was not supporting new AWLI partners while building a new version; no later note found confirming that pause ended. — [Talent release notes](https://learn.microsoft.com/en-in/linkedin/talent/release-notes)
- **[OFFICIAL]** The ATS partner application page says LinkedIn prioritises integrations that serve Recruiter and Jobs customers and, given a high volume of inquiries, cannot promise a formal agreement with every interested party. — [LinkedIn ATS partner application](https://business.linkedin.com/hire/ats-partners/partner-application)
- **[VENDOR]** Unipile's unofficial API exposes Recruiter features (hiring projects, InMail, talent pool, candidate search) and company-page job posting, applicant lists and resume downloads through a connected account; Recruiter Lite profile retrieval has "an official limit of 2000"; Recruiter limits simultaneous sessions, forcing reconnects. — [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/); [Unipile provider limits](https://developer.unipile.com/docs/provider-limits-and-restrictions)

### Inferences
- A new two-sided marketplace is a weak fit for the Talent partner programme at launch: the programme is oriented to ATS vendors whose customers hold Recruiter licences. Job Posting API (as a job distributor/ATS) is the most plausible official integration for the hiring side once there is real employer volume; RSC/CRM Connect only matter if the startup's employer customers own Recruiter seats.
- For a household or small employer ("hire a gardener") LinkedIn's official stack is irrelevant; those users do not have Recruiter seats and the target workers are mostly not reachable on LinkedIn.
- InMail to non-connections is only officially possible inside LinkedIn's own Recruiter / Sales Navigator / Premium interfaces; no partner API sends it.

### Gaps
- Partner approval timelines, minimum customer counts, and commercial terms for Job Posting API, Apply Connect and RSC are not published; I found no dated 2026 figures. Requires contacting LinkedIn Business Development.
- Whether the AWLI new-partner pause (March 2024) is still in force in late 2026 is unconfirmed.
- Premium Job Posting and Talent Hub: no current documentation found in this session.

---

## 3. How the existing automation tools actually work (extensions, cloud tools, developer APIs)

### Takeaway
All of them act as the logged-in user, never through an official API: extensions drive LinkedIn's web app inside the user's own browser; cloud tools and developer APIs replay the user's session (credentials or cookies) from remote infrastructure. Unipile is the reference developer API: full messaging, invitations, InMail, inbox sync and webhooks at about EUR 5 per connected account per month, and it openly states it works by reverse engineering.

### Cited Findings
**Architecture classes**
- **[COMPETITOR]** Tools are split into "cookie-replay" cloud tools (HeyReach, PhantomBuster, Expandi, Dripify named) and plain browser extensions (Dux-Soup, Waalaxy named); detection discussion centres on cookie replay, datacentre vs residential IPs and headless/webdriver tells. — [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban)
- **[VENDOR/ANECDOTE]** HeyReach co-founder stated on X that the product "doesn't use any LinkedIn APIs". — reported in [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban)
- **[PRESS/OFFICIAL]** LinkedIn's site runs a script (internally "Spectroscopy") that probes for installed Chrome extensions by requesting static resources tied to specific extension IDs; LinkedIn confirmed the detection and said it is used to find extensions that scrape or otherwise violate its terms (detail in section 5). This is the specific technical exposure of the extension class. — [BleepingComputer](https://www.bleepingcomputer.com/news/security/linkedin-secretely-scans-for-6-000-plus-chrome-extensions-collects-data); [SecurityWeek](https://www.securityweek.com/browsergate-claims-of-linkedin-spying-clash-with-security-research-findings/)

**Unipile (developer API)**
- **[VENDOR] Capabilities:** send and reply to messages; send InMail; list chats/messages/attendees; read receipts and reactions; send and receive attachments; **send voice notes**; embedded video; send/cancel invitations and handle received ones; track acceptances; list connections ("relations"), followers, sent and received invitations; retrieve profiles; people search; posts/comments/reactions; Recruiter and Sales Navigator features; company-page messaging. Webhooks: account status, new messages, reactions/reads; a `new_relation` webhook is referenced in the limits doc for accepted invitations. — [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/); [Unipile provider limits](https://developer.unipile.com/docs/provider-limits-and-restrictions)
- **[VENDOR] Auth:** white-label "Hosted Auth" flow, or custom auth using credentials, cookies, or your own Chrome extension. "Built-in proxy and quota management" is claimed without detail. — [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/)
- **[VENDOR] Pricing:** EUR 49/month (USD 55) base for up to 10 linked accounts; then per account per month EUR 5.00 (11-50), 4.50 (51-200), 4.00 (201-1,000), 3.50 (1,001-5,000), 3.00 (5,001+). Unlimited API calls. Billed post-paid on peak simultaneous linked accounts per 30 days. 7-day free trial. — [unipile.com/llms.txt](https://unipile.com/llms.txt)
- **[VENDOR] Recommended limits:** paid active account 80-100 invitations/day and about 200/week; free account about 5 invitations/month with a note, about 150/week without a note; note length 300 characters paid, 200 free; default 100 per action per day per account (covers messages); about 100 profile retrievals/day; InMail 30-50/day, free InMail to open profiles max 800/month; space calls randomly across working hours; start new or inactive accounts low; accounts under about 150 connections may have invitation delivery problems; do not poll relations hourly; limit-hit returns `422 cannot_resend_yet`. — [Unipile provider limits](https://developer.unipile.com/docs/provider-limits-and-restrictions)
- **[VENDOR] Scale and reliability claims:** "6,000+ companies"; "99.9% platform uptime over 24 months"; partner logos shown include Lemlist, Reply.io, Zendesk, Relevance AI, Recruit CRM, Y Combinator; status page at status.unipile.com; SOC 2 (effective 19 Oct 2025), French company, GDPR processor. — [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/); [unipile.com/llms.txt](https://unipile.com/llms.txt)
- **[VENDOR] Legal stance:** not affiliated with or endorsed by LinkedIn; customers are responsible for configuring use in line with third-party platform terms; Unipile imposes no message limits of its own; "Does not publish an account-ban rate"; frames its design as following DMA interoperability principles. — [unipile.com/llms.txt](https://unipile.com/llms.txt); [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/)

**Other developer APIs (all figures from comparison blogs dated Aug-Oct 2026, several written by competitors; verify on vendor pricing pages)**
- **Linked API:** LinkedIn-only, per-seat pricing reported as USD 69/seat monthly (USD 49 on annual), higher tier USD 99 (USD 74 annual) adding Sales Navigator actions; described as running an owned cloud browser per account. — [Swarmhit](https://www.swarmhit.com/blog/unipile-vs-linked-api); [Linked API vs Unipile](https://linkedapi.io/vs/unipile)
- **ConnectSafely:** reported from USD 10/month per connected account, with other tiers USD 29-159; publishes a "send message with typing indicator" endpoint. — [gtm-api.com](https://gtm-api.com/linkedin-api-pricing/); [ConnectSafely docs](https://connectsafely.ai/docs/api/linkedin-messaging/post-messaging-send-with-typing-send-message-with-typing)
- **BeReach:** a finished outreach product with API/MCP, reported from EUR 99/month, or pay-as-you-go from EUR 10. — [BeReach](https://bereach.ai/tool-comparison/unipile-alternatives)
- **Open-source browser-driven MCP servers** exist that send LinkedIn messages by driving the web UI; a GitHub issue shows one breaking because LinkedIn stopped rendering a page section the tool depended on. — [GitHub issue](https://github.com/stickerdaniel/linkedin-mcp-server/issues/1000)

### Inferences
- "Bulk-message my own connections" tools work in one of two ways: an extension clicks through the messaging UI (or calls the same internal endpoints the web app calls) in the user's logged-in tab; or a cloud service holds the user's session and does the same from a remote browser/IP. Neither has any permission from LinkedIn; they work because they are indistinguishable enough from the user.
- For this product, Unipile covers every requested LinkedIn feature, including voice notes and reply webhooks, at a marginal cost near EUR 5 (about INR 450-500) per connected user per month. That is material against Indian consumer price points if every free user connects LinkedIn; it argues for gating the connection behind a paid tier.
- Dependency chain risk: a product built on Unipile inherits (a) LinkedIn UI/endpoint changes, (b) Unipile's own enforcement exposure, and (c) the account risk of every end user.

### Gaps
- Not verified this session: the specific mechanism names commonly cited (private "Voyager" API, `li_at` session cookie, dedicated residential proxy per account) for each named cloud tool (Expandi, HeyReach, Dripify, La Growth Machine, Lemlist, Skylead, MeetAlfred, Salesflow, Botdog) and each extension (Linked Helper, Dux-Soup, Waalaxy, Octopus CRM, PhantomBuster). The cloud vs extension split is sourced only from competitor blogs.
- Unipile's handling of 2FA/OTP checkpoints in hosted auth, and what proxy/IP it assigns per account, are not described on the pages read.
- No independent uptime or breakage history for Unipile found; the 99.9% figure is self-reported. No independent confirmation of named customers building on it beyond logos.
- Edges/Captain Data, LiSeller, PhantomBuster API and Apify message-sending actors were not researched.

---

## 4. Observed operating limits in 2026 and what triggers restrictions

### Takeaway
LinkedIn publishes very few numbers: the only confirmed ones are 5 personalised invitation notes per month for free accounts and that a weekly invitation limit exists for all tiers. Everything else (about 100-200 invites/week, about 100 messages/day) is vendor convention. Restriction-rate figures circulating in 2026 (40% of tool users, 15 million accounts) are unsourced vendor claims.

### Cited Findings
- **[OFFICIAL]** Free/Basic members can add a personalised message to 5 connection requests per month; Premium members can send unlimited personalised invitations. LinkedIn does not publish a weekly invitation number. — [LinkedIn Help: invitation limit](https://www.linkedin.com/help/billing/answer/a550555)
- **[VENDOR]** Practical weekly invitation cap is about 100-200 with no official figure; HeyReach's help centre uses about 100 connection requests/week and auto-freezes near 200 actions/day; LinkedIn Help is cited as saying the weekly limit applies to all tiers including Sales Navigator. Some vendors claim Premium raises the cap; others say it does not: contested. — [dev.to guide](https://dev.to/michael_harris/linkedin-101-the-ultimate-guide-to-weekly-invitation-limits-in-2026-1dap); [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban); [Overloop](https://overloop.com/blog/linkedin-limits)
- **[VENDOR]** Unipile: paid accounts 80-100 invites/day, about 200/week; free about 150/week without note; note 200 chars free, 300 paid; 100 messages/day default; InMail credits by plan ("Career subscriptions start with 5 InMails per month"); up to 800 free open-profile InMails/month; risk factors named: regular-interval calls, new/inactive accounts ramping fast, fake accounts, under about 150 connections. — [Unipile provider limits](https://developer.unipile.com/docs/provider-limits-and-restrictions)
- **[VENDOR]** Hitting the weekly limit shows "You've reached the weekly invitation limit" and blocks invitations for roughly a week. — [Snov.io](https://snov.io/blog/linkedin-invitation-limit/)
- **[VENDOR, self-reported]** HeyReach reported 10.7M connection requests at a 21.3% acceptance rate across its customers. — via [Getcleed](https://www.getcleed.com/blog/linkedin-automation-crackdown-2026)
- **[OFFICIAL]** LinkedIn job-search safety update (2026): 99.5% of detected fake accounts stopped proactively; 98.7% of detected spam and scam content removed by automated defences before members see it (reporting period not stated). — [LinkedIn News](https://news.linkedin.com/2026/LinkedIn-Job-Search-Safety-Pulse)
- **[OFFICIAL, older]** Jul-Dec 2023: automated defences blocked 90.5% of caught fake accounts; 99.6% stopped before a member report. — [LinkedIn DSA risk report 2024](https://content.linkedin.com/content/dam/help/tns/en/2024_LinkedIn_DSA_SRA_Report_23_Aug_24.pdf)
- **[SECONDHAND]** H2 2025 Community Report: 97.8% of stopped fake accounts caught by automated systems, 99.7% before a member report; 80.6M fake accounts blocked at registration in H2 2024 (Rest of World). — [Recurpost](https://blog.recurpost.com/?p=35); [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban); primary: [LinkedIn Community Report](https://about.linkedin.com/transparency/community-report)
- **[COMPETITOR, unsourced]** "About 40% of accounts running HeyReach, Expandi, Dripify or Waalaxy" picked up restrictions Jan-Mar 2026 (analysis unnamed); appeal turnaround 3-5 business days; appeal success 92% for excessive connection requests, 12% for multiple accounts. Another vendor claims "more than 15 million accounts restricted in Q1 2026". None has a verifiable source. — [Getcleed](https://www.getcleed.com/blog/linkedin-automation-crackdown-2026); [Sera AI](https://www.seraleads.com/blogs/linkedin-automation-dying-2026)
- **[ANECDOTE]** July 2026 r/socialmedia thread: a user automating connection requests with an extension was restricted within a week; a reply argued the extension itself, not the 60-70/day volume, was the cause; another commenter reported a year of tool use at "safe" limits with no problem. — summarised at [HeyReagent](https://heyreagent.com/linkedin-account-restricted-reddit)

### Inferences
- LinkedIn's transparency reports count fake accounts and spam, not real members restricted for automation; there is no official denominator, so no trustworthy restriction rate exists. Any percentage quoted to the founder should be treated as marketing.
- The free-account cap of 5 personalised notes per month is the binding constraint for a job seeker: most Indian job seekers are on free accounts, so "connection request with a tailored note to the hiring manager" works about five times a month unless the user pays for Premium. Blank invitations followed by a message after acceptance, or messaging existing 1st-degree connections, are the uncapped paths.
- A first restriction is generally described as temporary and appealable, with repeat or multi-account violations far less recoverable; this matches the (unsourced) appeal-success pattern but is not officially documented.

### Gaps
- No official numbers for: weekly invitation cap, daily message cap to 1st-degree connections, message-request limits, or how acceptance rate feeds enforcement.
- What a first restriction looks like (temporary lock, ID verification, permanent) is described only in vendor blogs; LinkedIn's help page lists only "degraded experience, restricted functionality, or account restriction".
- Free "message the hiring team"/open-profile allowances for free accounts in 2026 not confirmed.

---

## 5. LinkedIn enforcement against tool makers, 2025-2026

### Takeaway
Lawsuits have targeted data scrapers running fake accounts (Proxycurl, ProAPIs); against outreach-automation vendors LinkedIn has used platform measures instead: removing company pages, restricting executives' profiles, and detecting extensions. I found no lawsuit against an outreach-automation vendor. HeyReach and Unipile were still selling LinkedIn automation after these actions.

### Cited Findings
- **[PRESS/COMPETITOR]** LinkedIn sued Proxycurl (LinkedIn Corp. v. Nubela Pte. Ltd., N.D. Cal., No. 3:25-cv-00828) in January 2025, alleging hundreds of thousands of fake accounts and millions of scraped profiles; Proxycurl shut down in July 2025; LinkedIn said the case resolved on 28 July 2025 under a permanent injunction requiring deletion of data and customer notification. — [Proxycurl shutdown post](https://nubela.co/blog/goodbye-proxycurl/); [AdNews](https://www.adnews.com.au/news/linkedin-files-lawsuit-against-data-scraping-company); [Settlement Insight](https://settlementinsight.com/linkedin-scraping-lawsuit)
- **[SECONDARY]** LinkedIn also sued ProAPIs; listed alongside Proxycurl and hiQ as scraping enforcement. Details and outcome not found. — [Settlement Insight](https://settlementinsight.com/linkedin-scraping-lawsuit)
- **[SECONDARY, citing MarTech 2025]** March 2025: LinkedIn cut platform access for Apollo.io and Seamless.ai and deleted their company pages. — [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban)
- **[COMPETITOR + VENDOR statement]** 25 March 2026: LinkedIn removed HeyReach's company page (about 16,400 followers) and restricted executives' personal profiles (CEO, CTO, CRO, CMO reported). LinkedIn gave no public reason. HeyReach told customers "Your automations are running exactly as before"; its co-founder called the restrictions "temporary". A competitor's claim that HeyReach later cut LinkedIn functionality is disputed by another source noting HeyReach's pricing page still sells LinkedIn senders. — [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban); [Getcleed](https://www.getcleed.com/blog/linkedin-automation-crackdown-2026); [Overloop](https://overloop.com/blog/heyreach-review); [AIwithKay](https://aiwithkay.com/blog/heyreach-review-2026)
- **[PRESS] "BrowserGate", published about 4-5 April 2026 by Fairlinked e.V.** (an association of commercial LinkedIn users): LinkedIn's site probes for 6,000+ Chrome extensions (reported counts 6,167 to 6,236, up from about 2,000 in 2025 and 461 in 2024) and collects device characteristics (CPU class, memory, screen, timezone, battery, storage). BleepingComputer verified the scanning independently. LinkedIn confirmed extension detection, said it targets extensions that scrape data or violate its terms, and linked the report to the developer of the Teamfluence extension, whose account it had restricted. A German court reportedly ruled for LinkedIn in a related matter (details unconfirmed). Security researchers quoted by SecurityWeek called the "spying" framing overstated: it is a known JavaScript technique for testing whether a given extension is present. The link between detection results and enforcement against individual users "has not been verified". — [BleepingComputer](https://www.bleepingcomputer.com/news/security/linkedin-secretely-scans-for-6-000-plus-chrome-extensions-collects-data); [Tom's Hardware](https://www.tomshardware.com/software/browsers/linkedin-scans-visitors-browsers-for-over-6000-chrome-extensions-and-collects-device-data); [SecurityWeek](https://www.securityweek.com/browsergate-claims-of-linkedin-spying-clash-with-security-research-findings/); [The Next Web](https://thenextweb.com/news/linkedin-browsergate-extension-scanning-privacy-fingerprint)
- **[COMPETITOR, citing BrowserGate]** The probed list includes more than 200 competing sales tools; results are sent encrypted as a header on API requests. — [Getcleed](https://www.getcleed.com/blog/linkedin-automation-crackdown-2026)
- **[HISTORICAL]** hiQ: 2017 cease-and-desist; Ninth Circuit 2019/2022 held scraping public data likely not a CFAA violation; December 2022 judgment of USD 500,000 against hiQ and a permanent injunction on breach-of-contract grounds. — [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban)
- **[VENDOR]** Unipile continues to publish pricing, a Proxycurl-alternative page and LinkedIn API docs in 2026 and claims 6,000+ companies. — [Unipile](https://www.unipile.com/linkedin-api/); [Unipile Proxycurl alternative](https://www.unipile.com/proxycurl-alternative/)

### Inferences
- The observable enforcement ladder is: (1) user-level restrictions, (2) vendor's company page and staff profiles removed, (3) litigation, so far reserved for scrapers operating fake accounts and reselling data. A product that only acts on a consenting user's own account and does not build a profile database sits lower on that ladder than Proxycurl did, but step 2 is a live risk and would be commercially painful for a jobs platform whose brand needs a LinkedIn presence.
- hiQ shows LinkedIn can win on breach of contract even where CFAA fails; any company whose staff hold LinkedIn accounts has accepted the User Agreement. Indian incorporation does not remove this, since users and founders are bound individually.
- Extension detection means a branded Chrome extension is identifiable to LinkedIn by ID as soon as it is noticed and added to the probe list, even if it only reads pages or pre-fills text. Detection is per-extension, so a small job-seeker tool may go unlisted for a while, but that is obscurity, not safety.

### Gaps
- No primary source (LinkedIn statement, court filing or mainstream press) for the HeyReach page removal; all accounts are vendor/competitor blogs plus HeyReach's own statements. No confirmed follow-up on whether the page was restored.
- No evidence found of cease-and-desist letters to specific extension makers or Chrome Web Store takedowns in 2025-2026; not found does not mean none occurred.
- No revenue or growth data for HeyReach, Expandi, Waalaxy or Unipile after March 2026.
- Whether job-seeker extensions (Teal, Simplify, Careerflow, Jobright) are on the probed list was not checked; the BleepingComputer article returned HTTP 403 on direct fetch.

---

## 6. Job-seeker specific: what tools do today, and does low volume from the user's own browser lower risk?

### Takeaway
Job-seeker tools overwhelmingly generate text for the user to paste and send, or route outreach through email instead of LinkedIn; LinkedIn itself offers AI-drafted messages to the hiring team as a Premium feature. Low volume plausibly lowers velocity-based risk, but no source establishes that it makes automated sending safe, because the tool itself is the violation.

### Cited Findings
- **[VENDOR]** Wonsulting NetworkAI: the user enters target role and company; it generates a connection request to a recruiter at that company for the user to send. — [Wonsulting NetworkAI](https://www.wonsulting.com/networkai)
- **[VENDOR]** HyperWrite's connection-request composer: draft, then "copy and paste" into LinkedIn. ConnectAI (Chrome extension): opened on a profile, returns 3 message variants by purpose (referral, networking). Generators are built around the 300-character invitation note. — [HyperWrite](https://hyperwriteai.com/aitools/linkedin-connection-request-composer); [ConnectAI on Chrome Web Store](https://chromewebstore.google.com/detail/cjfnhjpheldgcfmipcmibbmlfmpflfij)
- **[VENDOR]** InTouch: extension reads only what is visible on a profile (recruiter name, title, company) and "does not message anyone via LinkedIn or take any LinkedIn-side action"; outreach is sent through the user's Gmail. — [InTouch](https://www.intouchcopilot.com/)
- **[VENDOR]** JobRefer.ai: captures LinkedIn job postings, identifies the associated recruiter/hiring manager, sends AI-written emails. — [Chrome Web Store](https://chromewebstore.google.com/detail/jobreferai-linkedin-job-o/mmknngpolenffhdaocoeeigkfhinbgnh)
- **[VENDOR]** We-Connect markets full LinkedIn automation (connection requests and follow-ups) to job seekers. — [We-Connect](https://we-connect.io/job-seekers)
- **[OFFICIAL/PRESS]** LinkedIn Premium lists AI help drafting a message to a hiring manager; Engadget reported "Let AI draft a message to the hiring team" rolling out first to Premium, drawing on the member's profile, the hiring manager's profile and the job description. A LinkedIn help article describes clicking Message in "Meet the hiring team" then "Enhance Message". — [LinkedIn Premium](https://premium.linkedin.com/careers/message-recruiters); [Engadget](https://www.engadget.com/linkedins-new-ai-will-write-messages-to-hiring-managers-162528197.html); [LinkedIn Help a7146402](https://www.linkedin.com/help/linkedin/answer/a7146402)
- **[ANECDOTE]** Reddit (Jul 2026): restriction within a week at 60-70 automated requests/day via extension, with commenters attributing it to the extension rather than volume; counter-anecdote of a year without issue. — [HeyReagent summary](https://heyreagent.com/linkedin-account-restricted-reddit)
- **[OFFICIAL]** LinkedIn's prohibition has no volume threshold: any bot that adds contacts or sends messages is prohibited. — [LinkedIn Help a1341387](https://www.linkedin.com/help/linkedin/answer/a1341387)

### Inferences
- The market pattern is informative: the job-seeker tools with the widest distribution stay on the "draft and the user sends" side or move the send to email. That is consistent with consumer products being unwilling to put users' only professional identity at risk.
- At 5-15 messages a day, from the user's own browser, IP and device, the behavioural signals vendors name as triggers (velocity, fixed intervals, IP/device mismatch, new accounts ramping) are mostly absent. The residual risk is extension-ID detection and DOM/endpoint anomalies. So risk is likely materially lower than cloud bulk outreach, but it is unquantified and not zero, and the downside for a job seeker (locked out of LinkedIn mid-search) is severe relative to the saving of a click.
- LinkedIn's own AI drafting sets the user's baseline expectation: a competing product must add value in who to contact, what to say (company-specific case study, voice note) and tracking, not in the send click.

### Gaps
- Careerflow, Teal, Simplify and Jobright "Insider connections" specifics were not retrieved; searches returned nothing verifiable on how each handles LinkedIn messaging.
- Whether "Message the hiring team" and AI drafting are available to free members in India in late 2026 is unconfirmed.
- No data on restriction incidence among job-seeker extension users.

---

## 7. Design options ranked by durability and risk

### Takeaway
Ranked by durability: (1) draft + deep link with the user clicking send is the only option with no account or company exposure; (2) an own-session extension that pre-fills and tracks at human pace is the middle path; (3) a cloud session through a Unipile-type API delivers the full "automated" experience the founder wants but carries the highest account and company risk; (4) the official partner route cannot deliver member messaging at all. A layered design (1 as default, 3 as an explicit opt-in paid tier behind an abstraction) is the defensible build.

### Cited Findings (inputs used for the table)
- Compose deep link with recipient prefill, no confirmed body prefill — see section 9.
- LinkedIn probes for 6,000+ extension IDs — [BleepingComputer](https://www.bleepingcomputer.com/news/security/linkedin-secretely-scans-for-6-000-plus-chrome-extensions-collects-data)
- Unipile: hosted auth, new-message webhooks, voice notes, relations; EUR 49 base then EUR 5 to 3 per account/month; reverse-engineered; no published ban rate — [unipile.com/llms.txt](https://unipile.com/llms.txt); [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/)
- Sharing credentials or session tokens with a tool is prohibited by LinkedIn — [LinkedIn Help a1341387](https://www.linkedin.com/help/linkedin/answer/a1341387)
- Vendor company page and executive profiles removed (HeyReach, 25 Mar 2026) — [Wonda](https://www.wonda.sh/blog/linkedin-automation-safety-heyreach-ban)
- SNAP closed to new partners; Talent APIs do not include messaging — [Microsoft Learn: Sales](https://learn.microsoft.com/en-us/linkedin/sales/); [Microsoft Learn: Talent](https://learn.microsoft.com/en-us/linkedin/talent/)
- Third-party browser-driven senders break when LinkedIn changes markup — [GitHub issue](https://github.com/stickerdaniel/linkedin-mcp-server/issues/1000)

### Inferences (the options map; all cells are my assessment built on the findings above, not sourced facts)

| | 1. Draft + deep link | 2. Own-session extension | 3. Cloud session (Unipile-type) | 4. Official partner |
|---|---|---|---|---|
| User experience | Product shows the target person, a tailored message and a "Copy and open LinkedIn" button; LinkedIn opens on the compose window or profile; user pastes and sends; user marks sent (or it is inferred) | Extension pre-fills the message box or invitation note on the open LinkedIn tab; user clicks send, or optional auto-send at human pace with daily caps | User connects LinkedIn once via hosted auth; product sends messages, invitations, voice notes on schedule and shows replies in an in-app inbox | None for member messaging. Only job posting / apply / ATS sync on the hiring side |
| Reply tracking | Parse LinkedIn notification emails in the user's connected Gmail (new message, invitation accepted); manual status toggle as fallback | Extension reads the inbox when the user has LinkedIn open; plus Gmail notification parsing | Unipile new-message and relation webhooks, near real time | Not applicable |
| Build effort | Low (days) | Medium-high (extension, store review, continuous maintenance against LinkedIn UI changes) | Medium (API integration, auth flows, reconnect handling, rate limiter) | High and slow; partner approval uncertain |
| Cost per user per month | About zero | About zero marginal; engineering maintenance | About EUR 3-5 per connected account plus EUR 49 base | Not applicable |
| Account risk to user | None (manual use) | Low-moderate at 5-15 actions/day with user-click send; higher with auto-send; extension ID is detectable | Moderate-high: credential/session sharing is expressly prohibited; remote IP/device; no published ban rate | None |
| Company-level risk | None | Moderate: ToS breach inducement, possible listing in LinkedIn's extension probe, Chrome Web Store complaint | Highest: same as 2 plus precedent of company page and founder profile removal; dependency on a vendor that is itself exposed | None |
| When it breaks | Deep link format changes: fall back to opening the profile URL | LinkedIn DOM change breaks pre-fill until an extension update ships; degrade to option 1 | Session disconnects, checkpoints, vendor outage or vendor shutdown: degrade to option 1 | Not applicable |

- Recommended shape: build the outreach layer behind one interface with three drivers (manual deep link, extension assist, cloud API). Ship driver 1 for everyone; make email (native Gmail/Outlook integration, fully permitted) the primary automated channel; offer driver 3 as an opt-in paid feature with explicit risk disclosure and conservative caps (for example at most 10-15 invitations and 15-20 messages per day, randomised, working hours only), because the founder regards automated LinkedIn sending as essential.
- For the hiring side, recruiters with paid seats (Recruiter Lite, Sales Navigator) have more to lose and more to gain; the same driver model applies, and Unipile exposes Recruiter InMail if they opt in.
- Free-account note cap (5/month) means the product should default job seekers to: message existing connections and warm-intro paths first; blank invite then message on acceptance; reserve the 5 noted invites for top targets.

### Gaps
- Per-user cost for option 3 excludes proxy costs, if any are billed separately; Unipile's page claims built-in proxy management but gives no detail.
- No tested evidence of how reliably LinkedIn notification emails can be parsed for reply tracking in 2026 (users can disable them; message bodies may be truncated). Needs a prototype.
- No legal opinion obtained on Indian-law exposure (contract, IT Act, DPDP Act) for options 2 and 3; this needs counsel.

---

## 8. Reading the user's own connections for warm-intro and referral discovery

### Takeaway
The clean route is the user's own data export (Connections.csv), but one source reports that from 20 December 2026 the export no longer includes email, company or position, which would gut its value for referral matching; this needs immediate verification. The unofficial routes are an extension reading the connections page or Unipile's relations endpoint.

### Cited Findings
- **[SECONDARY, consistent across sources]** Connections.csv columns: First Name, Last Name, Email Address (blank unless the connection allows it), Company, Position, Connected On. — [Kondo](https://www.trykondo.com/blog/export-linkedin-connections-sales); [Snov.io](https://snov.io/blog/export-linkedin-contacts/)
- **[SINGLE SOURCE, unverified]** From 20 December 2026 the connections export will no longer include the email address, current company or job title of connections; files downloaded earlier keep those columns. — [Salesdorado](https://salesdorado.com/en/news/linkedin-connections-export-december-20/)
- **[VENDOR]** Unipile lists connections and followers ("relations") for a connected account, recommends polling the first page only a few times a day at random intervals after initial sync, and offers a `new_relation` webhook. — [Unipile provider limits](https://developer.unipile.com/docs/provider-limits-and-restrictions); [Unipile LinkedIn API](https://www.unipile.com/linkedin-api/)
- **[OFFICIAL]** Member Data Portability API gives a consenting member's data to an app, but only for members in the EEA and Switzerland. — [Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-member)

### Inferences
- If the December 2026 export change is real, the manual-upload path yields only names and connection dates; matching "who do I know at company X" would then need enrichment (name to current employer), an extension, or a cloud session. This materially shifts the trade-off toward options 2/3 for the referral feature specifically, and should be checked first by downloading a fresh export.
- The user uploading their own export is their own data, obtained through LinkedIn's own feature; it is the lowest-risk input the product can use.

### Gaps
- LinkedIn's own help page for the data export was not fetched; the December 2026 change is unconfirmed against a primary source.
- Export turnaround time (historically minutes for connections only, up to 24 hours for the full archive) not re-verified for 2026.

---

## 9. LinkedIn deep links: compose-window URLs and what can be prefilled

### Takeaway
There is no documented LinkedIn deep link for composing a message. Community evidence shows `https://www.linkedin.com/messaging/compose/?recipient=<vanity-name>` prefills the recipient, and a `profileUrn=` variant is also in use; nothing found shows the message body can be prefilled by URL. Plan for copy-to-clipboard plus open link.

### Cited Findings
- **[ANECDOTE]** `https://www.linkedin.com/messaging/compose/?recipient=<vanity-username>` opens the messenger with the recipient field populated; without the parameter it opens the bare compose page. — [MH Digital Group](https://mhdigitalgroup.com/misc/linkedin-trick/)
- **[ANECDOTE]** A 2026 GitHub issue on an open-source LinkedIn MCP server shows a compose URL of the form `/messaging/compose/?profileUrn=...`, and the tool failing after LinkedIn stopped rendering a page section it relied on. — [GitHub issue #1000](https://github.com/stickerdaniel/linkedin-mcp-server/issues/1000)
- **[OFFICIAL, negative]** LinkedIn's help pages describe only the in-app compose flow and document no URL parameters. — [LinkedIn Help a550206](https://www.linkedin.com/help/linkedin/answer/a550206)

### Inferences
- The recipient link only yields a normal message thread for 1st-degree connections; for others the user would hit InMail/Premium prompts, so for non-connections the product should deep-link to the profile (`/in/<vanity>/`) and instruct "Connect, add note, paste".
- Because these parameters are undocumented they can change without notice; the product should treat a profile URL as the guaranteed fallback and test the compose links on web, Android and iOS before design is frozen.

### Gaps
- No confirmation of a body/text prefill parameter; none of the sources shows one. Needs a 10-minute manual test.
- Mobile behaviour (Android intents, iOS universal links opening the LinkedIn app on the compose screen) and the `/in/{id}/overlay/...` formats were not verified.
- Whether the invitation-note dialog can be opened by URL is unknown.
