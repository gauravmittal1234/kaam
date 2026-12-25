# Candidate groups — technical and legal feasibility notes

Research date: 25 December 2026. Scope: Slack/Telegram-style groups where job seekers post messages, links and files to each other; hiring teams cannot see groups. India-focused product, Indian company, Indian users.

How to read this file:
- **[Fetched]** = I opened the page and read the fact there.
- **[Search]** = the fact came from a search-result summary of the page; the page itself was not opened or refused the fetch.
- **[Computed]** = my arithmetic from fetched list prices. Vendors usually move customers to negotiated plans at that scale, so treat as a ceiling.
- **[Not confirmed]** = could not be verified; listed again in section 8.
- Government sites (meity.gov.in, pib.gov.in, digitalindia.gov.in) returned HTTP 403 to every fetch. The gazette texts were therefore **not read directly**. Legal facts below rest on law-firm notes (Khaitan, AZB, Nishith Desai, Legal500), a PIB explainer PDF that did load, and the Supreme Court order text.
- This is research, not legal advice. Have Indian counsel confirm before launch.

---

## 1. Real-time messaging build options

### 1.1 Price table (USD per month, list prices)

| Option | ~1,000 MAU | ~10,000 MAU | ~100,000 MAU | Built-in moderation | India region |
|---|---|---|---|---|---|
| **Stream Chat** | $0 (Build: 1,000 MAU, 100 concurrent) | $399 billed annually / $499 monthly (Start: 10,000 MAU, 500 concurrent) | ~$8,499 [Computed: $399 + 90,000 × $0.09 overage]; Enterprise is custom | Yes. Blocklist/regex/user flags free; AI moderation billed per use (see 5) | Mumbai [Search — see note a] |
| **Sendbird** | Free trial (page shows conflicting limits: 1,000 MAU/20 connections vs 100 MAU/10) or Starter 5K $349 annual / $399 monthly | [Not confirmed] — only the 5K tier is priced on the page | [Not confirmed] — Enterprise custom | Starter: "basic moderation". Pro ($499/$599 at 5K): adds image moderation. "Advanced Moderation" is an add-on | Mumbai listed among nine AWS regions [Fetched] |
| **CometChat** | Basic $239 annual / $298.75 monthly; Advanced $359 / $448.75 | Basic $299 / $373.75; Advanced $399 / $498.75 | Contact sales (50,000 MAU: Basic $1,349, Advanced $1,649 annual) | Basic: word/pattern rules, profanity, phone/email detection. Advanced: AI moderation (toxicity, spam, image/video explicitness), webhooks. Enterprise: malware scanner, pre-event webhook | Yes — API regions US, EU, IN [Fetched] |
| **TalkJS** | $279 monthly / $239 annual-equivalent (Basic includes 10,000 MAU) | $279 / $239 | ~$2,819 [Computed: Growth $569 + 75,000 × $0.03]; or Enterprise | Thin: contact-info masking and word blacklists only | Not stated on pricing page [Not confirmed] |
| **PubNub** | $98 (Growth: 1,000 MAU) | ~$1,448 [Computed: $98 + 9,000 × $0.15] | Pro, custom (list overage would be ~$14,948) | None listed per plan; "Illuminate" add-on mentions moderation | Mumbai point of presence; a 2020 PubNub post says data can be stored locally in India [Fetched] |
| **Supabase Realtime** | ~$25 (Pro: 500 peak connections, 5M messages) | ~$50–100 [Computed estimate, note b] | ~$300–450 [Computed estimate, note b] | None — build it | Mumbai `ap-south-1` [Fetched] |
| **Ably** | $29 (Pro: 1K MAU, billed annually) | ~$479 [Computed: $29 + 9,000 × $0.05] | ~$4,979 [Computed]; Enterprise custom | None found on pricing page | [Not confirmed] — FAQ says 15+ AWS datacentres, no list, no residency statement |
| **Pusher Channels** | $0–49 (Sandbox 100 connections / Startup 500) | $49–99 (Startup 500 / Pro 2,000 connections) | $299–499 (Business 5,000 / Premium 10,000 connections) | None; also no message history — transport only | Mumbai cluster `ap2` [Fetched] |
| **Firebase (Firestore)** | Likely $0 (free: 50K reads, 20K writes per day) | Low; per-operation price not on the Firebase page [Not confirmed] | [Not confirmed] — reads scale with members × messages, can spike | None — build it | Mumbai `asia-south1`, Delhi `asia-south2` [Fetched] |
| **Self-built (Postgres + WebSockets)** | Marginal infra on existing servers | Same order as Supabase row | Same order as Supabase row, plus on-call burden | None — build it | Wherever the app is hosted |

