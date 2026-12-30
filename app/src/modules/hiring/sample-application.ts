import type { ApplicationDetail } from './applications';

/**
 * One made-up application, so that a new team can see what will arrive before anybody applies.
 * The person, the companies and the figures are invented, and every screen with it carries the tag Example. It is
 * text in the code: nothing of it is ever in the database, in a count or in a list.
 */
export const SAMPLE_APPLICATION: Pick<
  ApplicationDetail,
  | 'candidateName'
  | 'emailSubject'
  | 'emailBody'
  | 'caseStudyTitle'
  | 'caseStudyBody'
  | 'resumeBody'
  | 'shared'
> & { roleTitle: string } = {
  candidateName: 'Ishita Rao',
  roleTitle: 'Senior Product Manager, Checkout',
  shared: { noticeDays: 30, city: 'Bengaluru', isOpenToMove: false },
  emailSubject: 'One idea for your checkout',
  emailBody: `Hello,

Your post says small shops take payments through your checkout every day. I think the second sale can be much faster than the first.

At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters. I would like to try the same with you.

The case study says what I would do first.

Ishita Rao`,
  caseStudyTitle: 'Let a returning customer pay in one tap',
  caseStudyBody: `For: Your company, Senior Product Manager

## In short
Problem: Someone who buys from the same small shop every week may have to enter everything again each time, and some of them could give up.
Proposal: I would let a shop offer the way of paying that a customer used last time, starting with customers on their second order.
First result to look for: By week 9, a fair test that says whether returning customers finish paying more often when their last choice comes first.

## The problem: The second order may be as much work as the first
Think of a home baker who sells to the same families every weekend. A family that ordered last Saturday opens the link again, picks a payment method again and types the same details again. Every one of those steps is a place to stop, and the baker would only see an order that never arrived.
I can see this only from outside, so I hold it as a strong guess and would test it in the first week.
Fact: Your post says this role owns the checkout that small businesses use to take payments.
Read at: your job post
Fact: Your site says shops can start taking payments the same day.
Read at: your website
Who feels it: The returning customer at the moment of paying, and the shop owner who then has to ask for the money again.
What it may cost, as I read it: Orders that are lost without a trace, shop owners who chase payments by message, and a reason for a shop to try another checkout.

## Why this, for this role: It is the smallest change that touches a shop’s income
Whoever runs a checkout has to choose one thing to build first. Returning customers are the people a small shop can least afford to lose, and a change for them can be tried on one screen, without waiting for another team. What it teaches about habit would help every new payment method after it.

## Why me: I have done each half of this before
Done before: At Lantern Labs, I cut checkout drop-off from 31% to 22% in two quarters.
In figures: 31% to 22%
Why it helps here: I would start the same way here: find the one step where people stop, and change that step before anything else.
Done before: At Lantern Labs, I ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.
In figures: 18% to 27%
Why it helps here: I would run this test with the same care: one question, one change, and a rule for stopping agreed before it starts.

## Bets I weighed: Offer the last choice first, save details later
Picked: Offer the last way of paying first
What it is: From the second order on, the checkout opens on the method this customer used last time, with the others one tap away.
What it gives: Fewer steps for the people most likely to come back.
What it costs: Work on one screen, and a clear way to say no.
Why: It is small enough to test within weeks, and it helps whatever method people use.
Not first: Save payment details across shops
What it is: A customer would agree once and pay with saved details at any shop on the checkout.
What it gives: The shortest path of the three.
What it costs: A long road through consent, security and card rules.
Why: Worth doing once the small change has shown that speed is what people miss.
Not first: Give shops a reminder button
What it is: The shop owner would press one button to ask a customer to finish an order.
What it gives: Quick relief for shops that chase payments by hand.
What it costs: It treats the lost order and leaves the cause where it is.
Why: A good second step if the test says that people stop for other reasons.

## The plan: Twelve weeks from a guess to a decision
Weeks 1 to 2: Watch and measure
Do: Sit with ten shop owners and watch their returning customers pay.
Do: Count where people stop, step by step, with the data team.
Do: Agree with the team on the one number that decides.
By then: A shared picture of where returning customers stop, and a go or no-go on the idea.
Weeks 3 to 5: Build the small version
Do: Design the screen with last time’s payment method on top.
Do: Try a rough version with five customers and fix what confuses them.
Do: Build it behind a switch that can be turned off for one shop at a time.
By then: A version that a few friendly shops use with real orders.
Weeks 6 to 9: Test it fairly
Do: Show it to half of the returning customers and leave the other half as they are.
Do: Read the numbers with the team every week and write down what was learnt.
Do: Call the shop owners whose numbers moved the wrong way.
By then: A clear answer on whether more returning customers finish paying.
Weeks 10 to 12: Decide and widen
Do: Give it to every shop if the guard measure held, or stop and say why.
Do: Hand support and sales one page on how it works.
Do: Bring the team a next step for new payment methods.
By then: A change that is live for every shop, or a written reason why it is not.

## My first week
Do: Place ten test orders as a returning customer and write down every step.
Do: Call three shop owners and ask how their regular customers pay.
Do: Go through the checkout events with the data team and list what is not counted.
Do: Read the support messages about paying again.
Do: Share one page on Friday: what I saw, and what I still do not know.

## How we would know: One number decides, and one can stop it
Main measure: Returning customers who finish paying
What it counts: Returning customers who finish an order, out of those who open the checkout.
Where the number comes from: Checkout event log
How often: Every Monday
Supporting measure: Time to pay
What it counts: The time from opening the checkout to a finished payment, for returning customers.
Where the number comes from: Checkout event log
How often: Every Monday
Supporting measure: Shops with a repeat order
What it counts: Shops with at least one customer who ordered again that month.
Where the number comes from: Orders database
How often: Once a month
Guard measure: Payments people dispute
What it counts: Disputes and refunds on orders where the last method was offered.
Where the number comes from: Refund and dispute records
How often: Every Monday
Starting points and targets: Set together in week 1, from your own data.

## What could go wrong
Risk: People who share a phone could be shown a way of paying that is not theirs.
What I would do: I would put a plain “Not you?” link beside it and leave shared numbers out of the first test.
Risk: Some shops could have too few returning customers to say anything.
What I would do: I would group shops by size, run the test for longer and never call a result early.
Risk: People might stop because the payment fails, and not because of the steps.
What I would do: I would separate failed payments from abandoned ones in week 1, and change the plan if failures turn out to be the larger part.

## What I would need from you
Need: An engineer and a designer for weeks 3 to 9.
Need: Read access to the checkout event log.
Need: An introduction to ten shops that like to talk.
Need: One hour a week with someone who knows payment risk.

## What I would ask you
Question: How do you tell a returning customer from a new one today?
Question: Has the team tried to remember a customer’s last choice before, and what came of it?
Question: Which shops would you least like to see in a first test?

## If it works: A shop keeps the customers it has already won
A regular customer would pay for this week’s order as easily as they send a message. A shop owner would chase fewer payments and see more orders arrive. The team would gain a way to test changes for returning customers that it can use for every payment method after this one.`,
  resumeBody: `Ishita Rao
Senior Product Manager, payments and checkout · Bengaluru

Summary
Product manager for payments. I work from what shops say and what the numbers show.

Experience
Product Manager — Lantern Labs · Jun 2021 to now
• Cut checkout drop-off from 31% to 22% in two quarters.
• Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.

Skills
SQL, Payments, Experiments`,
};
