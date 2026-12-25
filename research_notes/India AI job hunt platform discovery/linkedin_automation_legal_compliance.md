# Platform-policy, legal and compliance constraints on an India-focused AI job-hunt outreach product (as of 25 Dec 2026)

Scope note: factual risk survey, not legal advice. Every cited finding was retrieved in this session (Dec 2026). Where a source is a vendor/marketing blog rather than a primary source it is flagged "(vendor)". Anything I could not source this session is in Gaps or marked "background knowledge, unverified this session".

Risk vocabulary used throughout: **Low** = permitted / standard practice; **Medium** = permitted with conditions or legally unsettled; **High** = violates platform terms, realistic account bans or legal letters; **Blocked** = no legitimate path exists for a startup.

---

## 1. LinkedIn official APIs in 2026: what is actually available to a job-seeker startup?

### Takeaway
The only self-serve LinkedIn product a job-seeker app can realistically get is "Sign in with LinkedIn using OpenID Connect", which returns name, photo, locale and (optionally) email only: no headline, experience, education, skills, connections, inbox or messaging. Everything else sits behind approval-gated partner programs built for recruiters, ATS vendors and advertisers; I found no official API that lets a third party send messages/connection requests or read the inbox on a member's behalf for a candidate-side product.

### Cited Findings
- OIDC scopes are exactly `openid`, `profile` ("lite profile including their id, name, and profile picture") and `email`. The `/v2/userinfo` response schema is: `sub`, `name`, `given_name`, `family_name`, `picture`, `locale`, `email` (optional), `email_verified` (optional). Discovery document lists `scopes_supported: openid, profile, email`. Doc page last updated 8 Aug 2024 and still current on fetch — [Microsoft Learn: Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- LinkedIn states OIDC sign-in "does not verify user identities and should not be marketed as such" — [Microsoft Learn: Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)
- "Most permissions and partner programs require explicit approval from LinkedIn"; talent-related integrations apply through a separate Talent Solutions partnership form — [Microsoft Learn: Getting Access to LinkedIn APIs](https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access); [LinkedIn partner programs application page](https://developer.linkedin.com/content/developer/global/en_us/index/partner-programs/apply)
- Recruiter System Connect is a named partner API product (ATS-to-Recruiter integration), i.e. employer-side — [Microsoft Learn: LinkedIn API partner support guide](https://learn.microsoft.com/en-us/linkedin/shared/linkedin-api-partner-support-guide)
- Third-party 2026 summary (secondary, vendor): the Sales Navigator Application Platform (SNAP) is "not currently accepting new partners", and no official LinkedIn API sends connection requests, member messages or runs profile searches — [Phyllo: LinkedIn Partner Program in 2026](https://www.getphyllo.com/post/linkedin-api-access-in-2026-partner-program-approval-timeline-alternatives)
- Unipile (vendor, itself an unofficial provider) states official LinkedIn messaging endpoints sit inside a closed partner program and that automated sending is barred even for approved partners — [Unipile: best LinkedIn API](https://www.unipile.com/best-linkedin-api/)
- User Agreement s.8.2 prohibits renting, selling or otherwise monetizing "the Services or related data" without LinkedIn's consent, which also constrains any resale of data obtained through an API — [LinkedIn User Agreement (effective 3 Nov 2025)](https://www.linkedin.com/legal/user-agreement)

### Inferences
- "Connect your LinkedIn" via the official route gives identity + email only. The profile itself (experience, education, skills) must come from the candidate: resume upload, pasted profile text, or the candidate's own "Save to PDF"/data-export file uploaded to the product.
- Partner access for a candidate-side outreach startup is not realistic: the Talent programs are designed for ATS/employer workflows, and the product's core use case (messaging hiring managers at scale) is the thing LinkedIn's terms prohibit.
- Status: OIDC login = **Low**. Full-profile read, inbox read, send message/InMail/connection request via official API = **Blocked**.

### Gaps
- I did not retrieve LinkedIn's own documentation page stating SNAP is closed, nor an official statement on whether the Talent Solutions partner program is accepting new partners in 2026; both rest on a third-party summary.
- I did not verify the current state of LinkedIn's member data-portability APIs (the DMA-driven "Member Data Portability" product for EU/EEA members). Background knowledge, unverified this session: it is limited to EEA/Swiss members and so would not help Indian users.
- LinkedIn API Terms of Use text (storage limits, prohibition on combining data) was not fetched.

---

## 2. LinkedIn User Agreement and policies on automation, extensions and scraping; limits; detection; enforcement

### Takeaway
LinkedIn's terms prohibit, in plain words, bots, unauthorized automation of messages/contacts, scraping, browser extensions that scrape or automate, AI agents that automate activity, and sharing credentials or copying session cookies; this covers every architecture a third-party "send LinkedIn messages from our app" feature could use. Enforcement escalated through 2025: a lawsuit that ended Proxycurl (a roughly $10M-revenue business), a second suit against ProAPIs, and removal of Apollo's and Seamless.ai's company pages. I found no new 2026 lawsuit.

### Cited Findings
**Terms (primary)**
- User Agreement, effective 3 November 2025, s.8.2 Don'ts include: "Use bots or other unauthorized automated methods to access the Services", add or download contacts, send or redirect messages; use software, crawlers, "browser plugins and add-ons or any other technology" to "scrape or copy the Services, including profiles and other data from the Services"; "Create a false identity on LinkedIn, misrepresent your identity"; "use or attempt to use another's account (such as sharing log-in credentials or copying cookies)"; "Rent, lease, loan, trade, sell/re-sell or otherwise monetize the Services or related data" — [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement)
- Same agreement: for users outside the Designated Countries, California law governs and disputes go to courts in Santa Clara County, California (Irish law for Designated Countries) — [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement)
- Help Center "Prohibited software and extensions" (page showed "updated 2 weeks ago" on 25 Dec 2026): "we don't permit the use of unauthorized third party software, including 'crawlers', bots, browser plug-ins/extensions or AI agents that copy data, modify the appearance of, or automate activity on LinkedIn's website". Consequences: "may result in a degraded user experience, restricted functionality, or account restriction"; prohibited tools "may become non-operational without notice" — [LinkedIn Help: Prohibited software and extensions](https://www.linkedin.com/help/linkedin/answer/a1341387)

**Limits and detection (no official numbers; vendor sources)**
- LinkedIn does not publish an official weekly connection-request cap or message limit. Vendor consensus is roughly 100 invitations per rolling 7 days (some say 60-100 for aged accounts); Premium/Sales Navigator does not raise the invitation quota — [PhantomBuster (vendor)](https://phantombuster.com/blog/social-selling/linkedin-connection-request-limit/); [Expandi (vendor)](https://expandi.io/blog/linkedin-connections-limit); [Taplio (vendor)](https://taplio.com/blog/linkedin-connection-request-limit)
- Expandi advises staying within 100 invitations/week but says "your account may be restricted sooner" — [Expandi (vendor)](https://expandi.io/blog/linkedin-connections-limit)
- Reported restriction triggers: many invitations in a short period, a high share ignored or marked "I don't know this person"/spam, suspected automation, repeated attempts while restricted, device/VPN switching — [DesignRush: LinkedIn's automation defenses](https://news.designrush.com/linkedin-connection-request-limits); [PhantomBuster safe limits 2026 (vendor)](https://phantombuster.com/blog/social-selling/linkedin-automation-safe-limits/)

**Litigation and enforcement against tools**
- hiQ v. LinkedIn: Ninth Circuit affirmed the preliminary injunction for hiQ in April 2022 (scraping public data likely not a CFAA violation), but in Nov 2022 the district court granted LinkedIn summary judgment on breach of contract (User Agreement), and on 6 Dec 2022 the parties settled with a stipulated $500,000 judgment against hiQ and a permanent injunction against scraping. The stipulated judgment has no precedential value — [ZwillGen: hiQ v. LinkedIn wrapped up](https://www.zwillgen.com/alternative-data/hiq-v-linkedin-wrapped-up-web-scraping-lessons-learned/); [Proskauer: hiQ and LinkedIn reach proposed settlement](https://newmedialaw.proskauer.com/2022/12/08/hiq-and-linkedin-reach-proposed-settlement-in-landmark-scraping-case/)
- Mantheos (Singapore), sued Feb 2022 (N.D. Cal. 4:22-cv-00651): alleged hundreds of fake accounts and fraudulently obtained Sales Navigator subscriptions — [LinkedIn newsroom: Taking legal action to protect members against scraping](https://news.linkedin.com/2022/february/taking-legal-action-to-protect-members-against-scraping). Resolution reportedly required deletion of scraped data and destruction of the scraping software — [LeadGenius (vendor)](https://www.leadgenius.com/resources/linkedins-b2b-data-crackdown-what-changed-by-2026)
- Proxycurl: LinkedIn sued in January 2025 alleging "hundreds of thousands of fake accounts" and scraping of millions of profiles; Proxycurl shut down in July 2025 (4 July per Bloomberg Law); LinkedIn announced the resolution on 28 July 2025: permanent injunction requiring deletion of all LinkedIn data and a duty to send the injunction to its customers. Founder said he had built a roughly $10M business and saw no point fighting under the American rule on legal fees — [LinkedIn newsroom: LinkedIn wins legal battle to protect member data](https://news.linkedin.com/2025/LinkedInWinsLegalBattleToProtectMemberData); [Social Media Today](https://www.socialmediatoday.com/news/linkedin-wins-legal-case-data-scrapers-proxycurl/756101/); [Nubela: Goodbye Proxycurl](https://nubela.co/blog/goodbye-proxycurl/); [Bloomberg Law](https://news.bloomberglaw.com/artificial-intelligence/linkedins-war-against-bot-scrapers-ramps-up-as-ai-gets-smarter)
- ProAPIs: LinkedIn sued ProAPIs Inc and its CEO in October 2025 (N.D. Cal. 3:25-cv-8393) alleging a fake-account network selling real-time LinkedIn data for up to $15,000/month; a Dec 8 (2025) filing said the parties were exploring early resolution — [Security Affairs](https://securityaffairs.com/183001/security/linkedin-sues-proapis-for-15k-month-linkedin-data-scraping-scheme.html); [The Record](https://therecord.media/linkedin-sues-data-scraping-company); [Bloomberg Law](https://news.bloomberglaw.com/artificial-intelligence/linkedins-war-against-bot-scrapers-ramps-up-as-ai-gets-smarter)
- Apollo.io and Seamless.ai: their LinkedIn company pages disappeared around 6 March 2025; LinkedIn gave no public reason; commentary attributes it to their Chrome extensions extracting LinkedIn data. Neither company shut down; Apollo's page was live again by July 2026 — [MarTech](https://martech.org/a-pair-of-lead-gen-providers-have-disappeared-from-linkedin/); [LeadGenius (vendor)](https://www.leadgenius.com/resources/linkedins-b2b-data-crackdown-what-changed-by-2026)
- EU regulatory parallel: France's CNIL sanctioned KASPR (Chrome extension harvesting LinkedIn contact details) in a decision published around 9 Jan 2025, on lawful basis, transparency and retention grounds — referenced in [LeadGenius (vendor)](https://www.leadgenius.com/resources/linkedins-b2b-data-crackdown-what-changed-by-2026)

### Inferences
- LinkedIn's litigation targets so far are data sellers using fake accounts at scale, not single-user outreach tools. Outreach-automation vendors are handled mainly by technical detection, account restrictions on the end user, and brand/page removal. The practical exposure for this product is therefore (a) users' accounts being restricted, which for a job seeker in the middle of a search is severe, and (b) a cease-and-desist to the company once it is visible.
- A contract claim is the reliable weapon: hiQ lost on breach of the User Agreement even after winning the CFAA point. Any product whose users are logged-in LinkedIn members is bound by that agreement, and the product would be inducing breach.
- The 2025-26 wording explicitly adds "AI agents" and "copying cookies", closing the argument that a cloud session tool or an agentic browser is outside the prohibition.

### Gaps
- No cease-and-desist letter to Apollo or Seamless.ai was found; the cause of the page removals is commentary, not a LinkedIn statement.
- No 2026 LinkedIn lawsuit, and no outcome for ProAPIs, was found; check the docket (3:25-cv-8393).
- No reliable statistics on account restriction/ban rates exist publicly; all numbers circulating are vendor claims. I did not collect Reddit/Hacker News practitioner reports this session.
- LinkedIn's Professional Community Policies page was not fetched separately.

---

## 3. How existing LinkedIn automation vendors operate, their risk profile, and safer alternatives

### Takeaway
Every third-party LinkedIn messaging tool, whether browser extension, cloud tool or "unified API", works by operating the user's logged-in session (credentials or the `li_at`-type session cookie) against LinkedIn's private interface, which is what s.8.2 prohibits. A startup can technically build "send + track replies" on Unipile-style APIs for roughly EUR 5 per connected account per month, but the feature is unlicensed, can stop working without notice, and puts each candidate's account at risk. The defensible design is human-in-the-loop: the product drafts, the candidate sends inside LinkedIn.

### Cited Findings
- Unipile: billed per connected account; minimum about EUR 49/month for up to 10 accounts, then about EUR 3-5 per account at volume (third-party figures citing Unipile's July 2026 pricing). LinkedIn connection methods listed: hosted auth, custom auth, credentials, cookie. 100+ endpoints covering sending and syncing messages, listing chats, managing invitations — [Unipile pricing (vendor)](https://www.unipile.com/pricing/); [SyncGTM Unipile review 2026](https://syncgtm.com/blog/unipile-review-2026); [Linked API vs Unipile (competitor)](https://linkedapi.io/vs/unipile)
- Unipile's access is described as "through reverse engineering" of LinkedIn's private interface, and Unipile says it "is not affiliated with, endorsed by, or sponsored by LinkedIn". It applies no limits of its own: "you'll have the exact same limit in the LinkedIn UI" — [Linked API vs Unipile (competitor)](https://linkedapi.io/vs/unipile); [Unipile: how LinkedIn API pricing works (vendor)](https://www.unipile.com/how-linkedin-api-pricing-works/)
- 2026 list prices (vendor/affiliate sources, conflicting): HeyReach about $79-99 per sender/month; Expandi $99 per account/month; Dripify from $39/user/month annual ($59 monthly); Waalaxy from about EUR 19/user/month (300 invites/month); PhantomBuster from $56/month — [ZoomInfo Pipeline: Expandi vs HeyReach](https://pipeline.zoominfo.com/sales/expandi-vs-heyreach); [ColdIQ: HeyReach alternatives](https://coldiq.com/blog/heyreach-alternatives); [PhantomBuster (vendor)](https://phantombuster.com/blog/tools/heyreach-alternatives-for-linkedin-automation/); [G2: HeyReach vs Waalaxy](https://www.g2.com/compare/heyreach-vs-waalaxy)
- HeyReach, Expandi and PhantomBuster are cloud-based (run the session on the vendor's servers) — [HeyReach (vendor)](https://www.heyreach.io/blog/best-expandi-alternatives)
- LinkedIn states prohibited tools "may become non-operational without notice" and users risk "account restriction" — [LinkedIn Help: Prohibited software and extensions](https://www.linkedin.com/help/linkedin/answer/a1341387)
- Sharing log-in credentials or copying cookies is itself a listed violation — [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement)
- What happened to companies that scaled on unofficial LinkedIn access: Proxycurl (about $10M revenue) shut down under a permanent injunction; Apollo/Seamless lost company pages for a period; hiQ ended with a $500k judgment and injunction — sources in section 2.

### Inferences
- Architecture vs. risk, as I read the terms and enforcement record:
  - Cloud session tools / unified APIs (Unipile, HeyReach, Expandi): highest detectability of mismatch (server IP, headless patterns), plus the credential/cookie-sharing violation. **High**.
  - Browser extensions that click for the user (Dux-Soup, Linked Helper, Waalaxy): run in the user's own browser and IP, but are explicitly named ("browser plug-ins/extensions ... automate activity"). **High**. Chrome extensions are also what commentary links to the Apollo/Seamless action.
  - Extension that only reads the page the user is viewing to prefill the product (no automation of clicks): still "copy data" under the Help page wording. **Medium-High**.
  - Human-in-the-loop: product generates the note, opens the hiring manager's profile or the messaging compose URL in a new tab, user pastes and clicks send. No automation of LinkedIn, no data copied by software. **Low**.
  - Reply tracking without touching LinkedIn: user marks status manually, or the product parses LinkedIn's notification emails in the user's connected mailbox (subject to Google's Limited Use rules, section 6). **Low-Medium**.
  - User-uploaded LinkedIn data export (connections CSV) to find warm paths: user-initiated use of LinkedIn's own export. **Low** (background knowledge: LinkedIn offers "Get a copy of your data" including Connections; not re-verified this session).
- Building the core value proposition on Unipile is a platform-dependency risk as much as a legal one: a single detection change can disable the feature for every user at once, and bans land on the candidate's primary professional identity.
- If the team still wants an automated tier, the least-bad form is opt-in, clearly warned, low-volume (single-digit to low-double-digit sends/day), with the user's explicit acknowledgment; this lowers ban probability but does not make it compliant.

### Gaps
- No verified data on reliability/uptime of Unipile-type APIs, on how often connected accounts get checkpointed, or on LinkedIn sending legal notices to Unipile/HeyReach. Not found, not confirmed absent.
- Vendor-specific auth details for Dux-Soup, Linked Helper, La Growth Machine and Dripify were not individually verified.
- Whether LinkedIn currently supports a stable prefilled-message deep link (URL parameter carrying message body) was not verified; design should assume "open profile + copy to clipboard".

---

## 4. Scraping legality and terms: India and global precedent; LinkedIn jobs vs ATS public APIs

### Takeaway
There is no Indian statute or reported judgment squarely deciding whether scraping public web data is lawful; exposure runs through contract (site terms), IT Act s.43/s.66, copyright in databases, and from 2027 the DPDP Act for personal data. US precedent is split by fact pattern: logged-out scraping of public data has survived (Meta v. Bright Data, X v. Bright Data at first instance), while scraping as a logged-in user or with fake accounts loses on contract (hiQ, Proxycurl). Job listings pulled from employers' own ATS feeds are the low-risk source; LinkedIn and Naukri listings are the high-risk ones.

### Cited Findings
- India has no dedicated scraping statute, and courts "have yet to determine" whether contractual or technical restrictions on scraping are enforceable — [Law.asia: Legality of data scraping under Indian law](https://law.asia/india-data-scraping-regulation/)
- IT Act s.43 creates civil liability to pay compensation for accessing a computer resource or downloading/copying data without the owner's permission; s.66 makes it an offence only where done dishonestly or fraudulently — [Law.asia: Legality of data scraping under Indian law](https://law.asia/india-data-scraping-regulation/); [LawRato](https://lawrato.com/indian-kanoon/civil-law/is-web-scraping-legal-in-india-what-a-business-can-and-cannot-collect-3192)
- OLX India filed a Delhi High Court suit in 2016 seeking to restrain 13 defendants from scraping its listings by automated or manual means — [Delhi High Court order copy](https://delhihighcourt.nic.in/app/showlogo/246267_2016.pdf/2016)
- The s.3(c)(ii) DPDP exemption does not displace website terms, copyright, the IT Act or contractual restrictions — [Law School Policy Review, 13 Jan 2026](https://lawschoolpolicyreview.com/2026/01/13/publicly-available-data-under-the-dpdp-act-the-limits-of-exemptions-in-ai-driven-processing/)
- Meta v. Bright Data (N.D. Cal., 23 Jan 2024): summary judgment for Bright Data on breach of contract; Meta's terms did not bar logged-off scraping of public data. Meta dropped the case in Feb 2024 — [TechCrunch, 24 Jan 2024](https://techcrunch.com/2024/01/24/court-rules-in-favor-of-a-web-scraper-bright-data-which-meta-had-used-and-then-sued); [TechCrunch, 26 Feb 2024](https://techcrunch.com/2024/02/26/meta-drops-lawsuit-against-web-scraping-firm-bright-data-that-sold-millions-of-instagram-records/)
- X Corp. v. Bright Data (N.D. Cal. 3:23-cv-03698): complaint dismissed 9 May 2024, partly on Copyright Act preemption of contract-based scraping claims; X was later allowed to amend (Nov 2024) and Bright Data counterclaimed — [CNBC, 10 May 2024](https://www.cnbc.com/2024/05/10/elon-musks-x-loses-lawsuit-against-bright-data-over-data-scraping.html); [Proskauer New Media Law](https://newmedialaw.proskauer.com/2024/05/14/california-court-issues-another-noteworthy-decision-dismissing-breach-of-contract-and-tort-claims-in-web-scraping-dispute/)
- hiQ: contract claim succeeded against a scraper bound by the User Agreement; Proxycurl: fake-account scraping ended in a permanent injunction — sources in section 2.

### Inferences
- Source-by-source risk for job and company data:
  - Employer career pages via public ATS job-board endpoints (Greenhouse, Lever, Ashby and similar publish job feeds intended for syndication): **Low**. Facts about openings are not personal data. (Background knowledge on these endpoints; not verified this session.)
  - Licensed job-data aggregators / paid feeds: **Low**, cost only.
  - Logged-out crawling of company career sites that respect robots.txt and rate limits: **Low-Medium**.
  - Naukri / Info Edge, Foundit, Instahyre and other Indian boards: terms prohibit automated extraction and Info Edge is a known active litigant on IP matters; a Delhi-seated plaintiff can use s.43 and contract. **High**.
  - LinkedIn Jobs scraping: **High** (terms + demonstrated enforcement); logged-in scraping or fake accounts is the Proxycurl fact pattern.
- The US "logged-out public data" wins do not transfer cleanly to India: Indian s.43 turns on "permission of the owner", which a court could read by reference to site terms.
- Showing the "application link" for each role is safe if it is the employer's own ATS URL.

### Gaps
- I could not confirm the final order in the OLX suit, any Indian judgment involving Info Edge/Naukri specifically on scraping, or any Justdial or 99acres scraping decision. The Info Edge matters surfaced were a 2015 lookalike-domain injunction, not scraping. Naukri's current Terms & Conditions were not fetched.
- Current status of X v. Bright Data after late 2024 not confirmed.
- Indian position on copyright in non-original databases (Eastern Book Company v. D.B. Modak "modicum of creativity" standard) is background knowledge, not sourced this session.

---

## 5. DPDP Act 2023 and DPDP Rules 2025: timeline, obligations, and the hiring-manager contact-data question

### Takeaway
The DPDP Rules were notified on 13/14 November 2025 with a staggered start: Board-related rules immediately, Consent Manager registration from November 2026, and the substantive Data Fiduciary obligations (notice, consent, security, breach notification, retention, rights) from about 13 May 2027. So as of late 2026 the operative duties are not yet enforceable, but a product launching in 2027 must be built for them. Whether enrichment-sourced work emails of hiring managers fall under the "publicly available" exemption is unsettled and should not be relied on.

### Cited Findings
- Rules notified 13/14 Nov 2025 after a consultation with 6,915 inputs; Rules 1, 2 and 17-21 (Data Protection Board and related) in force immediately; Rule 4 (Consent Manager registration) one year from publication; Rules 3, 5-16, 22 and 23 eighteen months from publication — [PIB note on DPDP Rules, Nov 2025](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf); [YourStory, Nov 2025](https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months); [SCC Online: DPDP Rules 2025 key highlights](https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/)
- One law-firm analysis dates the 18-month point to 13 May 2027, when the Board's complaint-handling and adjudication also become active — [Legal 500 / Saga Legal: 18-month countdown](https://www.legal500.com/firms/237811-saga-legal/c-india/news-and-developments/the-privacy-timer-starts-now-analysing-the-dpdp-rules-and-its-18-month-countdown)
- The DPDP Act will repeal IT Act s.43A (and the SPDI Rules regime) once the relevant provisions are in force — [Linklaters: Data Protected India](https://www.linklaters.com/en/insights/data-protected/data-protected---india)
- s.3(c)(ii) excludes personal data "made or caused to be made publicly available" by the Data Principal herself, or by another person under a legal obligation to publish it. The exemption turns on who made the data public; businesses "cannot indiscriminately scrape" and must first verify the source — [IAPP: Scraping public data in India](https://iapp.org/news/a/scraping-public-data-in-india-innovation-enabler-or-privacy-threat-); [India Briefing](https://www.india-briefing.com/news/india-dpdp-act-publicly-available-personal-data-46899.html/)
- "Publicly available" is undefined, the Rules do not clarify it, and whether aggregation/enrichment/profiling stays within the exclusion is unresolved; one analysis notes official interpretation "insists on compliance" despite the text — [Law.asia: Publicly available personal data exemption is unclear](https://law.asia/publicly-available-data-dpdpa/); [Law School Policy Review, Jan 2026](https://lawschoolpolicyreview.com/2026/01/13/publicly-available-data-under-the-dpdp-act-the-limits-of-exemptions-in-ai-driven-processing/)
- Industry body IAMAI asked for clarity/exemption on use of publicly available personal data (Aug 2025), indicating the industry itself treats the scope as uncertain — [Business Today, Aug 2025](https://www.businesstoday.in/amp/technology/news/story/iamai-seeks-exemption-for-ai-firms-from-certain-data-privacy-rules-in-using-publicly-available-personal-data-488440-2025-08-08)
- Practitioner Q&A aimed at Indian outbound teams: core notice and consent obligations apply from May 2027; self-published data falls outside the Act — [eChai Ventures](https://echai.ventures/gtm/gtm-outbound/we-buy-contact-lists-and-run-outbound-in-india-what-do-the-dpdp-rules-and-trai-s-spam-rules-change-for-us)

### Inferences
- Candidate data (resume, voice sample, mailbox content, salary history): the product is a Data Fiduciary. Design for itemised notice, specific consent per purpose (resume tailoring, voice cloning, mailbox reading, outreach), easy withdrawal, erasure on account deletion, breach notification, and a grievance contact, all by May 2027. Voice samples and mailbox content are the highest-sensitivity items even though the Act has no "sensitive data" tier.
- Hiring-manager contact data:
  - An email the person or their employer published (careers page, "write to me at", conference bio, GitHub) plausibly fits s.3(c)(ii). **Medium-Low**.
  - An email inferred by pattern guessing (first.last@company.com) or bought from an enrichment vendor whose provenance is unknown was not "made public by the Data Principal". After May 2027 the product has no consent and the Act has no "legitimate interests" ground, so this is **Medium-High** legal risk for the company as the party doing the lookup. (That the DPDP Act lacks a legitimate-interest basis and relies on consent plus enumerated "legitimate uses" in s.7 is background knowledge, not re-sourced this session.)
  - Personal mobile numbers of hiring managers: weakest position, and compounds the WhatsApp problem in section 8.
- A structural mitigation: the candidate, acting for a personal purpose, is arguably outside the Act (background knowledge: s.3(c)(i) excludes processing by an individual for personal or domestic purposes; unverified this session). That favours designs where the candidate finds/confirms the recipient address and sends from their own mailbox, and the platform does not build a persistent database of third-party contacts. A platform that stores and reuses a contact graph across users is a Data Fiduciary for those contacts.
- Consent Manager framework (registration open from Nov 2026) is optional infrastructure for this product, not an obligation.

### Gaps
- Not sourced this session, so treat as unverified: penalty ceilings (commonly cited up to INR 250 crore for security-safeguard failures), the cross-border transfer rule (negative-list model under s.16 and Rule on transfers), Significant Data Fiduciary thresholds, breach notification timing, and the minimum capital/eligibility for Consent Managers. The report writer should pull these from the Gazette text or the PIB document before quoting numbers.
- Whether any Consent Manager had actually been registered by Dec 2026, and whether the Board has issued any order, was not checked.
- No authoritative source addresses business contact emails under s.3(c)(ii) specifically.

---

## 6. Cold email law, mailbox-provider rules, and Google's Limited Use / CASA requirements

### Takeaway
India has no email anti-spam statute, and TRAI's commercial-communication rules cover calls and SMS, so a job seeker emailing a hiring manager from their own mailbox is lawful in India; the real constraints are deliverability rules and Google's API policy. Reading the candidate's inbox to track replies requires Gmail restricted scopes, which trigger an annual third-party security assessment (CASA) once data touches the startup's servers, and Google's Limited Use policy forbids using that mail data to train models beyond the user's own personalised model.

### Cited Findings
**Law**
- No email-specific anti-spam statute applies in India; TRAI's commercial-communication rules cover telecom calls and SMS; the DPDP Act governs the personal data involved — [eChai Ventures: Is it legal to cold email people in India](https://echai.ventures/startingup/cold-outreach/is-it-legal-to-cold-email-people-in-india-and-do-i-need-their-consent-first); [Bar & Bench (law-firm viewpoint): TRAI's crackdown on spam calls and AI-driven telemarketing](https://www.barandbench.com/law-firms/view-point/trais-crackdown-on-spam-calls-and-ai-driven-telemarketing)
- For EU recipients, B2B cold email is possible under GDPR on a legitimate-interest basis (vendor summary) — [TrulyInbox: cold email compliance (vendor)](https://www.trulyinbox.com/blog/cold-email-compliance/)
- France's CNIL action against KASPR shows EU regulators do act on harvested professional contact data — referenced in [LeadGenius (vendor)](https://www.leadgenius.com/resources/linkedins-b2b-data-crackdown-what-changed-by-2026)

**Gmail / Microsoft sender rules (primary)**
- Requirements for all senders to personal Gmail accounts (since 1 Feb 2024): SPF or DKIM, valid forward/reverse DNS, TLS, spam rate below 0.3% in Postmaster Tools (recommended below 0.10%; "avoid ever reaching a spam rate of 0.30% or higher"). Bulk senders (more than 5,000 messages/day to Gmail accounts) additionally need SPF + DKIM + DMARC, alignment and one-click unsubscribe for marketing mail — [Google: Email sender guidelines](https://support.google.com/a/answer/81126)
- Enforcement tightened in Nov 2025, with non-compliant mail moving from temporary deferrals to permanent rejections (vendor report) — [Red Sift: bulk email sender requirements (vendor)](https://redsift.com/guides/bulk-email-sender-requirements)
- Microsoft's high-volume-sender rules (5,000+/day to outlook.com/hotmail.com/live.com) have been enforced since 5 May 2025 and require SPF, DKIM and DMARC — [Moosend: Microsoft high volume senders (vendor)](https://moosend.com/blog/microsoft-high-volume-senders/)

**Google API policy (primary)**
- `gmail.readonly` and `https://mail.google.com/` are restricted scopes — [Google Cloud Help: Restricted scopes](https://support.google.com/cloud/answer/13464325)
- Apps that store or transmit restricted-scope data on servers must complete a security assessment, renewed at least every 12 months from the Letter of Assessment date — [Google: Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
- Limited Use: use data only to provide or improve the user-facing use case; no transfers except narrow exceptions (security, legal compliance, etc.); no human reading without documented user consent or the listed exceptions; no use for ads; and no "transferring, selling, or using user data to create, train, or improve a machine learning or artificial intelligence model" beyond "that specific user's personalized model". Restricted-scope apps must follow CASA and may need a periodic Letter of Assessment from a Google-designated assessor — [Google Workspace API user data and developer policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)
- Developer-forum view (not an official ruling): when Gmail data is sent to a third-party LLM, that provider's retention and training terms must also satisfy Limited Use — [Google Developer forum thread](https://discuss.google.dev/t/does-a-personal-use-gmail-api-application-require-casa-when-using-a-third-party-ai-service/416817)

### Inferences
- Legal status of the email feature: sending a tailored application email with resume and case study from the candidate's own Gmail/Outlook via OAuth = **Low** in India. Recipient in the EU/UK = **Medium** (GDPR legitimate interest needs a relevance link and an easy way to object; a one-to-one job application is close to the best case for it). Recipient in the US = **Low** (background knowledge: CAN-SPAM governs commercial advertising messages and permits unsolicited mail with accurate headers and opt-out; a personal job application is unlikely to be a "commercial electronic mail message"). Canada = **Medium** (background knowledge: CASL is opt-in; unverified this session).
- Deliverability is the binding limit, not law. A job seeker sending 10-30 individually written emails a day from an aged personal mailbox is far below bulk thresholds, but AI-templated near-duplicates to guessed addresses produce bounces and spam complaints; the 0.3% complaint line is reached with one complaint per ~330 emails. Verify addresses before send, cap daily volume, and keep the candidate approving each send.
- Scope minimisation matters commercially: `gmail.send` alone is a sensitive (not restricted) scope (background knowledge, unverified this session), so "send from my Gmail" can launch without CASA. "Track replies in-app" needs read access, which is restricted and brings CASA cost and a multi-week verification. Options: (a) launch send-only and detect replies by having the candidate BCC/forward to a product inbox address or by using reply-to routing; (b) pay for CASA and request `gmail.readonly`, restricting reads by query to threads the product started.
- LLM processing of inbox content is permissible for the user-facing feature (classify reply, draft response) if the model provider contractually does not retain or train on it; pooling reply data across users to improve a shared model is prohibited.

### Gaps
- Exact per-day sending limits (commonly cited: 500 recipients/day consumer Gmail, 2,000/day Workspace) were not confirmed; the Google page redirected and was not re-fetched.
- A "Workspace AI Tools Addendum dated November 24, 2026" was mentioned in a developer forum post; I could not confirm it from an official Google source. Check before design freeze.
- CASA tier required and current assessor pricing were not confirmed. Microsoft Graph equivalents (Mail.Read admin-consent and publisher verification) were not researched.
- No Indian legal authority (as opposed to practitioner blogs) was retrieved on cold email; vendor blogs citing specific IT Act sections for spam appeared unreliable and are not relied on.

---

## 7. AI voice cloning of the candidate's own voice

### Takeaway
Cloning one's own voice with consent is lawful in India; the personality-rights cases (Anil Kapoor, Arijit Singh, Jackie Shroff and the 2025-26 line) all concern unauthorised cloning of someone else. The live compliance issue is disclosure: the IT Rules amendment in force since 20 February 2026 defines AI-generated audio as "synthetically generated information" and requires intermediaries that enable its creation to label it and embed metadata, and vendors such as ElevenLabs require a live voice-verification step.

### Cited Findings
- India has no dedicated statute on voice cloning; protection is judge-made, grounded in Article 21, Article 19(1)(a), the Trade Marks Act and the Copyright Act — [Cyril Amarchand Mangaldas blog, May 2026: Personality rights in India in the age of AI](https://disputeresolution.cyrilamarchandblogs.com/2026/05/personality-rights-in-india-in-the-age-of-ai/); [Business Standard, Jul 2026](https://www.business-standard.com/india-news/courts-step-in-to-check-ai-driven-breaches-of-personality-rights-126070701117_1.html)
- Arijit Singh v. Codible Ventures LLP (Bombay HC, 26 July 2024, ad-interim): making AI tools available to convert any voice into a celebrity's voice without permission violates personality rights; relied on Anil Kapoor (Delhi HC, 2023). Still listed as in progress — [Columbia Global Freedom of Expression case summary](https://globalfreedomofexpression.columbia.edu/cases/singh-v-codible-ventures/); [Bar & Bench](https://www.barandbench.com/news/bombay-high-court-interim-relief-arijit-singh-personality-rights); [WIPO Magazine](https://www.wipo.int/en/web/wipo-magazine/articles/ai-voice-cloning-how-a-bollywood-veteran-set-a-legal-precedent-73631)
- Later orders in the same line include Jackie Shroff (Delhi HC, 2024), Aishwarya Rai Bachchan (2025), Asha Bhosle (Bombay HC), Sonakshi Sinha (Mar 2026, against AI chatbot platforms), Jubin Nautiyal and Ravi Kishan (2026) — [SCC Online: Sonakshi Sinha order](https://www.scconline.com/blog/?p=379571); [Mondaq: Bachchan cases](https://www.mondaq.com/india/new-technology/1728180/personality-rights-and-the-bachchan-cases-a-new-chapter-in-indian-jurisprudence)
- IT (Intermediary Guidelines and Digital Media Ethics Code) Amendment Rules notified 10 Feb 2026, in force 20 Feb 2026. "Synthetically generated information" covers audio, visual or audio-visual information artificially or algorithmically created or altered. Intermediaries that enable creation or sharing must ensure such content is clearly and prominently labelled and carries permanent metadata/identifier; takedown timelines were shortened — [LiveLaw: Centre notifies IT Rules amendment](https://www.livelaw.in/top-stories/centre-notifies-it-rules-amendment-to-regulate-ai-generated-content-522623); [Business Today, 10 Feb 2026](https://www.businesstoday.in/technology/story/govt-tightens-rules-on-ai-generated-content-mandates-labels-and-faster-takedowns-515505-2026-02-10); [Bar & Bench](https://www.barandbench.com/amp/story/news/law-policy/centre-amends-it-rules-to-regulate-ai-generated-content-takedown-timelines-reduced); [Chambers: Who must label AI content in India](https://chambers.com/articles/who-must-label-ai-content-in-india-it-rules-2026)
- ElevenLabs: Professional Voice Clones can only be of the account holder's own voice, "even with their consent" a third party's voice cannot be cloned on your account; a voice-verification ("voiceCAPTCHA") step is required, with limited attempts before manual review; misuse can lead to permanent bans — [ElevenLabs help: PVC of someone else's voice](https://elevenlabs.io/docs/help-center/product/voices/voice-cloning/can-i-create-a-professional-voice-clone-of-someone-elses-voice.md); [ElevenLabs safety](https://elevenlabs.io/safety)
- LinkedIn's User Agreement bars "manipulated media that wrongfully depicts a person saying or doing something they did not say or do" (relevant if the voice note is sent over LinkedIn) — [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement)

### Inferences
- Legal status: candidate's own voice, with recorded consent and live verification = **Low** legal risk, **Medium** perception risk.
- The product is a service that enables creation of synthetic audio, so the 2026 labelling/metadata duty plausibly applies to it (whether a B2C SaaS tool is an "intermediary" for this purpose is a legal question; design as if it is). Practical implementation for audio-only content: embedded provenance metadata plus a visible caption in the email/message ("Voice note generated with AI from my own voice and script, approved by me") and optionally a short spoken disclosure.
- Verification architecture: the candidate must complete the vendor's own live-prompt verification; the platform cannot upload a sample on the user's behalf under one master account without breaching the self-only rule. Per-user voice enrolment with a randomised read-aloud prompt also defends against a user cloning someone else's voice.
- Deception risk is reputational more than legal: an undisclosed synthetic voice discovered by a hiring manager reads as dishonest in a hiring context, and the same audio can trip deepfake-fraud suspicion. Offering "record it yourself from an AI-written script" as the default and cloned voice as an opt-in, disclosed, option removes most of this risk at little cost to the user.
- Voice samples are biometric-like personal data: store with explicit consent, allow deletion, and do not reuse for model training.

### Gaps
- The Gazette text was not read; I found no source specifying how audio-only content must be labelled (e.g., audible disclaimer), nor a definitive reading of whether a voice-generation SaaS is an "intermediary" under the Rules.
- ElevenLabs' full Prohibited Use Policy text, and the equivalent policies of Indian or other TTS vendors (e.g., Sarvam, Cartesia, PlayHT), were not retrieved. Whether ElevenLabs' Instant Voice Clone via API imposes the same verification as PVC was not confirmed.
- No evidence was found on how hiring managers actually react to AI voice notes.

---

## 8. WhatsApp outreach

### Takeaway
There is no compliant way for the platform to send an unsolicited WhatsApp message to a hiring manager: the Business Platform requires the recipient's prior opt-in and an approved template to start a conversation, and unofficial libraries that automate a personal account violate WhatsApp's terms and get numbers banned unpredictably. The only safe pattern is the candidate sending the message personally from their own WhatsApp, with the product supplying the text and audio file.

### Cited Findings
- WhatsApp Business Messaging Policy (last updated 1 Jan 2026): "You may only contact people on WhatsApp if: (a) they have given you their mobile phone number or username" and (b) you have opt-in permission confirming they wish to receive messages; "You may only initiate conversations using an approved Message Template"; outside the 24-hour customer service window only approved templates may be sent; "Do not confuse, deceive, defraud, mislead, spam, or surprise people with your communications"; opt-out and block requests must be honoured — [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/)
- Baileys and whatsapp-web.js are unofficial; both projects carry disclaimers that they are not affiliated with WhatsApp and that users may be blocked. Detection is heuristic/ML-based, so ban timing is unpredictable — [Chatfuel: unofficial wrapper warning (vendor)](https://chatfuel.com/blog/self-hosted-whatsapp-api-warning); [Asksuite: unofficial WhatsApp API risks (vendor)](https://asksuite.com/blog/unofficial-whatsapp-api-hotels-risks/)
- Vendor claims of typical account lifespans of 2-8 weeks on Baileys and escalating 24-hour to 7-day blocks have no primary data behind them — [Kraya blog (vendor)](https://kraya-blog-platform.vercel.app/whatsapp-automation-ban-risk)
- TRAI's regime targets unsolicited commercial calls and SMS and has been tightened against AI-driven telemarketing — [Bar & Bench (law-firm viewpoint)](https://www.barandbench.com/law-firms/view-point/trais-crackdown-on-spam-calls-and-ai-driven-telemarketing)

### Inferences
- WhatsApp Business Platform to cold-message hiring managers = **Blocked** (no opt-in, and a job pitch is not an approvable template use). Unofficial API on the candidate's personal number = **High** (the candidate's personal number, tied to UPI apps and family groups, is what gets banned). Candidate manually sends via click-to-chat link (`wa.me/<number>?text=`; background knowledge, not re-verified) with the audio file shared from their phone = **Low** on platform policy.
- The remaining risk in the manual pattern is the phone number's provenance (section 5) and etiquette: an unsolicited WhatsApp to a hiring manager's personal mobile is more intrusive than email in Indian professional norms and is likely to be reported/blocked, and multiple reports can restrict the sender's account. Recommend WhatsApp only where the recipient published the number or has already replied.
- The Business Platform is useful only for platform-to-candidate notifications (opted-in), not candidate-to-employer outreach.
- TCCCPR is unlikely to apply to an individual's one-to-one WhatsApp message (it regulates telecom-channel commercial communication), but this is an inference, not a sourced holding.

### Gaps
- WhatsApp's consumer Terms of Service text on automated/bulk messaging and Meta's 2026 enforcement posture were not retrieved from a primary source.
- Whether the Jan 2026 policy update added restrictions on general-purpose AI providers was not visible on the page fetched.
- Current TCCCPR text (2025 amendments) was not read; whether it reaches OTT messaging at all was not confirmed.

---

## 9. Truthfulness and fraud risk in AI-generated resumes and case studies

### Takeaway
Indian recruiters already report being flooded with AI-written applications whose claims do not survive interview, so fabricated or inflated content harms the candidate first and the platform's sender reputation second. The mitigations used by the category are grounding every claim in candidate-supplied facts and requiring candidate approval before anything is sent.

### Cited Findings
- LinkedIn 2026 research as reported: 74% of recruiters in India struggle to find qualified candidates, and of those who say hiring got harder, more than half blame the rise in AI-generated applications — [Storyboard18](https://www.storyboard18.com/digital/ai-generated-job-applications-add-to-hiring-challenges-in-india-report-88724.htm)
- A Bengaluru recruiter quoted: about eight in ten resumes reaching her team are AI-written, but only about four in ten candidates match what the resume claims — [Deccan Herald](https://www.deccanherald.com/india/karnataka/bengaluru/is-ai-bringing-back-a-human-touch-to-recruitment-4049955)
- Kickresume 2026 survey cited there: 39% of candidates would use a small AI-generated "lie" if they felt it justified; 11% would do so without hesitation — [Deccan Herald](https://www.deccanherald.com/india/karnataka/bengaluru/is-ai-bringing-back-a-human-touch-to-recruitment-4049955)
- 74% of Indian jobseekers report using generative AI for resumes (separate report; note the same 74% figure appears for two different populations) — [Entrepreneur India](https://india.entrepreneur.com/topic/employee-recruitment)
- SHRM India: AI-generated resumes pass ATS screens built for traditional resumes, and document-authentication tools cannot spot well-formatted AI-fabricated documents; employers are shifting to real-time assessment and verification — [SHRM India: fraudulent candidates](https://www.shrm.org/in/topics-tools/news/blogs/fraudulent-candidates-ai-generated-applications-breaking-recruitment); [SHRM India: spotting AI-generated lies on a resume](https://www.shrm.org/in/topics-tools/news/technology/how-to-spot-ai-generated-lies-on-a-resume)
- Recruiters are deploying AI to detect inconsistencies in applications — [Analytics India Magazine](https://analyticsindiamag.com/ai-features/ai-is-becoming-the-recruiters-lie-detector)

### Inferences
- Liability sits primarily with the candidate, who signs and sends the document; Indian employers routinely terminate for misrepresentation found in background verification, and serious fabrication can attract cheating/forgery provisions (background knowledge: Indian Contract Act ss.17-19 on fraud/misrepresentation; Bharatiya Nyaya Sanhita cheating and forgery offences; not sourced this session). The platform's exposure is consumer-protection/negligence style claims and reputational damage if its model invents employers, titles, metrics or degrees.
- Product controls that follow: (1) a verified "fact base" per candidate (parsed resume + candidate-confirmed additions) as the only source for claims, with generation constrained to rephrase/reorder/select, never to add employers, dates, titles, degrees or numbers; (2) diff view highlighting any sentence not traceable to the fact base; (3) explicit per-document approval before send, logged; (4) terms placing accuracy responsibility on the candidate; (5) case studies framed as the candidate's outside-in analysis using public information, labelled as such, with no fabricated company data and no confidential information from the candidate's current employer.
- The case study is the differentiator and also the riskiest artefact: hallucinated facts about the target company in front of its founder are worse than no case study. Ground it in cited public sources and show the candidate the sources.
- "AI-generated application" backlash is a market risk: volume automation without quality gating will lower reply rates for all users of the platform if recipients learn to recognise its output.

### Gaps
- No source found on specific employer policies banning or penalising AI-written applications in India, nor any Indian case on liability of a resume-writing service for fabricated content.
- No data on reply-rate differences between AI-generated and human-written cold applications.

---

## 10. Summary table: feature -> policy/legal status -> risk -> compliant design alternative

### Takeaway
Three features as originally envisioned are blocked or high risk (LinkedIn message automation and inbox sync, platform-sent WhatsApp, scraping LinkedIn/Naukri); the rest are feasible with a candidate-in-the-loop design, consent-first data handling built for the May 2027 DPDP deadline, and disclosure on synthetic voice.

### Cited Findings
- All rows below rest on the sources cited in sections 1-9; the principal primary sources are the [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement), [LinkedIn Help: Prohibited software and extensions](https://www.linkedin.com/help/linkedin/answer/a1341387), [Sign in with LinkedIn OIDC docs](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2), [Google Workspace API user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy), [Google email sender guidelines](https://support.google.com/a/answer/81126), [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/), [PIB note on DPDP Rules](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf) and [LiveLaw on the Feb 2026 IT Rules amendment](https://www.livelaw.in/top-stories/centre-notifies-it-rules-amendment-to-regulate-ai-generated-content-522623).

### Inferences

| Feature | Policy / legal status (Dec 2026) | Risk | Compliant design alternative |
|---|---|---|---|
| "Connect LinkedIn" login | Official OIDC: name, photo, locale, email only | Low | Use OIDC for sign-in; get profile from resume upload or user-uploaded LinkedIn PDF/data export |
| Import full LinkedIn profile automatically | No official API; scraping/extension copying prohibited by s.8.2 and Help page | Blocked (official) / High (unofficial) | Resume parse + user paste/upload of own profile PDF |
| Send LinkedIn messages / connection requests from the app | No official API; bots, automated messaging, credential/cookie sharing, extensions and AI agents all prohibited | High (user account restriction; C&D to company) | Draft message in app, copy to clipboard, open recipient profile in LinkedIn; user clicks send; user marks "sent" |
| Read LinkedIn inbox / track replies in app | No official API; needs session access (Unipile-style), prohibited | High | Manual status update; or parse LinkedIn notification emails in the user's connected mailbox (needs Gmail restricted scope) |
| Use Unipile / HeyReach-type API as backend | Technically available (~EUR 5/account/month); reverse-engineered, unaffiliated; can break without notice | High | Avoid for core flow; if offered, opt-in, warned, low volume, never default |
| Job listings from employer ATS/career pages | Public job facts; no personal data | Low | Primary source; link to employer's own application URL |
| Scraping LinkedIn Jobs / Naukri | Terms prohibit; LinkedIn actively litigates; Indian s.43 + contract exposure | High | Licensed feeds or ATS endpoints; user-pasted job URL parsed on demand |
| Company categorisation, funding stage, compensation research | Company-level data, not personal | Low | Licensed data providers and public filings; show sources and ranges |
| Find hiring manager's work email | DPDP s.3(c)(ii) exemption only if the person/legal duty made it public; enrichment/guessing is unsettled; substantive DPDP duties from ~13 May 2027 | Medium (India) / Medium-High (EU recipients) | Prefer published addresses and official careers/recruiting aliases; suggest, let candidate confirm; do not build a cross-user contact database; honour removal requests |
| Send application email from candidate's own mailbox | No Indian anti-spam statute for email; provider rules on authentication and spam rate | Low | OAuth send scope; per-email candidate approval; address verification; daily caps; no tracking pixels by default |
| Read candidate's mailbox to track replies | Gmail restricted scope: CASA assessment annually, Limited Use, no model training on mail | Medium (cost/time, not legality) | Launch send-only; add read scope after CASA; restrict to threads the product started; no-retention LLM terms |
| AI voice note in candidate's cloned voice | Own voice with consent lawful; Feb 2026 IT Rules require labelling/metadata of synthetic audio; vendor requires live self-verification | Medium (perception) / Low (legal) | Default to self-recorded from AI script; cloned voice opt-in with live verification, visible "AI-generated from my voice" disclosure and embedded metadata |
| Platform-sent WhatsApp to hiring manager | Business Platform needs recipient opt-in and template; unofficial APIs breach terms | Blocked (official) / High (unofficial) | Candidate sends personally via click-to-chat with supplied text and audio; only to published numbers or after a reply |
| Tailored resume per company | Lawful; fabrication risk rests on candidate, reputational risk on platform | Medium | Fact-base grounding, no invented claims, traceability diff, explicit approval |
| Company-specific case study | Lawful; hallucination and confidentiality risk | Medium | Ground in cited public sources; label as outside-in analysis; candidate review required |
| Storing candidate resume, voice, mail data | Product is a Data Fiduciary; notice/consent/security/erasure enforceable ~May 2027 | Medium | Purpose-wise consent, deletion, breach process, India-ready privacy notice built in from v1 |
| Funnel tracking and negotiation coaching | Internal processing of candidate's own data | Low | Standard consent; present compensation data as ranges with sources, not advice guarantees |

- The pattern across rows: anything where the platform acts as the candidate on a third-party network is blocked or high risk; anything where the platform prepares and the candidate acts is low risk. A "one-tap approve, we open the right screen" interaction keeps most of the speed.

### Gaps
- Items repeatedly flagged as unverified this session and worth a targeted follow-up before the feasibility sign-off: DPDP penalty and cross-border provisions from the Gazette text; Gmail scope classification and CASA cost; LinkedIn data-export contents; Naukri terms; ProAPIs outcome; the reported Nov 2026 Google "Workspace AI Tools Addendum"; practitioner ban-rate reports for Unipile/HeyReach-connected accounts.