Notes:
- (a) Stream: a search summary of Stream's "Application Region" docs lists US East, EU West, Singapore, Sydney, Mumbai, and says the region cannot be changed after app creation. The doc URLs I tried returned 404, and the multi-region page that loaded only says "At the app level you can control the primary region. This is where your data is stored." Confirm Mumbai in the Stream dashboard before committing.
- (b) Supabase estimate assumes 5–10% of MAU connected at peak. Pricing: $10 per 1,000 peak connections over 500, $2.50 per million messages over 5M, compute $15–210/month by size. Message volume is the main unknown.
- Stream also advertises a maker credit: free if fewer than 5 team members and under $10k monthly revenue, "availability is limited".
- Pusher and Ably prices are driven by connections/messages or MAU, not by features; neither gives chat UI, threads or moderation.

### 1.2 Sources
- Stream pricing: https://getstream.io/chat/pricing/
- Stream moderation pricing: https://getstream.io/moderation/pricing/
- Stream region: https://getstream.io/chat/docs/javascript/multi_region/ ; https://getstream.io/chat/docs/php/application_region (404 on fetch, seen via search)
- Sendbird pricing and regions: https://sendbird.com/pricing/chat
- CometChat pricing: https://www.cometchat.com/pricing ; regions: https://www.cometchat.com/docs/rest-api/chat-apis
- TalkJS pricing: https://talkjs.com/pricing/
- PubNub pricing: https://www.pubnub.com/pricing/ ; India: https://www.pubnub.com/blog/pubnub-innovation-realtime-communication-regulatory-compliance-india/
- Supabase pricing: https://supabase.com/pricing ; regions: https://supabase.com/docs/guides/platform/regions
- Ably pricing: https://ably.com/pricing ; datacentres: https://faqs.ably.com/where-are-ablys-servers-and-datacenters-located-around-the-world
- Pusher pricing: https://pusher.com/channels/pricing/ ; clusters: https://pusher.com/docs/channels/miscellaneous/clusters/
- Firebase pricing: https://firebase.google.com/pricing ; Firestore locations: https://firebase.google.com/docs/firestore/locations

### 1.3 Reading of the options
- Managed chat costs roughly $240–500/month from day one and several thousand at 100,000 MAU. Self-built or Supabase stays under roughly $500/month at 100,000 MAU but moderation, reporting, audit trail, search and file scanning all have to be built.
- The legal duties in section 2 (3-hour takedown, 180-day preservation of removed content, complaint queue with 2-hour and 36-hour clocks) need an admin/moderation console regardless of vendor. Managed vendors give part of this; none of them gives the Indian grievance workflow.
- If the platform already runs on Supabase (a Supabase connector is present in this workspace — not checked), Supabase Realtime in Mumbai plus an external moderation API is the cheapest path. CometChat is the only managed vendor with a confirmed India API region and public prices up to 50,000 MAU.

---

## 2. Indian intermediary law

### 2.1 Section 79, IT Act 2000 (safe harbour)
- s.79(1): an intermediary is not liable for third-party information it hosts, subject to (2) and (3).
- s.79(2): applies if the intermediary does not initiate the transmission, select the receiver, or select or modify the information, and "observes due diligence" and government guidelines.
- s.79(3): lost if the intermediary conspired, abetted or aided the unlawful act, or, on receiving actual knowledge or government notification, fails to expeditiously remove the material.
- Source (statute text reproduced): https://indiankanoon.org/doc/844026/
- AZB overview (dated 11 Dec 2026): immunity extends to general law including defamation; Rule 7 of the IT Rules removes safe harbour for any intermediary that fails to observe the Rules. https://www.azbpartners.com/bank/intermediary-liability-in-india-an-overview/
- *Shreya Singhal* (2015) read "actual knowledge" as a court order or government notification. The Karnataka High Court in *X Corp v. Union of India* (2025, Sahyog portal) held Shreya Singhal does not govern the 2021 Rules; appeal pending; Supreme Court stayed related proceedings on 22 July 2026 (AZB, same URL). Outcome open.

### 2.2 IT (Intermediary Guidelines and Digital Media Ethics Code) Rules 2021 — duties for every intermediary (Rule 3)
Current position after the 2025 and 2026 amendments:

