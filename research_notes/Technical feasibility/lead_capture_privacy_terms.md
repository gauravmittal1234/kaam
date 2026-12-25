# Lead capture, privacy policy and terms: feasibility notes

Research date: 25 December 2026. Scope: India-focused AI job-hunting platform; static marketing site (HTML/CSS/JS, no backend) advertised on Google and Meta; product will use restricted Gmail scopes (send + read), find hiring-manager work emails, and call third-party LLM APIs.

Status key: **[P]** = read on a primary source (official doc, regulator, vendor's own page) during this research. **[S]** = secondary source only (law-firm commentary, third-party guide, search snippet). **[NC]** = not confirmed.

This is research, not legal advice. Items marked [S]/[NC] need a lawyer or the vendor to confirm.

---

## 1. Lead capture (waitlist form) for a static site

### Comparison

| Option | Free tier | Paid from | Spam protection | Where data sits | Double opt-in |
|---|---|---|---|---|---|
| **Supabase table + Edge Function** | 500 MB DB/project, 500k edge invocations, 2 active projects, 5 GB egress; **free projects pause after 1 week of inactivity** [P] | Pro from $25/mo [P] | None built in for arbitrary tables. CAPTCHA (hCaptcha / Turnstile) is documented for Auth forms only [P]; for a waitlist table you verify a Turnstile token yourself in the edge function | Your own Postgres; region chosen at project creation, **Mumbai ap-south-1 available**, cannot be changed later [P]. Whether Free plan allows region choice: [NC] | Not built in. Build it: store `pending`, send confirm link via Resend/Loops, flip to `confirmed` |
| **Formspree** | 50 submissions/mo, 30-day dashboard view [P] | Personal $15/mo ($10 annual) 200 subs; Professional $30/mo ($20 annual) 2,000 subs; Business $90/mo ($60 annual) 20,000 subs [P] | Honeypot `_gotcha` + reCAPTCHA on all forms; "advanced spam control" from Professional; custom honeypot/rules on Business [P] | Formspree's servers; country [NC] | Not mentioned on plans page [NC]. Autoresponse email only from Professional [P] |
| **Tally** | Unlimited forms and submissions under a fair-use policy [P] | Pro $24/mo; Business $74/mo [P] | Not stated on pricing page [NC] | **EU (Belgian company, all form data stored in Europe)** [P] | "Verify emails" is a Business-plan feature [P]; respondent emails need Pro [P] |
| **Google Forms + Sheets** | Free with a Google account [NC - not fetched] | n/a | [NC] | Google account/Drive | No native double opt-in [NC] |
| **Airtable** | 1,000 records/base, 1,000 API calls/workspace/mo, 100 automation runs/mo, 5 editors [P] | Team $24/user/mo ($20 annual) [P] | Captcha not mentioned [NC] | Airtable cloud; region [NC] | Not native [NC] |
| **HubSpot free** | Free for up to 2 users; 2,000 marketing emails/mo with HubSpot branding [P]. Form count limit not stated [NC] | Starter "starts at $7/mo per seat" ($20 also shown) [P] | [NC] | HubSpot cloud; region [NC] | **Yes on all plans.** Free/Starter get basic double opt-in (default confirmation email, applies to all forms incl. non-HubSpot forms and Forms API); per-form control needs Professional [P] |
| **Loops** | 1,000 subscribed contacts, 4,000 sends per rolling 30 days, "Powered by Loops" footer [P] | $49/mo [P] | Not documented [NC] | Loops cloud; region [NC] | **Yes** (Settings → Sending). Applies to **Loops forms only; not applied to API-created contacts or CSV** [P] |
| **Resend** | 3,000 emails/mo, 100/day, 3 domains, 1,000 marketing contacts [P] | Pro $20/mo (50k emails); marketing $40/mo for 5,000 contacts [P] | n/a (email API, not a form backend) | Resend cloud | Not mentioned [NC] - build your own confirm link |
| **Cloudflare Pages + D1 + Turnstile** | Pages: 500 builds/mo, 100 custom domains/project [P]. D1: 5M rows read/day, 100k rows written/day, 5 GB [P]. Turnstile: free, unlimited challenges, 20 widgets, 10 hostnames/widget [P]. Pages Functions count against Workers quota (100k/day figure [NC]) | Workers Paid (price not fetched) | **Turnstile, first-party, free** [P] | Your own D1 database. Location hints: wnam/enam/weur/eeur/**apac**/oc - hint is not a guarantee; hard jurisdictions only eu/us/fedramp. **No India-specific location** [P] | Not built in; same DIY pattern as Supabase |

Sources:
- Supabase pricing: https://supabase.com/pricing
- Supabase regions: https://supabase.com/docs/guides/platform/regions
- Supabase CAPTCHA (Auth only): https://supabase.com/docs/guides/auth/auth-captcha
- Formspree plans: https://formspree.io/plans
- Formspree honeypot/reCAPTCHA: https://help.formspree.io/hc/en-us/articles/360013580813-Honeypot-spam-filtering
- Tally pricing: https://tally.so/pricing
- Airtable plans: https://support.airtable.com/docs/airtable-plans and https://airtable.com/pricing
- HubSpot marketing pricing: https://www.hubspot.com/pricing/marketing
- HubSpot double opt-in: https://knowledge.hubspot.com/marketing-email/set-up-double-opt-in-for-emails
- Loops pricing: https://loops.so/pricing
- Loops double opt-in: https://loops.so/docs/contacts/double-opt-in
- Resend pricing: https://resend.com/pricing
- Cloudflare D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Cloudflare D1 data location: https://developers.cloudflare.com/d1/configuration/data-location/
- Cloudflare Turnstile plans: https://developers.cloudflare.com/turnstile/plans/
- Cloudflare Pages limits: https://developers.cloudflare.com/pages/platform/limits/

### Recommendation

**Simplest option that keeps data under the startup's control: Supabase (Mumbai region) table + one Edge Function + Cloudflare Turnstile + Resend for the confirmation email.**

Why:
- The data is in a Postgres database the startup owns, in India, and the same project can become the product backend later (a Supabase connector is already available in this workspace).
- Turnstile is free with unlimited challenges and works on any static page.
- Double opt-in is about 30 lines in the edge function (insert `pending` row with token → send link → confirm endpoint).
- The row can store the consent evidence DPDP needs (notice version, timestamp, purposes ticked) - hosted form tools do not model that well.

Caveats:
- Free Supabase projects pause after a week of inactivity. A waitlist with ad traffic will not be idle, but budget Pro ($25/mo) before running paid ads.
- Insert through the edge function with the service key; do not expose the table to the anon key without RLS.

Fastest zero-code fallback: Tally free (but data sits in the EU with a third party, email verification needs the $74 plan) or HubSpot free (double opt-in included, data in HubSpot's CRM).

Cloudflare Pages + D1 is equally "owned" and all-in-one, but D1 has no India location and would be a second data store alongside whatever backend the product uses.

---

## 2. Consent for a waitlist (email / phone) in India

### DPDP Act 2023 and DPDP Rules 2025

**Commencement** (Rule 1 of the DPDP Rules 2025, G.S.R. 846(E), dated 13 Nov 2025) [P]:
- Rules 1, 2, 17-21: in force on gazette publication.
- Rule 4 (Consent Managers): one year after publication.
- **Rules 3 (notice), 5-16, 22, 23: eighteen months after publication.**
- Source: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf

Date conflict: the gazette notification is dated 13 Nov 2025; PIB's 14 Nov 2025 release and 17 Nov backgrounder say "notified on 14 November 2025"; a 3 Dec 2025 PIB release says 13 November. So 18 months lands on **13 or 14 May 2027**. [P for both dates; exact gazette publication date NC]
- https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014
- https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf
- https://www.pib.gov.in/PressReleasePage.aspx?PRID=2198217

The section-by-section commencement of the **Act** (which sections of the Act are live now vs May 2027) was a separate notification that was not fetched. Commentary says the substantive obligations (ss. 5, 6, 8 etc.) follow the same 18-month timeline. [S] https://www.barandbench.com/law-firms/view-point/meity-notifies-final-digital-personal-data-protection-rules-2025

Practical reading: notice/consent duties are not yet enforceable today (Dec 2026) but become so about five months from now. Build to them from day one - waitlist data collected now will still be held after May 2027, and s.5(2) requires a retro notice for consent taken before commencement.

**Notice content** [P]
- Act s.5(1): notice must accompany or precede the consent request and state (i) the personal data and purpose, (ii) how to withdraw consent and exercise rights (s.6(4), s.13), (iii) how to complain to the Board.
- Act s.5(3) / s.6(3): option to read notice and consent request in English or any Eighth Schedule language; consent request must give contact details of the DPO or other authorised person.
- Rule 3: the notice must
  - (a) be presented and understandable **independently of any other information** (i.e. not buried in the privacy policy or T&Cs);
  - (b) in clear and plain language give at minimum (i) an **itemised description of the personal data** and (ii) the **specified purpose(s) and a specific description of the goods/services or uses** enabled;
  - (c) give the **particular communication link** to the website/app and any other means by which the person may (i) withdraw consent with comparable ease, (ii) exercise rights, (iii) complain to the Board.
- Sources: Act https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf ; Rules PDF above.

**Consent** [P]
- s.6(1): free, specific, informed, unconditional, unambiguous, **clear affirmative action**, limited to data necessary for the specified purpose. (No pre-ticked boxes; separate purposes need separate consent.)
- s.6(4): withdrawal at any time, as easy as giving consent.
- s.6(6): on withdrawal, stop processing and make processors stop within a reasonable time.

**Other duties relevant to a waitlist** [P]
- Rule 9 / s.8(9): prominently publish on the website the business contact information of a person who can answer questions about processing (a DPO is only mandatory for Significant Data Fiduciaries).
- Rule 14(3): publish the grievance response period, **not exceeding 90 days**; Rule 14(1): publish the means for making rights requests.
- Rule 7: breach intimation to each affected person without delay and to the Board, with detailed report within **72 hours**.
- Rule 8(3): retain personal data and processing logs for at least one year from processing, then erase unless another law requires retention.
- Rule 15 / s.16: cross-border transfer permitted subject to any restriction the Central Government notifies.
- s.8(2): a processor may be engaged only under a valid contract.
- Children: verifiable parental consent needed for under-18s (PIB summary) - add an 18+ confirmation to the waitlist.
- Penalties (PIB backgrounder): up to ₹250 crore for security safeguard failure; up to ₹200 crore for breach-notification or children's-data failures; up to ₹50 crore for other violations.
- Startups: s.17(3) lets the Government exempt notified classes of fiduciaries "including startups" from certain provisions; PIB says a simplified framework exists but lists no specifics. Whether any startup notification has been issued: [NC].

**Suggested waitlist consent block** (drafting suggestion, not statutory wording):

> **What we collect:** your name, email address and (optional) mobile number.
> **Why:** (1) to tell you when [Product] opens and give you access; (2) *optional* - to send you product updates and offers by email / WhatsApp.
> **Your choices:** withdraw consent or ask us to correct or delete your data any time at [link] or [privacy@domain]. Unresolved complaints can be taken to the Data Protection Board of India.
> ☐ I am 18 or older and agree to [Company legal name] using my details to manage my waitlist place. *(required, unticked by default)*
> ☐ Send me updates by email. ☐ Send me updates on WhatsApp. *(optional, separate, unticked)*
> Read this notice in: English | हिन्दी | ...

Every email needs a one-click unsubscribe; the footer needs a "withdraw consent" link that is as easy as the sign-up.

### Marketing SMS - TRAI TCCCPR 2018 / DLT [P]

TRAI's "advice to senders" lists the mandatory steps:
1. Register as a **Principal Entity (PE)** with a telecom service provider's DLT portal.
2. Register a **header** (sender ID, up to 11 alphanumeric characters).
3. Register **content templates** (fixed + variable parts).
4. Register **consent templates** and acquire customer consent through the registered consent template before sending.
5. Pass PE ID, header and content ID with each message.

"Failing to follow any steps will not allow you to send CC." Promotional = commercial messages without explicit consent; service = with consent / to complete a transaction.
- https://trai.gov.in/advice-to-senders

Updates:
- TCCCPR Second Amendment Regulations, 12 Feb 2025: https://trai.gov.in/sites/default/files/2025-02/Regulation_12022025.pdf (existence confirmed; full text not read - details [S]).
- TRAI direction 18 Nov 2025 on pre-tagging variable fields in SMS templates: https://trai.gov.in/sites/default/files/2025-11/Directions_18112025_0.PDF [S - snippet].
- Draft Third Amendment issued for consultation 13 Mar 2026; whether finalised: [NC].

Feasibility note: PE registration requires a registered business entity (PAN/GST etc. - exact document list [NC]). OTP/transactional SMS also needs DLT templates. Simplest path for launch: **no marketing SMS; email + WhatsApp only**; use an SMS provider's pre-registered OTP route if phone verification is needed.

### WhatsApp opt-in [P]

WhatsApp Business Messaging Policy:
- May contact people only if they gave their number **and** you have "opt-in permission from the recipient confirming that they wish to receive subsequent messages or calls".
- The business chooses the opt-in method and is responsible for legal compliance.
- Best practice: separate opt-in per message category, explain the value.
- Must honour every block/stop/opt-out request made on or off WhatsApp, and give clear opt-out instructions.
- https://whatsappbusiness.com/policy/ (redirect target of business.whatsapp.com/policy)

### Marketing email

No India-specific anti-spam statute was identified in this research [NC]. The governing rule is DPDP consent (specific purpose, affirmative action, easy withdrawal) plus the email provider's own acceptable-use rules. Double opt-in is not a statutory requirement but gives the evidence of consent that s.6 implies the fiduciary must be able to show.

---

## 3. Ad-platform requirements

### Google Ads

- **Personalised advertising - employment**: the employment/housing/credit targeting restrictions (no gender, age, parental status, marital status, ZIP targeting) are labelled "Access to opportunities categories (**US and Canada only**)". They **do not apply to campaigns targeting India**. [P] https://support.google.com/adspolicy/answer/143465
- **Misrepresentation**: not allowed - "Making inaccurate claims or claims that entice the user with an improbable result"; misleading/omitted identity information; offering services you cannot deliver; failing to clearly disclose the payment model or full expense. There is no employment-specific clause on that page, but "guaranteed job / guaranteed interviews" copy falls under unreliable claims. [P] https://support.google.com/adspolicy/answer/6020955
- **Destination requirements**: working page, original content, display URL matches landing domain, crawlable by AdsBot, accessible in target location. A privacy policy is **not** listed as a general landing-page requirement here. [P] https://support.google.com/adspolicy/answer/6368661
- **Data collection and use**: no collecting personal info "without appropriate disclosures or security measures"; HTTPS for sensitive data; **never pass emails/PII in URLs** (use POST, not GET) - relevant to the waitlist form and thank-you-page redirect. [P] https://support.google.com/adspolicy/answer/6020956
- **Google lead form assets** (if used instead of the site form): a privacy policy URL is mandatory and is shown at the end of the form; good policy history required; Display / direct-to-form Search needs >$1,000 lifetime spend and advertiser verification. [P] https://support.google.com/google-ads/answer/9423234
- **Advertiser verification**: may require a document; organisation name must match documents; verified name and location are shown in ad disclosures and the Ads Transparency Center. India-specific document list not on the page. [P general / NC India documents] https://support.google.com/adspolicy/answer/9703665

### Meta Ads

- **Special Ad Category - employment**: Meta's Advertising Standards say advertisers who are in the US, or who target "the U.S., Canada or parts of Europe", must self-identify employment ads as a Special Ad Category. [P] https://transparency.meta.com/policies/ad-standards/
- Marketing API docs: restrictions (age fixed 18-65+, no gender, min 15 mi/25 km radius, no lookalikes, limited interests) apply to businesses based in the US or reaching US/Canada/Europe. Advertisers outside those regions must still send the `special_ad_categories` field but **can choose NONE**. India is not named. [P] https://developers.facebook.com/docs/marketing-api/audiences/special-ad-category/
- **Conclusion: the employment Special Ad Category is not mandatory for India-only targeting.** It would bite if campaigns also reach NRIs in the US/Canada/Europe.
- Whether a job-hunting *service* (as opposed to a job vacancy) counts as an "employment ad" in Meta's definition: [NC] - the Business Help Center article would not render (https://www.facebook.com/business/help/298000447747885).
- **Deceptive practices**: policies "prohibit ads promoting products, services, schemes or offers using deceptive or misleading practices", including scams to obtain money or personal information. [P] (same Advertising Standards URL)
- **Personal attributes**: ad copy must not assert or imply personal attributes, including "vulnerable financial status". Avoid copy like "Unemployed?" / "Laid off?" / "Struggling to find a job?" addressed to the viewer. [P]
- **Discrimination**: no discriminatory targeting or content. [P]
- **Lead ads (instant forms)**: privacy-policy link requirement and restricted question types could not be read on a Meta page (https://www.facebook.com/legal/terms/lead_ads returned title only). [NC]

### Combined ad-copy rules to adopt
- No "guaranteed job / interview / offer" claims; any numbers (response rates, time-to-offer) must be substantiated and typical.
- Do not imply affiliation with Google, Gmail, LinkedIn or named employers.
- State clearly that this is a paid tool/service if it will be, and show pricing before sign-up asks for money.
- Privacy policy linked in the footer of every landing page and next to the form; HTTPS; no PII in URLs.

---

## 4. Privacy policy must-haves

### Google - restricted Gmail scopes

**Limited Use disclosure** [P] - Google Workspace API User Data and Developer Policy:
- The app or a website for the service must **affirmatively state** that its use of Google data complies with Limited Use. Google's example wording:
  > "The use of information received from Google Workspace scopes will adhere to the Google User Data Policy, including the Limited Use requirements."
  with "Google User Data Policy" linking to https://developers.google.com/terms/api-services-user-data-policy and the Limited Use section.
- **Where**: on the homepage as a link to a dedicated page, or in the privacy policy (it must be easily reachable by users).
- Source: https://developers.google.com/workspace/workspace-api-user-data-developer-policy
- Note: the summariser returned the first part of the sentence verbatim and paraphrased the rest; copy the exact current sentence from the page above when drafting. [exact tail of sentence NC]

**Limited Use rules themselves** [P]
- Use data only to provide or improve user-facing features that are prominent in the app's UI.
- Transfers only: to provide/improve those features with user consent; for security; to comply with law; or in a merger/acquisition with explicit prior consent.
- No humans reading the data except with the user's explicit consent for specific messages, for security/abuse, for legal compliance, or aggregated/anonymised internal operations.
- No selling, no ads use (including retargeting), no creditworthiness use.
- **AI/ML**: no transferring, selling or using user data "to create, train, or improve a machine learning or artificial intelligence model" beyond the specific user's personalised model. Google's verification FAQ additionally says the privacy policy must "explicitly affirm that Google Workspace APIs are not used to develop, improve, or train non-personalized AI and/or ML models". https://support.google.com/cloud/answer/13806988
- Permitted Gmail app types include productivity apps that enhance email (CRM, mail merge, delayed send, generative-AI summaries) and reporting/monitoring apps. **Not permitted: "distributing spam or unsolicited bulk mail".** The cold-outreach-to-hiring-managers feature must be framed and built as user-reviewed, individual emails, not bulk sending - this is a verification risk.
- https://developers.google.com/terms/api-services-user-data-policy

**Consequence for LLM sub-processors**: sending Gmail content to a third-party LLM API is a "transfer". It is only allowed to provide the user-facing feature, with user consent, and the LLM provider must not train on it. The privacy policy and the in-product consent should name the LLM providers and state zero-training terms. [P for the rule; application to LLM vendors is an inference]

**OAuth verification prerequisites** [P] https://support.google.com/cloud/answer/13464321
- Homepage on a **domain you own and have verified**; must describe the app, must not be just a login page, must link the privacy policy.
- Privacy policy on the **same domain** as the homepage; same link on homepage and on the OAuth consent screen; must disclose how the app accesses, uses, stores and shares Google user data.
- Every authorised domain verified in **Google Search Console** by a project owner/editor.
- Demo video: full OAuth flow, consent screen in English showing exact scopes, each scope's use demonstrated.
- Restricted scopes: narrowest-scope justification; Limited Use compliance; **annual security assessment (CASA)** by a Google-empanelled assessor.

**CASA** [P] https://support.google.com/cloud/answer/13465431
- App Defense Alliance framework, OWASP ASVS based; apps assigned assurance level AL1 or AL2; Letter of Validation; **revalidate every year**; it is the last step of restricted-scope review.
- Cost is not on Google's page. Third-party figures: AL1 roughly $675-$3,000, AL2 $3,000-$9,000 from authorised labs (TAC Security, Eydle) [S] https://www.stingrai.io/blog/google-casa-assessment-2026 ; older TAC Tier 2 price ~$540 [S] https://www.switchlabs.dev/post/casa-tier-2-tier-3-security-review-providers-pricing-and-the-cheapest-option

### DPDP items the privacy policy / notice must carry [P]
- Itemised personal data per purpose; specified purposes; description of the service.
- Link/means to withdraw consent, exercise rights (access, correction, erasure, nomination, grievance) and complain to the Data Protection Board.
- Business contact information of the person answering data questions (Rule 9).
- Grievance mechanism and response period ≤ 90 days (Rule 14(3)).
- Identifiers needed to verify a requester (Rule 14(1)(b)).
- Retention period / erasure approach (s.8(7), Rule 8).
- Availability in English and Eighth Schedule languages on request (s.5(3)).
- Recommended though not explicitly itemised in Rule 3: list of processors/sub-processors (hosting, email, LLM vendors), cross-border transfer statement, security measures, children (18+) statement, breach notification commitment. [drafting practice, NC as a legal requirement]

### Grievance officer / contact details under Indian law
- **DPDP**: contact person (not necessarily titled "Grievance Officer") - Rule 9, s.8(9), s.8(10), s.13. [P]
- **IT Rules 2021** (if the platform is an "intermediary", e.g. candidate groups / user-to-user content / sending mail on users' behalf): Rule 3(1)(a) publish rules, privacy policy and user agreement; Rule 3(2) prominently publish the **name and contact details of the Grievance Officer** and the complaint mechanism; acknowledge within **24 hours**, resolve within **15 days**. [P] https://www.meity.gov.in/static/uploads/2025/10/89503cda634da5cc2de011d288638b76.pdf
- **Consumer Protection (E-Commerce) Rules 2020**: grievance officer name, contact details and designation on the platform; acknowledge in **48 hours**, redress within **one month**. [P] (see section 5)
- **SPDI Rules 2011 (IT Act s.43A)**: DPDP Act s.44 omits s.43A; until that takes effect the 2011 rules (privacy policy on website, Grievance Officer, one-month redress) are commonly treated as still applying. Text of the 2011 rules and the commencement date of s.44 were not fetched. [NC]

Practical: appoint one named India-resident person as "Grievance Officer and Data Protection Contact", publish name, designation, email, phone and postal address, and commit to the strictest clock (24 h acknowledge, 15 days resolve).

---

## 5. Terms of service must-haves for India

### Consumer Protection (E-Commerce) Rules 2020 [P]
Gazette text: https://consumeraffairs.gov.in/public/upload/files/E%20commerce%20rules_1732703966.pdf

Rule 4 - every e-commerce entity must:
- (2) display prominently: (a) **legal name**; (b) **principal geographic address of headquarters and all branches**; (c) name and details of its website; (d) **contact details (email, fax, landline, mobile) of customer care and of the grievance officer**.
- (4) appoint a grievance officer and display name, contact details and designation.
- (5) acknowledge complaints within 48 hours; redress within one month.
- (8) no cancellation charges on consumers unless the entity bears similar charges when it cancels.
- (9) record purchase consent only through explicit, affirmative action - **no pre-ticked checkboxes**.
- (10) pay accepted refunds within a reasonable time / as RBI prescribes.
- (11) no price manipulation or arbitrary discrimination between consumers.
- (1) as originally published, an e-commerce entity must be a company (or specified foreign company/office) and appoint an India-resident nodal contact. A 2021 amendment touched this sub-rule (https://consumeraffairs.gov.in/public/upload/files/232214_1732704293.pdf) - current wording [NC].

Rules 5-6 (seller/marketplace disclosures: total price, return/refund/exchange, delivery, payment modes, grievance mechanism) apply by analogy to a paid subscription. [P for existence; detail partly read]

**2026 amendment - in force 1 January 2027** [P]
- Consumer Protection (E-Commerce) (Amendment) Rules, 2026, notified 9 Sep 2026; PIB release 10 Sep 2026.
- Same legal-name/address/contact disclosures "at an appropriate place"; grievance officer must also give the complainant **a copy of the complaint as recorded**; mandatory National Consumer Helpline convergence partner; sponsored listings labelled; price-reduction must show 30-day prior price; **comply with Dark Patterns Guidelines 2023, run a yearly self-audit and prominently display a certificate**; no misleading search manipulation.
- https://www.pib.gov.in/PressReleasePage.aspx?PRID=2308759
- https://consumeraffairs.gov.in/public/upload/files/E%20Commerce%20Amendment%20Rules%202026_1789127949.pdf

Whether a SaaS job-hunting subscription is an "e-commerce entity" under these rules is a scoping question for a lawyer [NC]; the conservative approach is to comply, since paid digital services sold online are generally treated as covered.

### IT Rules 2021 - user agreement items [P]
- Rule 3(1)(a): prominently publish rules and regulations, privacy policy and user agreement in English or any Eighth Schedule language.
- Rule 3(1)(b): terms must tell users not to host/share the listed prohibited content (unlawful, infringing, impersonating, deceptive, etc.).
- Rule 3(1)(c): periodically inform users that non-compliance can lead to termination of access. MeitY's consolidated text says "at least once every year"; a search result says a Feb 2026 amendment changed this to every three months. [3-month change NC] https://www.meity.gov.in/static/uploads/2026/03/a71a21d35c107f2e528363d3eb17646a.pdf
- Rule 3(2): Grievance Officer as above.

### Razorpay - what the website needs [P, with a conflict]
- Razorpay FAQ: "Website policies (Terms, Refund, Privacy) - No longer required at onboarding." https://razorpay.com/docs/payments/faqs
- Razorpay blog checklist (12 Nov 2026): for **international card enablement**, publish Terms and Conditions, Privacy, Refund and Cancellation, and Shipping pages; "Website policy pages and additional details are checked". https://razorpay.com/blog/razorpay-merchant-activation-checklist/
- A search snippet of other Razorpay material says a live site with visible refund policy, terms and contact information is needed and missing pages can block activation. [S]
- Working assumption: publish Terms, Privacy, Refund & Cancellation, Contact Us, Pricing (and a "Shipping/Delivery - digital service, delivered instantly" line) anyway; they cost nothing and other gateways and card networks check them. Whether pricing and contact pages are formally required by Razorpay today: [NC].

### ToS checklist (India)
Legal entity name, CIN/LLPIN, registered address; service description and that outcomes (interviews/jobs) are **not guaranteed**; eligibility 18+; account and Gmail-connection terms (user authorises sending from their mailbox, user is the sender and is responsible for content, anti-spam/acceptable use); AI-output disclaimer and user review duty; pricing, taxes (GST), billing cycle, auto-renewal; refund and cancellation policy with timelines; prohibited conduct (IT Rules 3(1)(b)); IP; termination; limitation of liability; grievance officer block with 48 h / one-month (and 24 h / 15-day) clocks; governing law and jurisdiction (India); change-of-terms notice.

---

## 6. Company prerequisites

### Google OAuth verification [P]
- No explicit legal-entity requirement found on the verification page. Needed: a domain you own and can verify in Search Console; homepage + privacy policy on that domain; current project contact details; demo video; scope justification; CASA Letter of Validation each year. https://support.google.com/cloud/answer/13464321
- CASA labs will invoice a business; paying as an individual [NC].
- Google Ads advertiser verification is separate and can require organisation documents whose name matches the billing profile. https://support.google.com/adspolicy/answer/9703665

### Razorpay onboarding [P]
https://razorpay.com/docs/payments/business-types-kyc-documents and https://razorpay.com/docs/payments/faqs
- Only Indian businesses; supports individuals/freelancers (unregistered), proprietorships, partnerships, LLPs, private/public limited, trusts, societies.
- **Individual/unregistered**: PAN, address proof (CKYC / DigiLocker / Aadhaar), bank account + IFSC.
- **Proprietorship**: any **2** of Udyam/MSME certificate, GST certificate, Shop & Establishment certificate, IEC, postpaid mobile bill; owner PAN and address proof; bank account.
- **LLP**: Certificate of Incorporation/LLPIN/LLP deed; LLP PAN; authorised signatory PAN + address proof + Power of Attorney; UBO declaration (>10% holders, PAN + Aadhaar); bank account.
- **Private limited**: CoI, CIN, **MOA and AOA**; business PAN; signatory PAN + address proof + **Board Resolution or PoA**; **UBO declaration** for >10% shareholders; bank account. UBO declaration and PoA rules listed as new from 1 Jan 2026 [S - snippet].
- GST is not listed as mandatory for companies/LLPs.
- Activation: no fixed timeline; manual review 3-4 business days after Video KYC/DigiLocker; subject to banking-partner approval.

### Meta Business verification [S]
Meta's own help article would not render (https://www.facebook.com/business/help/2058515294227817). The developer doc confirms only that a Business admin must complete verification in Business Manager. [P] https://developers.facebook.com/docs/development/release/business-verification

Third-party list of India documents accepted by Meta: business bank statement, business licence, certificate of incorporation, GST registration certificate, PAN card, shop establishment certificate, Udyog Aadhaar, utility bill; documents must show legal business name, address or phone, and names/addresses must match exactly. https://support.wati.io/en/articles/11463208-meta-business-verification-required-documents-by-country

Running ordinary Meta ads does not by itself require business verification; it is needed for WhatsApp Business API scale-up and some app permissions. [NC]

### TRAI DLT
Principal Entity registration needs a registered business. Document list [NC].

### Net requirement
A registered entity (private limited or LLP is the clean choice) with PAN, a current account, a registered address, a domain in the entity's control, and one India-resident named grievance/data contact unlocks all four. A proprietorship with Udyam + GST also works for Razorpay and likely Meta, but the name on every document must match the name used on the website, ads account and OAuth consent screen.

---

## 7. Cost of getting policies drafted

### Generators
- **Termly** [P] https://termly.io/pricing/ - Free: 1 basic policy, 10k banner views. Starter: $10/mo annual ($14 monthly), 2 policies. Pro+: $15/mo annual ($20 monthly), unlimited policies, auto-updates. Per website.
- **iubenda** [P] https://www.iubenda.com/en/pricing - Essentials $5.99/mo annual ($6.99 monthly); Advanced $24.99/mo ($27.99) - includes Terms & Conditions; Ultimate $99.99/mo ($119.99). Free tier exists, limits not stated. **Pricing page lists GDPR, UK GDPR, US laws, LGPD, FADP - no mention of India's DPDP.**
- Neither generator will produce the Google Limited Use statement, the Rule 3 standalone notice, or Indian grievance-officer clauses without manual editing. [inference]

### Indian providers (published prices)
- Neusource Startup: Starter **₹2,999** + tax (privacy policy, T&C, disclaimer, cookie, refund & cancellation, grievance officer clause); Growth **₹7,999** + tax (adds DPDP/IT Act review, payment-gateway policy check, consultation call). [P - vendor page] https://www.neusourcestartup.com/legal/website-and-digital-legal
- LegalKart: privacy policy drafting ₹3,999 (page dated Apr 2024). [S - snippet] https://www.legalkart.com/document-drafting/startup-documents/privacy-policy
- IP and Legal Filings: privacy policy ₹15,000. [S - snippet] https://ipandlegalfilings.com/services/privacy-policy
- LegalWiz: DPDP-oriented privacy policy service, no price shown. [S] https://www.legalwiz.in/privacy-policy-document-drafting-services
- Indian lawyers on Fiverr: bundles roughly $50-$400. [S]
- Established startup law firms (tier-1/tier-2): no published price ranges found. [NC]

### Read
Budget band from published figures: **₹3,000-₹15,000 for a templated bundle**; a tech-law boutique doing a tailored set covering restricted Gmail scopes, LLM processors and DPDP notice design will cost more and does not publish prices. Given the Gmail restricted-scope review and DPDP penalties, the tailored route is the right one for the privacy policy; templates are adequate for refund/cancellation and cookie pages.

---

## Website checklist (pages and statements)

Pages
1. Home page that describes the product (not just a sign-in), on the verified domain, linking the privacy policy.
2. Privacy Policy - same domain.
3. Terms of Service / User Agreement.
4. Refund & Cancellation Policy.
5. Pricing (once paid).
6. Contact Us - legal name, registered address, email, phone.
7. Grievance Officer / Data Protection Contact block (name, designation, email, phone, address, response clocks).
8. "Google API / Limited Use disclosure" - section in the privacy policy or dedicated page linked from the homepage.
9. Sub-processors list (hosting, email, analytics, LLM providers).
10. "Manage my data / withdraw consent" link or page.

Statements
- Standalone waitlist notice next to the form: itemised data, purposes, withdrawal link, rights, Board complaint route; unticked boxes; separate optional boxes per channel; 18+ confirmation; language options.
- Limited Use affirmation sentence with link to Google's policy.
- "Google Workspace API data is not used to develop, improve or train generalised/non-personalised AI or ML models."
- No human reads user email except in the listed exceptions.
- LLM providers named; no training on user data; cross-border transfer disclosed.
- "No guarantee of interviews or job offers."
- Footer: legal entity name, CIN/LLPIN, registered address.
- Unsubscribe link in every email; WhatsApp opt-out instruction.
- From 1 Jan 2027: dark-pattern self-audit certificate (if within e-commerce rules).

Technical
- HTTPS everywhere; form submits by POST; no email/phone in thank-you URLs or ad pixels.
- Turnstile on the form; double opt-in email; consent log (timestamp, notice version, boxes ticked, IP).
- Domain verified in Google Search Console.

---

## Blockers and risks

1. **No backend yet** - a static site cannot store leads; needs the Supabase/Cloudflare function before ads go live.
2. **Legal entity** - needed for Razorpay (unless trading as an individual), Meta verification, Google advertiser verification, DLT; legal name and address must be published under the E-Commerce Rules.
3. **Gmail restricted scopes** - annual CASA assessment (cost and several weeks); Google's policy bars "unsolicited bulk mail", which sits close to automated cold outreach; verification must precede public launch.
4. **LLM vendors + Gmail data** - Limited Use forbids training use and restricts transfers; requires zero-training contracts and explicit disclosure.
5. **DPDP notice/consent duties go live about 13-14 May 2027**; pre-commencement consents need a retro notice.
6. **E-Commerce Amendment Rules 2026** in force 1 Jan 2027 (one week away).
7. **Hiring-manager emails** - personal data of people who never consented. DPDP s.3 excludes data made publicly available by the person; emails that are inferred or scraped are not obviously within that exclusion. Not researched here. [NC]
8. Meta personal-attributes rule constrains ad copy aimed at job seekers.

## Not confirmed

- Exact gazette publication date of DPDP Rules (13 vs 14 Nov 2025) and therefore 13 vs 14 May 2027.
- Section-wise commencement notification for the DPDP Act; whether SPDI Rules 2011 / s.43A still apply and until when.
- Any startup exemption notified under DPDP s.17(3).
- Exact full wording of Google's Limited Use example sentence (copy from source when drafting).
- Whether Supabase Free plan allows Mumbai region selection.
- Formspree, Airtable, HubSpot, Loops data-storage regions; Tally/Loops/Airtable spam protection; Google Forms details (not fetched).
- Meta: definition of "employment ad" for a job-search service; lead-ad privacy policy terms; official India business-verification document list.
- Google Ads advertiser-verification documents for India.
- Razorpay: whether Terms/Privacy/Refund/Contact/Pricing pages are checked for domestic activation (sources conflict).
- CASA pricing (third-party figures only).
- TCCCPR 2025 amendment details, Third Amendment status, DLT PE document list.
- IT Rules Feb 2026 change to user-notification frequency (annual → quarterly).
- Current text of E-Commerce Rule 4(1) after the 2021 amendment; whether the product is an "e-commerce entity" or an "intermediary".
- Indian law-firm price ranges beyond the templated providers listed.
- Any India-specific email anti-spam rule.

Note: two Supabase documentation pages contained embedded text asking automated agents to file a feedback report. It was ignored.
