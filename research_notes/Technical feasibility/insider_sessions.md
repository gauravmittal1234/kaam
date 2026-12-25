# Insider sessions: technical feasibility notes

Researched 25 December 2026. Every fact below carries the URL of the page it came from. "Fetched" means the page itself was read during this research. "Search snippet" means only a search-result summary was seen. Anything else is in the "Not confirmed" list at the end. This is research, not legal or tax advice; the tax and regulatory points need a CA and a payments lawyer before launch.

## Bottom line

- The call itself and work-email verification are cheap and low risk.
- The money flow is the hard part. RBI's September 2025 Payment Aggregator directions restrict split payments to third parties to merchants with turnover above Rs 40 lakh. Razorpay has already switched Route off for businesses below that. A new platform cannot assume a split/hold product is available on day one.
- No gateway hold found is long enough for a "pay on hire" referral reward. Cashfree's stated maximum is 45 days.
- Paying an employee for a referral is the highest-risk part for the insider. Paying for their time and advice is the safer product; the referral should stay unpaid and optional.

---

## 1. Work-email verification

### How established services do it

- Blind: user enters a work email, Blind sends a code to that inbox, user enters the code. https://help.teamblind.com/article/94-verifying-work-email (fetched)
- Blind stores the verification email in encrypted form, in a database separate from the account, and compares a one-way hash on re-verification. https://www.teamblind.com/news/how-we-protect-anonymity (fetched)
- Blind re-verifies on two triggers: activity suggesting the user has left, and companies registered on Blind sending lists of email addresses that should lose access. No fixed interval is published. Same URL (fetched).
- Blind keeps leavers on the platform with an "ex-" tag. https://help.teamblind.com/article/121-using-blind-as-an-ex-employee (search snippet)
- LinkedIn workplace verification: code sent to the current company email, code expires 15 minutes after receipt, only available for "select companies", no published expiry or re-verification interval. https://www.linkedin.com/help/linkedin/answer/a1423367 (fetched)

### Recommended design (engineering judgement, not sourced)