| Duty | Rule | Current requirement | Was |
|---|---|---|---|
| Publish rules, privacy policy, user agreement; tell users what they must not post (list in Rule 3(1)(b)) | 3(1)(a),(b) | Required | Same |
| Remind users of consequences of breaking the terms | 3(1)(c) | At least once every 3 months | Yearly |
| Take down on court order or government "reasoned intimation" | 3(1)(d) | **3 hours** | 36 hours |
| Preserve removed content and related records | 3(1)(g) | 180 days | Same |
| Keep a user's registration information after account deletion | 3(1)(h) | 180 days | Same |
| Give information/assistance to authorised agencies on written order | 3(1)(j) | 72 hours | Same |
| Report cyber security incidents to CERT-In | 3(1)(l) | Required | Same |
| Name a Grievance Officer and publish contact details and complaint mechanism | 3(2)(a) | Required, prominently | Same |
| Acknowledge a complaint | 3(2)(a) | 24 hours (per 2021 text; not re-confirmed after 2026) | Same |
| Resolve a complaint | 3(2)(a)(i) | **7 days** | 15 days |
| Act on complaints seeking removal of Rule 3(1)(b) content | 3(2)(a)(i) | **36 hours** | 72 hours |
| Remove nudity / sexual content / impersonation incl. morphed images, on complaint by the person | 3(2)(b) | **2 hours** | 24 hours |
| Users may appeal to the Grievance Appellate Committee | 3A | Applies | Same |

Sources: AZB overview (URL above); Nishith Desai table https://www.nishithdesai.com/research-and-articles/hotline/technology-law-analysis/deepfakes-disclosure-and-due-diligence-unpacking-indias-sgi-amendments-15532 ; Khaitan ERGO 16 Feb 2026 https://khaitanco.com/sites/default/files/2026-02/ERGO%20-%20IT%20Rules%20Amendment%20-%2016%20February%202026.pdf ; Khaitan 2021 newsletter https://www.khaitanco.com/sites/default/files/2021-03/Intermediaries%20and%20Digital%20Media%20Rules%202021_.pdf

Khaitan states the shortened timelines "will impact all intermediaries, including social media intermediaries".

### 2.3 Significant social media intermediary (SSMI)
- Threshold: 50 lakh (5 million) registered users in India, notified 25 February 2021 (Khaitan 2021; AZB). Gazette number not confirmed.
- Extra duties (Rule 4): Chief Compliance Officer resident in India (personally liable), nodal contact person for 24×7 law-enforcement coordination, Resident Grievance Officer, physical contact address in India, **monthly compliance report** (complaints received, action taken, items removed by proactive monitoring), first-originator tracing for messaging services on court order, technology measures against CSAM/rape content, voluntary user verification, notice and dispute opportunity before removal.
- Rule 6: the government may impose Rule 4 duties on a smaller intermediary that poses material risk.
- The monthly report is an SSMI duty only. An ordinary intermediary has no monthly reporting duty.
- A candidate-groups feature is far below the threshold. Whether a job platform with groups counts as a "social media intermediary" at all (one that "primarily or solely" enables interaction between users) is arguable; Rule 3 duties apply either way.

### 2.4 Amendments 2025–2026
1. **Rule 3(1)(d) amendment** — notified 22 October 2025, in force 15 November 2025. Takedown intimations only from Joint Secretary rank (or Director where none) or, for police, DIG rank; must state reasons, legal basis and specific URL; monthly review by a Secretary-level officer. Sources: Khaitan ERGO 24 Oct 2025 https://www.khaitanco.com/sites/default/files/2025-10/ERGO%20-%20Amendment%20to%20Rule%203(1)(d)%20of%20the%20IT%20Rules%20(24%20Oct%202025).pdf ; PIB release https://pib.gov.in/PressReleasePage.aspx?PRID=2181719 (403 on fetch, seen via search).
2. **Amendment Rules 2026 (synthetic content)** — notified 10 February 2026, in force 20 February 2026; cited as G.S.R. 120(E) [Search]. MeitY copy: https://www.meity.gov.in/static/uploads/2026/02/550681ab908f8afb135b0ad42816a1c9.pdf (403 on fetch).
   - Defines "synthetically generated information" (SGI): audio, visual or audio-visual content artificially created or altered to look real. **Text-only content is excluded**; so are routine edits and good-faith document preparation.
   - Intermediaries that offer tools to create or modify SGI must label it and block certain categories. This applies only if the platform itself offers generation tools.
   - SSMIs must collect a user declaration on whether uploaded content is SGI and verify it. Not applicable below the threshold.
   - Shortened all the timelines in 2.2 and made the user reminder quarterly.
   - Makes the duty to report certain offences (including POCSO offences) an explicit part of due diligence.
