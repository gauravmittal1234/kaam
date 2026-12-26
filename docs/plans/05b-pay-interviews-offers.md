# Phase 5b: Pay, interviews, offers and contract work

Decisions 300 to 319. Migrations `20261227_07xx`. Built in this order, each part end to end before the next.

Shared rules

- Money is whole rupees (integers), as `roles` and private pay already are. India time throughout; stored as `timestamptz`.
- A hiring-side write takes a `HiringActor`, and asks again inside the transaction that the person still works there and the company is reviewed. Both sides lock the application row first, then the interview or offer, so they take turns.
- The candidate's private minimum: compared inside `modules/profile` and never handed out. No other module, response or prompt gets the figure.
- Notices go through `NotifyPort` and name no company, role or person.

| Part               | Module                                   | Tables                                                            | Main functions                                                                                                                                                                                                                                |
| ------------------ | ---------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Pay research     | `modules/pay`, `ports/pay-data.ts`       | `candidate_pay_notes`                                             | `getPayView(userId, roleId)`, `addPayNote`, `removePayNote`                                                                                                                                                                                   |
| 2 Interviews       | `modules/interviews`                     | `interviews`, `interview_slots`; `applications.replies_opened_at` | hiring: `proposeInterview`, `proposeNewTimes`, `cancelAsHiring`, `listForApplication`; candidate: `acceptSlot`, `askForOtherTimes`, `cancelAsCandidate`, `addOutsideInterview`; both: `getCalendarFile`; later phases: `listBookedInterviews` |
| 3 Offers           | `modules/offers`                         | `offers`                                                          | hiring: `makeOffer`, `withdrawOffer`; candidate: `answerOffer`, `addOutsideOffer`; `breakdownOf`                                                                                                                                              |
| 4 Negotiation help | `modules/negotiation` (candidate only)   | `offer_counters`                                                  | `getOfferHelp`, `draftCounter`, `saveCounter`, `sendCounter`; `figureProblems`                                                                                                                                                                |
| 5 Contract work    | `roles`, `hiring`, `profile`, `matching` | columns on `roles`; `engagement` preference items                 | `engagementOf(posting)`; form, preference, filter, scoring                                                                                                                                                                                    |

Tests per part (written first)

1. Range only from open INR postings of the same kind, level and place; monthly pay counted by the year; other companies' unreviewed postings, sample data, duplicates and contract roles left out; under the minimum sample says so; links and dates; another candidate's notes; the private minimum absent.
2. Propose, accept, ask, move, cancel; two people take one time at once; cancel racing accept; past times; another company, another candidate, a lapsed and an unreviewed company; the calendar file read back in India time; reminders sent once.
3. Offer, revise, withdraw, accept, decline; accepting terms that were just replaced; answer-by date; breakdown sums; no pay fields of the candidate in anything the hiring side reads.
4. Figures in a draft that are not in the inputs are refused; the minimum is in no prompt; sending uses the thread; ESOP never valued.
5. Posting with each kind; a day rate never compared with a yearly minimum; imported roles only when the posting says so.

Screens: role and pitch (pay), application page (interview and offer cards), tracker pitch page, `/offers` (interviews and offers in one list, add your own), `/offers/[id]`, role form, preferences, match filters. Checked at 375 and 1440.