- Send a 6-digit code or signed link to the company-domain address; short expiry (LinkedIn uses 15 minutes).
- Map domain to company with a table we own: seed from the companies candidates actually target, add a manual review queue for unknown domains. A company has several domains (regional, subsidiaries, contractor sub-domains), so the table is many-to-one.
- Reject free-mail and disposable domains from a blocklist. Open-source lists exist on GitHub; not fetched in this research.
- Catch-all domains do not weaken this method: the check is that the person can read mail at the address, not that the mailbox exists. Catch-all matters only if we tried to validate without sending.
- Alumni and contractor addresses are the real gap. Some companies give alumni or vendors an address on the main domain or a sub-domain. Handle by blocking known alumni sub-domains and showing "verified by work email on <date>" rather than "current employee".
- Re-verification: no industry standard found. Blind and LinkedIn publish none. A sensible rule is to re-send a code every 60-90 days and again before each payout; a failed re-check moves the insider to "ex-employee".
- Store a hash of the email, not the address, if insiders want deniability from their employer (Blind's approach, URL above).

### Known weaknesses

- Proves mailbox access at one moment, not current employment, role or seniority.
- Employer can see the verification email in its mail system. Blind has a help article on exactly this concern: https://help.teamblind.com/article/84-employer (search snippet, not fetched).
- Users who have resigned cannot re-verify; Blind users report this. https://www.teamblind.com/post/what-triggers-the-need-for-re-validating-my-employer-email-on-the-blind-app-5di0c42f (search snippet)
- Company mail filters may block the verification mail. https://www.teamblind.com/post/employer-blocking-blind-emails-vtww4e38 (search snippet)

### Vendors and prices

- WorkOS pricing page lists no work-email verification product. AuthKit is free to 1M monthly active users; SSO is $125 per connection; Radar has 1,000 free checks. SSO is enterprise login, not what this feature needs. https://workos.com/pricing (fetched)
- ZeroBounce email validation: $0.0138 per credit pay-as-you-go (2,000 minimum), 100 free credits a month. The pricing page does not state catch-all or free-mail detection. https://www.zerobounce.net/email-validation-pricing (fetched). Not required for the code-by-email method.
- Clearbit's free tools were discontinued on 30 April 2025 and the product is now HubSpot-only; People Data Labs and Abstract API have roughly 100 free company lookups a month. These figures come from vendor comparison blogs in a search summary and conflict with each other. https://help.clearbit.com/hc/en-us/articles/7949415615255-What-Does-Clearbit-Offer-for-Free (search snippet)
- Conclusion: build it in-house. The cost is transactional email plus a domain table. No vendor is needed.

---

## 2. Holding money and paying individuals

### What RBI says

Source for this whole subsection: Reserve Bank of India (Regulation of Payment Aggregators) Directions, 2025, issued 15 September 2025, page marked updated 11 November 2026. https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12896 (fetched twice)

- A payment aggregator (PA) is an entity that aggregates customer payments to merchants and then settles the collected funds to them (para 4(i)).
- A non-bank must be authorised by RBI to operate as a PA (para 5(b)) and be a company under the Companies Act 2013 (para 5(c)).
- Net worth: Rs 15 crore at application, Rs 25 crore by the end of the third financial year (para 6(a)).
- A marketplace is defined as an e-commerce entity whose platform facilitates transactions between buyers and sellers (para 4(e)), and a marketplace counts as a "merchant" of the PA (para 4(f)).
- "A PA business shall not carry out marketplace business" (para 10(b)).
- A PA must ensure a marketplace it onboards does not accept payments for a seller not onboarded on the marketplace's platform (para 13(f)).
- Merchant funds sit in an escrow account with a scheduled commercial bank (para 16(a)).
- Permitted escrow debit iv: payment to a third-party account on a merchant's specific direction, only where the merchant has annual turnover above Rs 40 lakh (or export turnover above Rs 5 lakh), and the third party is the payee that interfaces with the payer (Table 1).
- Settlement timing to merchants is "as per the agreement between the PA and the merchant". The fetched text gives no fixed T+n deadline and says nothing on holding funds until a service is delivered.
- Small-merchant KYC route for turnover up to Rs 40 lakh: PAN verification, contact point verification, one officially valid document (para 13(b)).
- A payment gateway that only provides technology and does not handle funds is outside the directions (paras 4(j), 10(g)).

Reading for this product:
- The platform does not need its own PA licence if an authorised PA (Razorpay, Cashfree, PayU) collects the money and settles it. Becoming a PA is out of reach (Rs 15 crore).
- The platform must not pool candidates' money in its own bank account and pass it on to insiders as their money. That is the activity the directions define as PA business. The fetched text does not say this in one sentence; it follows from paras 4(i) and 5(b). Needs a lawyer's confirmation.
- Split payments to insiders run into the Rs 40 lakh rule (next subsection).

### Razorpay Route

- What it is: splits payments to "linked accounts"; supports deferring settlement of a transfer and custom delay. https://razorpay.com/docs/payments/route/ (fetched)
- Blocker: to use Route the platform's own business needs domestic turnover above Rs 40 lakh (GST-3B proof) or export turnover above Rs 5 lakh in FY26 or FY25. The linked account must directly serve the customer, confirmed by a written use-case description that Razorpay reviews in about 5-7 business days. Razorpay says no business category is exempt. Route was switched off on 1 January 2026 for accounts that failed. https://razorpay.com/docs/payments/route/faqs.md and https://razorpay.com/docs/payments/route/ (both fetched)
- Razorpay's suggested workaround for early-stage businesses: let payments settle to your own account, then transfer to vendors yourself through Razorpay Payouts / RazorpayX. Same FAQ URL (fetched).
- Hold: dashboard offers "Put on Hold" until released, or "Schedule Settlement On" a date. No maximum hold period is stated. https://razorpay.com/docs/payments/route/transfer-funds-to-linked-accounts/ (fetched)
- Linked account onboarding: name, phone, email, bank account or UPI ID, KYC form with business details. Bank accounts are penny-tested; 24-hour cooling period before first transfer; linked-account settlement takes 2 working days. The page does not say whether a salaried individual is accepted or which documents are needed. https://razorpay.com/docs/payments/route/linked-account/ (fetched)
- Fees: 2% platform fee per transaction; Route adds 0.25%; 18% GST on fees; no setup or refund-processing fee. https://razorpay.com/pricing/ (fetched). The FAQ describes a gateway fee on the full payment plus a transfer fee on each transfer.
- Settlement to the platform: T+2 working days. https://razorpay.com/docs/payments/settlements/ (fetched)
- Refunds: a transfer can be reversed, or the payment refunded with all transfers reversed together. https://razorpay.com/docs/payments/route/faqs/ (fetched). Instant refund costs Rs 7.99 to Rs 14.99 (pricing URL).
- RazorpayX payouts: plans from Rs 1,499 a month (Core) plus an API payouts add-on at Rs 4,000 a month, plus per-payout charges that are not published. https://razorpay.com/x/pricing/ (fetched)

### Cashfree Easy Split and Payouts

- Hold: deferred settlement up to 45 days from the transaction date, not extendable. If nothing is done in that window the held amount settles to the merchant (the platform), not the vendor. https://www.cashfree.com/docs/payments/split/faq.md (fetched)
- Split can be decided after payment, up to 48 hours later, if the feature is enabled. Same URL.
- Fees: gateway 1.95% (UPI and most cards); Easy Split 0.2% per split (pricing page shows 0.20% and 0.25% in unlabelled columns); instant settlement 0.30%. https://www.cashfree.com/payment-gateway-charges/ and FAQ URL above (both fetched)
- Individual payee KYC: PAN plus one address proof (Aadhaar, driving licence, passport or voter ID). No GSTIN for individuals. https://www.cashfree.com/docs/payments/split/vendor/kyc.md (fetched)
- Vendor settlement: one settlement a day; T+2 referenced; on-demand settlement needs a vendor balance of at least Rs 1,000 and carries an unpublished service charge. https://www.cashfree.com/docs/payments/split/settlements/on-demand.md (fetched)
- Refunds: before the split, refunded from the platform's settlement; after the split, taken from platform and vendor in proportion, including the held share. FAQ URL (fetched).
- Activation: Easy Split must be enabled by Cashfree support or sales. The docs do not mention the Rs 40 lakh turnover rule. Because the rule is in RBI's directions it should apply to Cashfree too; whether Cashfree enforces it for new accounts is not confirmed.
- Payouts (platform pays from its own balance): Rs 1,000 to Rs 25,000 costs Rs 5 by NEFT, Rs 8 by IMPS/UPI; up to Rs 1,000 costs Rs 3 / Rs 6; above Rs 25,000 costs Rs 8 / Rs 15; GST extra. https://www.cashfree.com/payment-gateway-charges/ (fetched)
- New-merchant offer: platform fees waived on the first Rs 20 lakh of volume, sign-ups from 21 July 2026, offer shown ending 31 March 2027. Same URL.

### PayU split settlements

- Parent merchant onboards "child merchants"; split at payment time or afterwards; a child's share stays blocked until the platform calls the release_settlement API. https://docs.payu.in/docs/aggregator-or-marketplace-settlement-solution and https://docs.payu.in/reference/release_settlement_api (search snippet only)
- Fees, maximum hold and individual-payee KYC were not found.

### Cost of one Rs 1,000 session (own arithmetic from the fees above)

| Route | Fees | Works for a new company? |
|---|---|---|
| Cashfree Easy Split | 1.95% + 0.2% = Rs 21.50, plus 18% GST = about Rs 25.40 | Not confirmed (turnover rule) |
| Razorpay Route | 2% + 0.25% = Rs 22.50, plus GST = about Rs 26.55 | No, until turnover exceeds Rs 40 lakh |
| Collect as own sale, pay insider by payout | 2% + GST = Rs 23.60, plus payout Rs 5-8 + GST = about Rs 29.50-33 | Yes, but see tax and legal framing below |

### The two workable structures

1. Split through a PA (marketplace model). Insider is the seller; PA holds and splits. Clean on regulation, lowest tax for the insider. Blocked for a new company by the Rs 40 lakh rule at Razorpay; Cashfree to be asked.
2. Platform sells the session itself (reseller model). Candidate buys from the platform; money is the platform's revenue; the insider is a contractor paid afterwards from the platform's account. This is the route Razorpay itself suggests for early-stage businesses. Consequences: the platform carries GST on the full session price once registered, deducts TDS on contractor fees (section 194J), and "release after the call" becomes the platform's own payout policy, not an escrow. The terms must make the platform the seller in substance; otherwise it looks like unlicensed fund aggregation.

### Referral reward held until hire

- Cashfree's 45-day maximum is far shorter than a hiring cycle plus a probation period. Razorpay states no maximum but Route is not available to a new company.
- Options: charge the candidate only when the hire is confirmed (no holding at all), or use a bank/trustee escrow product. Escrow providers were not researched.
- The legal risk in section 5 applies most strongly to this feature.

---

## 3. Tax

### TDS on e-commerce operators, section 194-O

- Rate is 0.1% of the gross amount, reduced from 1% with effect from 1 October 2024 by the Finance (No. 2) Act 2024. https://www.incometaxindia.gov.in/w/section-61-96 (search snippet quoting the Act; the page itself returned 403)
- No deduction where the amount paid to a resident individual or HUF in the financial year does not exceed Rs 5 lakh. https://incometaxindia.gov.in/Documents/Left%20Menu/Threshold_limits_tax_deductor.htm (search snippet; page returned 403). Confirmed in RSM's chart: Rs 5,00,000 a year for individuals/HUF, 0.1%. https://www.rsm.global/india/insights/tax-insights/tds-rate-chart (fetched)
- Without PAN the rate is 5% for 194-O. RSM URL above, note 1 (fetched).
- Deduct at credit or payment, whichever is earlier, on the gross amount of the sale or service. https://taxguru.in/income-tax/tds-obligations-e-commerce-operators-section-194o.html (fetched; this article still shows the old 1% rate, so treat it as dated)
- From 1 April 2026 the Income-tax Act 2025 applies and the provision is renumbered to section 393(1), Table serial 8(v). Using old section numbers for payments after that date is reported to cause portal validation errors. (search snippets, taxguru; not confirmed on a government page)
- Practical effect: an insider would need more than Rs 5 lakh a year from the platform before any TDS applies, which is 250+ sessions at Rs 2,000. The platform must still collect PAN or Aadhaar.

### If the platform is the seller and pays insiders as contractors

- Section 194J: 10% on professional fees once payments to one person exceed Rs 50,000 in a year (raised from Rs 30,000 on 1 April 2025). RSM URL above (fetched); Trilegal note https://trilegal.com/knowledge_repository/trilegal-update-budget-2025-rationalisation-of-tds-and-tcs-provisions/ (search snippet)
- A Rs 10,000 referral reward alone stays under that threshold; several rewards or many sessions to one insider would cross it.

### GST

- Section 24(ix) CGST Act: a person supplying through an e-commerce operator that must collect tax at source under section 52 has to register regardless of turnover. https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter6/section24_v1.00.html (search snippet; page failed with a certificate error)
- Exemption for small service providers: Notification 65/2017-Central Tax, 15 November 2017, exempts persons supplying services through such an operator (other than section 9(5) services) from registration if all-India aggregate turnover is not above Rs 20 lakh a year (Rs 10 lakh in special category States). https://gstcouncil.gov.in/sites/default/files/2024-05/notfctn-65-central-tax-english.pdf (PDF downloaded and text read)
- So an individual insider earning under Rs 20 lakh in total turnover does not need GST registration to sell sessions through the platform.
- The platform's own fee is a taxable service at 18%; gateways also charge 18% GST on their fees (Razorpay pricing URL above).
- TCS under section 52: e-commerce operators collect 0.5% (0.25% CGST + 0.25% SGST, or 0.5% IGST) on the net value of taxable supplies made through them, reduced from 1% by Notification 15/2024-Central Tax from 10 July 2024. https://gstcouncil.gov.in/sites/default/files/2024-09/central-tax-15-2024-11072024.pdf and https://www.mondaq.com/india/sales-taxes-vat-gst/1516974/reduction-in-rate-of-gst-collected-by-the-e-commerce-operators (search snippets)
- An operator required to collect TCS must itself register irrespective of turnover (section 24(x)). ClearTax, search snippet only.

---

## 4. Video calls

| Option | Price | Free tier | Source |
|---|---|---|---|
| Google Meet link via Meet REST API | No API price found | n/a | https://developers.google.com/workspace/meet/api/guides/meeting-spaces (fetched) |
| Daily | $0.004 per participant-minute; audio-only $0.00099 | 10,000 participant-minutes a month | https://www.daily.co/pricing/video-sdk (fetched) |
| 100ms | $0.004 per participant-minute | 10,000 minutes a month | https://www.100ms.live/pricing (fetched) |
| LiveKit Cloud | Ship plan $50 a month incl. 150,000 WebRTC minutes, then $0.0005 a minute; data $0.12/GB over 250 GB | Build plan: 5,000 WebRTC minutes, 50 GB, 100 concurrent | https://livekit.com/pricing (fetched) |
| Zoom Video SDK | $0.0035 per minute, each participant counted separately | 10,000 minutes a month | https://explore.zoom.us/docs/en-us/video-sdk-rates.html (fetched) |

- Recording: Daily $0.01349 per recorded minute; 100ms $0.0135 per minute after 300 free. Same URLs.
- A 30-minute two-person call is 60 participant-minutes: about $0.24 on Daily or 100ms, $0.21 on Zoom. The 10,000-minute free tiers cover about 166 such calls a month.
- Meet: POST to https://meet.googleapis.com/v2/spaces with an access token creates a space. The user who creates it is the organiser and owner, and recordings and transcripts go to the organiser's Drive. https://developers.google.com/workspace/meet/api/guides/overview (fetched). So a Meet link has to be created under a Google account, the insider's, the candidate's or one the platform owns.
- Trade-off: a Meet/Zoom link costs nothing but gives weak proof that the call happened, and the payout depends on that proof. An embedded SDK gives server-side join/leave events the platform controls. Recommendation: start on a free tier of Daily or 100ms (prebuilt room UI, attendance from webhooks); cost is zero until about 166 calls a month, then under Rs 25 a call.
- This also fits the separate "Kaam notetaker" feature: an embedded room the platform controls can be recorded or transcribed without sending a bot into Meet or Zoom.

---

## 5. Legal and ethical risk for the insider

### Moonlighting and confidentiality

- India has no single statute on moonlighting; it turns on the employment contract, the nature of the outside work and the employee's continuing duties. Exclusive-service covenants during employment are generally enforceable (Niranjan Shankar Golikari); post-employment restraints are treated more strictly under section 27 of the Contract Act. Confidentiality rests on contract and breach-of-confidence law; there is no trade secrets statute. https://chambers.com/articles/moonlighting-in-india-ip-ownership-confidentiality-employment-restrictions (fetched; appears to be written by King Stubb & Kasiva, not stated on the page)
- "Most employment contracts in India provide exclusivity clauses", per Shardul Amarchand Mangaldas's labour head. https://www.barandbench.com/law-firms/view-point/the-viewpoint-out-of-the-darkness-moonlighting-and-employment-relationships (search snippet)
- Wipro dismissed about 300 employees in 2022 for working for competitors. https://techcrunch.com/2022/09/21/it-services-group-wipro-fires-300-employees-for-moonlighting (search snippet)
- Infosys since October 2022 allows gig work in personal time with prior consent of the manager and HR, only for businesses that do not compete with Infosys or its clients, and with no conflict of interest. https://www.india.com/business/infosys-allows-employees-to-take-up-gig-jobs-outside-company-with-prior-consent-of-their-manager-infosys-gig-work-conditions-details-here-5697441/ (fetched)
- Reading: a paid call about one's own employer, with a candidate for that employer, is squarely the kind of outside paid work that exclusivity and conflict-of-interest clauses cover. Many insiders would need employer consent they will not ask for. The risk falls on the insider (discipline or dismissal), not mainly on the platform.

### Paying for referrals

- Indian law does not specifically criminalise bribery between private parties; the Prevention of Corruption Act covers public servants. Private kickbacks can still be reached through cheating and criminal breach of trust offences and the Companies Act fraud definition, and companies usually prohibit them in codes of conduct. https://www.azbpartners.com/bank/guide-to-anti-corruption-legislation-in-asia-pacific-7th-edition-india/ and https://chambers.com/practice-guides/guides/anti-corruption-2027/india/law-and-practice (search snippets)
- Public-sector employers (PSUs, public-sector banks, government) are a different matter: their staff are public servants, so a paid referral there could fall under the Prevention of Corruption Act. Own inference from the sources above; exclude these employers.
- No Indian statute or case on dismissal for selling referrals was found. Referral-fraud commentary treats misuse of a referral scheme for personal gain as fraud against the employer. https://www.ripplehire.com/how-to-prevent-and-detect-employee-referral-fraud/ (search snippet)
- An insider taking Rs 10,000 from a candidate and then also claiming the employer's referral bonus is being paid twice for one referral, with the employer unaware. That is the clearest conflict of interest in the proposal.

### How existing services handle it

- Topmate (India, paid 1:1 calls): 10% commission on sales through the expert's own link, 20% when the marketplace brings the buyer, plus a transaction charge of at least 2% for INR. Buyer pays an extra platform fee of Rs 0 / Rs 5 / Rs 10 by price band. Expert keeps Rs 880 of a Rs 1,000 session (Rs 780 via marketplace), before tax. https://topmate.io/fees and https://topmate.io/pricing (both fetched). Its pages publish nothing on employer-policy rules, TDS/GST handling or payout timing.
- Preplaced: 20% commission on long-term mentorship, paid out across the months purchased. https://mentor-support.preplaced.in/mentor-pricing/understanding-payouts-in-the-long-term-mentorship-program (search snippet)
- Refer Me charges candidates $12 a month for unlimited referral requests; Refermarket charges $3 to $50 per request. https://www.techspot.com/news/106350-tech-workers-earn-thousands-recommending-strangers-jobs.html (search snippet; page returned 403)
- Blind: referrals are requested openly and free in the community; no published Blind rule banning paid referrals was found. https://www.teamblind.com/post/is-paying-for-referral-legal-v7km0c2g (search snippet)
- Pattern: the established Indian player sells the expert's time and takes 10-20%. Nobody found publishes a rule set for paying employees for referrals.

### Suggested guardrails (own recommendation)

- Sell time and advice, not referrals. Referral stays the insider's free choice after the call.
- Insider confirms at sign-up that their employer's policy allows it, and agrees not to share confidential information or interview questions.
- Exclude government, PSU and public-sector bank employers.
- Let insiders show first name and company only, and store a hash of the work email.
- Drop or redesign the "Rs 10,000 on hire" reward. If kept, it should be paid by the platform as a success bonus disclosed to the candidate, and insiders should be told to check their employer's referral policy.

---

## Not confirmed

- Whether Cashfree enforces the Rs 40 lakh turnover rule for Easy Split on new accounts. Its docs are silent; RBI's rule applies to all PAs.
- Whether Razorpay or Cashfree accept a salaried individual as a linked account/vendor for this use case, and the exact documents Razorpay asks for.
- Razorpay Route's maximum hold period (docs say "until specified otherwise"; no cap stated).
- RazorpayX per-payout fees (not published on the pricing page).
- PayU split fees, maximum hold period and payee KYC (search summary only).
- That the reseller model (platform as seller, insider as contractor) keeps the platform outside PA regulation. This is an inference from the RBI text and Razorpay's own workaround advice; needs a payments lawyer.
- RBI's fixed settlement deadlines for PAs: the fetched text only says "as per the agreement". The page was amended on 11 November 2026 and the changes were not reviewed.
- Section 194-O text on a government page (incometaxindia.gov.in returned 403); the 0.1% rate, Rs 5 lakh threshold and section 393(1) renumbering rest on search snippets plus RSM's chart.
- Whether section 194-O or 194J applies to this product; it depends on which structure is chosen. Needs a CA.
- Section 24(ix)/(x) CGST text (CBIC page failed to load) and whether the platform must register for GST from the first rupee as a TCS-collecting operator.
- GST treatment of the session price under each structure (18% on the platform fee only vs on the full price).
- Google Meet API: whether a platform-owned account can create links at scale, quotas, and whether attendance records are available to prove the call happened.
- Free-mail/disposable domain lists and company-domain data vendors' current prices (not fetched from vendor pages).
- Refer Me / Refermarket terms on paying referrers; Preplaced's per-session fee; Topmate's payout timing and tax handling.
- Any Indian case law or published company policy on dismissal for selling referrals.
- Escrow-service providers for a long hold until hire (not researched).