3. **Draft Second Amendment Rules 2026** — released 30 March 2026, comments closed April 2026. Would make MeitY advisories, directions, SOPs and codes of practice part of due diligence (non-compliance costs safe harbour) and add a 180-day retention duty for certain user and grievance data. **Not notified** as of a Legal500 article dated 18 June 2026 (page modified 27 October 2026); AZB's 11 December 2026 overview does not mention it. Sources: https://www.legal500.com/intelligence/india/media-telecoms-it-entertainment/recalibrating-intermediary-liability-indias-draft-second-amendment-to-the-it-rules-2026 ; https://theprint.in/india/governance/comply-or-lose-safe-harbour-meitys-draft-amendment-to-it-rules-lets-govt-give-platforms-binding-orders/2892174 [Search]
4. Government is reported to be examining a wider review of safe harbour [Search]: https://theprint.in/india/govt-now-examining-review-of-safe-harbour-shield-that-lets-social-media-giants-off-the-hook/3006196/

---

## 3. DPDP Act 2023 and DPDP Rules 2025

### 3.1 Status and dates
- Rules notified 14 November 2025 per PIB (some law firms say gazetted 13 November). PIB explainer [Fetched]: https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf
- Phased start [Search, consistent across Bar & Bench, AZB, SCC Online]:
  - On notification: Rules 1, 2, 17–21 (Data Protection Board set-up).
  - November 2026: Rule 4 (consent manager registration).
  - **13/14 May 2027**: Rules 3, 5–16, 22, 23 — notice, consent, security, breach reporting, retention, children's data, rights.
- So in December 2026 the substantive duties are not yet in force. Until May 2027, s.43A of the IT Act and the 2011 sensitive-personal-data rules still apply (AZB).
- MeitY proposed bringing forward dates for significant data fiduciaries; described as a proposal only [Search]: https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs
- A DPDP (Removal of Difficulties) Order 2026 made two textual amendments to the Act [Search]: https://www.india-briefing.com/news/dpdp-removal-of-difficulties-order-2026-consent-data-audit-47274.html/
- Board: in May 2026 MeitY invited applications for Chairperson and members [Search]. Whether the Board is now sitting is not confirmed.
- Rules full text (MeitY, 403 on fetch): https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf

### 3.2 What applies to group content
- The platform is a data fiduciary for account data and for the messages, files and metadata it stores. It needs a clear standalone consent notice stating the purpose (PIB).
- Posts often carry **other people's** personal data: interviewer names, recruiter phone numbers, offer letters, salary slips, screenshots of chats. How the Act's exemptions (personal/domestic use by an individual; data the person made public themselves) apply to user posts about third parties was not resolved by any source read. [Not confirmed]
- Rights requests (access, correction, erasure) must be answered within 90 days (PIB).
- Penalties: up to ₹250 crore for security failures; up to ₹200 crore each for breach-notification failures and children's-data violations; up to ₹50 crore otherwise (PIB).

### 3.3 Children (under 18)
- A child is anyone under 18. Verifiable consent of a parent or guardian is needed before processing a child's data. Tracking, behavioural monitoring and targeted advertising aimed at children are barred (Act s.9) [Search].
- Rule 10: the fiduciary must use "appropriate technical and organisational measures" to get parental consent first and check the parent is an identifiable adult, using details it already holds, details the parent gives, or a virtual token from an authorised entity such as DigiLocker. Source (reproduction of rule text): https://www.dpdpa.com/dpdparules/rule10.html
- The Rules do not prescribe an age-verification method for ordinary adult users. Whether a self-declared "I am 18 or older" is enough is not settled in what I read. [Not confirmed]
- Practical position: a job platform can be made 18+ in its terms with a date-of-birth gate, and groups closed to anyone under 18. This avoids building parental-consent flows but needs counsel's sign-off.

