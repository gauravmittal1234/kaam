# Pricing: what others charge in India, and what we propose

Read on 29 December 2026. **Every price of ours here is a proposal. Nothing is on sale.** The
switch `PLANS_OPEN_FROM` is empty, and real payments are refused by their own rule.

## What we propose

One-time passes on top of a free plan that has no end date. Nothing renews.

| Who | Free, each month | 30 days | 90 days |
|---|---|---|---|
| Candidate | 5 pitches, 2 interview preparations | ₹999: 12 more pitches, 5 more preparations | ₹2,499: 33 and 14 more |
| Hiring team | 5 new roles | ₹2,999: 15 more | ₹7,499: 45 more |

The extra ones are a total for the whole pass, not for each month. Interviews in a person's calendar
on Rolish can always be prepared for and are never counted.

Four more things are counted since 30 December, with their numbers in `app/src/modules/plans/plans.ts`:
practice answers (20 free, then 40 or 110 more), LinkedIn rewrites (1, then 4 or 11), invitations to
people and roles with a scorecard.

### Why these numbers

- **₹999 for a month** is where the Indian tools that do a whole job hunt sit (below), and half of
  Backdoor's ₹1,999.
- **₹2,499 for three months** is the price of 2.5 single months. Each pitch costs the same or less than in the
  30-day pass, so the longer one is never the worse deal. A test checks that.
- **₹2,999 for a team** is above apna's month of credits and below one Resdex Lite requirement. It
  buys 15 roles. The weak point: Naukri lets anyone post for nothing, so
  a team pays us only if five new roles a month are truly too few.
- **Not cheaper**, because the AI cost below leaves no room. A ₹299 week, as Arya sells, would pay
  for about eight pitches at our cost and nothing else.

### Measured on 30 December 2026

One real run on made-up people, with Claude: a pitch with its full case study cost $0.153 (five answers of the AI, 76
seconds) without research on the company and without a second try; a LinkedIn rewrite $0.0016; the reading of one practice answer
$0.0011, without writing down speech. At ₹100 to the dollar that is ₹15, 16 paise and 11 paise. The table below keeps the higher
estimates until more drafts for real companies are measured.

### No plan loses money at full use

Costs are our own estimates, at ₹100 to the dollar and rounded up. Only the preparation was measured: a pitch ₹35, a preparation ₹26, a
practice answer ₹2, a LinkedIn rewrite ₹5, a posted role ₹5, an invitation ₹1, a scorecard ₹2.
"We keep" takes 18% GST out of the price as if it were included, then Razorpay's 2% and the GST on it.

| Pass | We keep | Everything used, with the four that are not on yet | Left |
|---|---|---|---|
| Candidate 30 days | ₹823 | ₹650 | ₹173 |
| Candidate 90 days | ₹2,059 | ₹1,794 | ₹265 |
| Team 30 days | ₹2,482 | ₹165 | ₹2,317 |
| Team 90 days | ₹6,205 | ₹515 | ₹5,690 |

A unit test fails if a price or a count is changed so that a pass can lose money. What the table does not carry:
the free part, up to about ₹267 for one person who uses all of it in a month, plus servers and people's time.
With only pitches and preparations on, a full 30-day pass costs ₹550.

The costs are not measured on enough real use yet. Compare them with the `ai_spend` table before
opening: the 90-day pass loses money once a pitch costs about ₹43. The first sizes (15 and 7, 40 and 20)
left ₹66 and ₹29 and were made smaller on 30 December 2026.

## What others charge: for job seekers

| Who | Price | Read where |
|---|---|---|
| Backdoor | One-time: 7 days ₹999, 30 days ₹1,999, 90 days ₹2,999. A lower ₹2,499 is shown for 30 minutes | [Its pricing page](https://backdoorai.app/pricing) |
| Naukri Pro | ₹635 for 1 month and ₹1,271 for 3 on the web; ₹1,429 and ₹2,899 on iPhone | [Gravity](https://gravity.fast/blog/ai-job-search-tools-for-freshers-india/) |
| Kaabil | ₹199 to ₹599 a month | same |
| Arya | ₹299 for 7 days, ₹849 for 30, ₹2,899 for 3 months | same |
| ApplyCove | ₹349, ₹799, ₹1,299 | same |
| Careerflow | ₹999 and ₹1,999 a month | same |
| Job Scout | ₹1,499 a month | same |
| foundit | Resume studio ₹377, interview coach ₹377, both and more ₹849 | same |
| Naukri paid services | Resume display from ₹1,050, resume writing up to ₹1,950, with GST | [Gravity](https://gravity.fast/blog/naukri-fastforward-vs-job-scout/) |
| LinkedIn Premium Career | About ₹1,600 a month when paid for a year. Uncertain | Hyperclapper's guide to Premium in India, December 2026 |

Gravity is itself a seller in this market, so its pages are a rival's reading of the others. Only
Backdoor's price was read on the seller's own page.

## What others charge: for hiring teams

| Who | Price | Read where |
|---|---|---|
| Naukri | Free posting ₹0; Hot Vacancy ₹1,650 each or ₹4,950 for 3; Resdex Lite ₹4,000 for one requirement | [Flexiple](https://flexiple.com/alternatives/flexiple-vs-indeed) |
| apna | From ₹699 a post; credits ₹1,949 for 30 days, ₹3,649 for 90, ₹7,099 for 180, before tax | productgrowth.in, November 2026 |
| Hirist | ₹3,000 for one premium credit | [Betterteam](https://www.betterteam.com/in/hirist-tech) |
| Cutshort | From ₹10,000 a month. Betterteam says ₹12,970 | cutshort.io, August 2026 |

None of these four was read on the seller's own price page except Cutshort's; Naukri's refused us.

## Why passes and not a subscription

The Reserve Bank's [e-mandate framework of 21 April 2026](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13374)
asks for extra authentication when a repeating payment is set up and a notice 24 hours before each
one. Razorpay has to approve repeating payments for a merchant separately. A pass needs none of it, a
job hunt ends, and nobody is charged for a month they forgot.

## What we will not do

India's 2023 guidelines on dark patterns cover false urgency, basket sneaking and subscription
traps, among others. So: no countdown, no "was" price, no choice made for the buyer, no renewal,
the whole price before the button, and a page that says "Free is enough" when it is. Backdoor's
30-minute price is the thing not to copy.

## For the founder to decide

1. The prices and the free numbers.
2. The tax wording (`TAX_LINE`, empty today) once a company exists and GST registration is known.
   Until then a receipt says that it is not a tax invoice.
3. A lawyer's word on charging job seekers for tools. Several laws on placement agencies stop agencies charging
   candidates; we sell no jobs, but nobody qualified has confirmed the line.
4. The refund rule on the page: all of it within 7 days if nothing from the pass was used, and a
   person decides after that.