### 3.4 Breach notification (Rule 7)
- Tell each affected user "without delay": what happened, likely consequences, mitigation, what they can do, a contact.
- Tell the Board without delay; send a detailed report within 72 hours of becoming aware (extendable by the Board).
- Source: https://www.dpdpa.com/dpdparules/rule7.html
- Separate from this, cyber incidents go to CERT-In under IT Rule 3(1)(l). CERT-In's own reporting window was not checked. [Not confirmed]

### 3.5 Retention and erasure on account deletion (Rule 8)
- Erase personal data once the purpose is served or consent is withdrawn, unless a law requires retention.
- IT Rules pull the other way: keep registration information 180 days after account cancellation, and removed content 180 days. Retention required by law is a permitted exception, so the workable design is: delete on request, hold the legally required subset for 180 days, then purge.
- Logs: keep at least one year (Rule 8(3)).
- The fixed "erase after 3 years of inactivity, with 48 hours' notice" rule applies only to e-commerce and social media entities with at least 2 crore registered users in India and gaming intermediaries with 50 lakh — not to a small platform.
- Source: https://www.dpdpa.com/dpdparules/rule8.html
- Open design question: when a user deletes their account, do their past group messages disappear or stay as "deleted user"? Messages are their personal data, so the safer default is deletion or irreversible anonymisation after the 180-day hold. Needs counsel.

---

## 4. Defamation and pay-disclosure risk

### 4.1 Exposure
- Section 79 shields the platform from liability for users' defamatory posts if due diligence is observed and takedowns happen on time. Defamation is expressly one of the grounds for a Rule 3(1)(d) order (Khaitan Oct 2025 footnote).
- The exposure is operational: after a court order the platform has **3 hours**. Missing it risks safe harbour (Rule 7).
- Employers in India get interim takedown orders quickly, including without notice and against unnamed posters.

### 4.2 Indian orders found (none against Glassdoor, Blind, Grapevine or AmbitionBox)
- **Vodafone Idea v. Dara Singh**, Delhi High Court, order 23 December 2026 (Justice Swarana Kanta Sharma). LinkedIn told to remove five posts and threads within 36 hours of receiving the order and URLs. The ex-employee was found, prima facie, to have **breached confidentiality by publishing his salary details and relieving letter**. Two posts criticising work culture and leadership were left up pending hearing. [Fetched] https://barandbench.com/news/litigation/delhi-high-court-orders-takedown-of-ex-vodafone-idea-employees-linkedin-posts-linking-agr-relief-to-corruption
- **PhysicsWallah v. former employee**, Delhi High Court, interim takedown of disparaging social media comments [Search]: https://www.barandbench.com/news/delhi-high-court-orders-takedown-of-comments-against-physicswallah-by-former-employee
- **The Lost Hostels v. John Doe**, Delhi court, May 2026: takedown of anonymous posts ordered without prior notice [Search]: https://thebarbulletin.com/delhi-court-takedown-anonymous-online-defamation-kerala-hostel/
- **Narula v. Indijobs / HubPages**, Delhi High Court: site ordered to remove content and disclose the blogger's identity [Search]: https://law.asia/?p=78725
- **Operation Mercy India v. Meta**, Delhi High Court, February 2026: jurisdiction in suits against anonymous defendants [Search].
- Searches for Indian orders naming Glassdoor, Blind, Grapevine or AmbitionBox returned nothing. Absence in search is not proof none exist.

### 4.3 How comparable platforms handle it
- **Glassdoor**: says its first response to an identity request is to decline; acts only on properly served legal process and then contests it; requires the claimant to show a prima facie claim tied to specific statements. A US court still ordered it to identify reviewers in the Zuru case (2022). Does not delete reviews at an employer's request; removes those that break content rules. [Search — Glassdoor's own page returned 403] https://www.glassdoor.com/about/trust/protecting-user-anonymity/ ; https://fortune.com/2022/07/19/glassdoor-court-order-reveal-employees-behind-anonymous-reviews/
- **Blind**: verifies employer by work email, says emails are not stored and account activity is kept separate from verification [Search — app-store listing; Blind's terms page returned 404].
- **Grapevine (India)**: describes itself as an anonymous professional community with verified colleagues in private company groups. Its terms and privacy pages returned HTTP 429, so its anonymity design, grievance officer and takedown process are [Not confirmed].

### 4.4 Design consequences
- Indian law gives no US-style shield against unmasking: Rule 3(1)(j) requires identity information to authorised agencies within 72 hours of a written order, and courts order disclosure. Do not promise users anonymity from legal process.
- Salary numbers typed as text carry less risk than uploaded offer letters, payslips and relieving letters, which are confidential documents with personal data on them. Consider structured pay fields and blocking or redacting document uploads.
- Named-individual allegations are the highest-risk content. A report button, a grievance queue with clocks, and a preserved copy of removed content are required by the Rules anyway.
- Whether any Indian statute restricts employees from sharing their own pay was not researched. [Not confirmed]

---

## 5. Moderation tooling and CSAM duties

### 5.1 Automated moderation APIs

| Tool | Price | Coverage | Indian languages | Source |
|---|---|---|---|---|
| OpenAI Moderation (`omni-moderation-latest`) | Free; rate limits by usage tier | Text and images; 13 categories. `sexual/minors` is text-only — it is not an image CSAM detector | Tested on 40 languages; largest gains in Telugu (6.4×), Bengali (5.6×), Marathi (4.6×). Hindi and Hinglish not mentioned | https://developers.openai.com/api/docs/guides/moderation ; https://openai.com/index/upgrading-the-moderation-api-with-our-new-multimodal-moderation-model/ |
| Google Perspective API | Free | Text toxicity; Hindi listed | **Shuts down 31 December 2026. Do not build on it.** | https://perspectiveapi.com/ |
| Hive Moderation | Text $0.50 per 1,000; visual $3.00 per 1,000; self-serve capped at 100 requests/day; CSAM detection "Contact Sales" | Text, image, CSAM | Not stated | https://deploy.com/pricing (thehive.ai/pricing redirects here) |
| Stream AI Moderation | Text $2.00 per 1,000; image $4.00 per 1,000; image + CSAM $6.00; image + OCR + CSAM $10.00; $100 free usage/month | Text, image, video, audio | Vendor claims "200+ languages" | https://getstream.io/moderation/pricing/ |
| CometChat | Bundled from Advanced plan | Toxicity, spam, image/video explicitness; malware scan on Enterprise | Not stated | https://www.cometchat.com/pricing |
| Sendbird | Basic in Starter; image moderation in Pro; Advanced Moderation add-on | — | Not stated | https://sendbird.com/pricing/chat |

- No vendor page read makes a verified claim about code-mixed Hinglish or romanised Indian languages. Needs a test on real sample messages. [Not confirmed]
- OCR matters here: abuse and personal data will arrive as screenshots.

### 5.2 CSAM reporting duties in India
- POCSO Act ss.19–21 and POCSO Rules 2020 Rule 11 require reporting of child sexual material; an intermediary has added duties under Rule 11. Rule text not read directly. [Search]
- **Supreme Court, *Just Rights for Children Alliance v. S. Harish*, order dated 15 October 2026 (2026 INSC 1149)** [Fetched — order text]: https://www.verdictum.in/pdf_upload/2026/10/17/41028202652475330judgement15-oct-2026watermark-1786338.pdf
  - Removing the content is not enough for safe harbour; the intermediary must also report. Reporting only to NCMEC (US) does not satisfy POCSO.
  - Report to the Special Juvenile Police Unit, local police and/or the cyber-crime portal.
  - Timeline: within **2 hours** of removal (own detection or court/government order) or of resolving the complaint.
  - Every intermediary must show grievance officer details prominently on the home page/screen, keep them current, and offer a distinct, plainly named CSAM report category reachable within two steps from the content, profile, group or link.
  - A notice must be shown in place of removed material.
  - A national hash and URL database is to be set up; matches must be removed immediately; weekly consolidated report of matches.
  - Paragraphs 317–319 direct the Union to frame guidelines, SOPs and amendments; next hearing was listed for 10 December 2026. What happened on that date, and which directions bind intermediaries directly before guidelines issue, is [Not confirmed].
- Proactive hash-scanning under IT Rule 4(4) is an SSMI duty, but the 2026 amendment made offence reporting an express due-diligence item for all intermediaries (Khaitan Feb 2026).
- For a platform accepting image/file uploads: image scanning with a CSAM-capable vendor (Hive, Stream) or restricting uploads at launch is the defensible position.

---

## 6. Does a community feature raise retention?

Evidence is weak and mostly vendor-authored. All items below are [Search] — the underlying pages were not opened.
- social.plus (community SDK vendor): 10–35% retention lift for apps with community features versus without; cross-app comparison, not causal. https://www.social.plus/answers/how-an-in-app-community-improves-app-retention
- Amity (same vendor family) via a Stream blog: "up to 40%" retention boost; no method given. https://getstream.io/blog/in-app-community/
- Bettermode case study, AppJobs (gig-work marketplace): 8–10% week-over-week engagement and retention growth among community members. https://www.casestudies.com/company/bettermode/case-study/appjobs-is-building-the-friendliest-marketplace-for-gig-economy-with-tribe-platform-as-a-key-enabler
- Apna (India): 60–70+ professional communities; founder claimed "over 95%" retention in 2021 without saying of whom; no community-level numbers published. https://techcrunch.com/2021/03/01/apple-alum-jobs-app-apna-for-india-workers-raises-12-5-million
- Nothing published by Blind, Fishbowl/Glassdoor, LinkedIn or Grapevine on retention lift from groups was found.
- Structural point from a job-board source: people job-hunt rarely, so groups mainly help keep users between searches. https://cavuno.com/blog/job-board-retention

Conclusion: no independent, controlled number exists in what was found. Treat retention lift as a hypothesis to test with a small pilot, not a known return.

---

## 7. Legal duties checklist (ordinary intermediary, below 50 lakh users)

Before launch:
- [ ] Terms, privacy policy and community rules published, covering the Rule 3(1)(b) prohibited-content list
- [ ] Grievance Officer named with contact details and complaint mechanism, prominent on home page/screen
- [ ] Report button on every message, group and profile, with a distinct CSAM category reachable in two steps
- [ ] Complaint queue with timers: acknowledge 24 h; nudity/impersonation 2 h; unlawful-content removal 36 h; everything else 7 days
- [ ] Round-the-clock path to act on a court order or government intimation within 3 hours
- [ ] Removed content and related records preserved 180 days, out of user view
- [ ] Registration data kept 180 days after account deletion, then purged
- [ ] Process to answer written agency information orders within 72 hours
- [ ] CSAM: removal plus report to SJPU / police / cyber-crime portal within 2 hours; notice shown in place of removed item
- [ ] Quarterly reminder to users about consequences of breaking the rules
- [ ] 18+ gate (or parental-consent flow) — decide with counsel
- [ ] Cyber-incident reporting route to CERT-In

By 13/14 May 2027 (DPDP):
- [ ] Standalone consent notice; consent withdrawal as easy as giving it
- [ ] Breach plan: users without delay, Board without delay plus detailed report in 72 hours
- [ ] Erasure on request/withdrawal, subject to the 180-day holds; logs kept one year
- [ ] Rights requests answered within 90 days; published contact for data queries

Only at 50 lakh registered users: Chief Compliance Officer, nodal contact, Resident Grievance Officer, monthly compliance report, AI-content declarations, proactive detection tooling.

---

## 8. Not confirmed

1. Gazette texts of the IT Rules amendments (Oct 2025, Feb 2026) and the DPDP Rules — MeitY/PIB returned 403; facts taken from law-firm notes.
2. Whether the draft Second Amendment Rules 2026 has been notified since October 2026.
3. Outcome of the Supreme Court hearing listed for 10 December 2026 in the CSEAM matter, and whether its directions bind intermediaries directly before government guidelines issue.
4. Exact text of POCSO Rules 2020 Rule 11 and the s.21 penalty.
5. Whether the 24-hour complaint acknowledgement survived the 2026 amendment unchanged.
6. Whether a job platform with groups is a "social media intermediary" under Rule 2(1)(w).
7. DPDP: whether self-declared age is sufficient; how the Act treats third-party personal data inside user posts; whether the proposed earlier dates for significant data fiduciaries were adopted; whether the Data Protection Board is functioning; exact notification date (13 vs 14 November 2025).
8. CERT-In incident reporting window.
9. Any Indian court order against Glassdoor, Blind, Grapevine or AmbitionBox — none found.
10. Grapevine's and Blind's own terms (pages would not load); Glassdoor's policy read only through search summaries.
11. Any Indian statute on employees sharing pay information.
12. Sendbird prices above the 5K tier; Sendbird free-tier limits (page contradicts itself).
13. Stream's Mumbai region (seen in a search summary of the docs; doc page 404).
14. Ably and TalkJS data-region availability in India.
15. Firestore per-operation prices beyond the free quota; Realtime Database region list.
16. All 100,000-MAU managed-chat figures are computed from list overage rates, not quoted.
17. Hinglish / romanised Indian-language accuracy of any moderation API.
18. All retention figures in section 6 (vendor claims, pages not opened).
