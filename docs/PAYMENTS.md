# Payments

Candidates pay for insider sessions through Razorpay, and people and teams for passes once plans are
open (below). Today it can only run in Razorpay's test
mode: no money moves. Insiders are not paid out by the system yet, only credited in the ledger.

## Turning test mode on

1. In the Razorpay dashboard switch on Test Mode, then Account & Settings, API keys, Generate Key.
2. Put `RAZORPAY_KEY_ID` (it starts with `rzp_test_`) and `RAZORPAY_KEY_SECRET` in the environment
   file, with `PAYMENTS_ADAPTER=razorpay`. Restart the app and the worker.
3. On a server Razorpay can reach, add a webhook in the same mode: address
   `APP_URL/api/payments/razorpay/notice`, events `payment.captured`, `order.paid` and
   `refund.failed`, and a long random secret, also set as `RAZORPAY_WEBHOOK_SECRET`. Without one
   payments still work: the worker finds what nobody told us, only later.

## How it works

- **One order for each session.** It is kept in `payment_orders` under a random receipt before
  Razorpay is asked, so a lost answer leads to the same order. Razorpay takes one payment for an
  order, so nobody can pay twice.
- **The candidate pays on Razorpay's page.** Our page posts a form to it. No script of theirs runs
  in ours, and no card or bank detail reaches Rolish.
- **Only Razorpay's own records count.** The browser coming back and the webhook are both checked
  for their signature, and then lead to a look at the order. They never book anything themselves.
- **Late money goes back.** A payment for a time that was let go is refunded whole. The worker
  looks at each pass for an hour, then every six hours for four days.
- **Refunds** are asked for once, whatever is retried: each carries our reference, and Razorpay is
  asked for its list first. A refund that did not go is logged (`payments.refund_failed`) and stands
  on the staff list below until it is sent or settled.

## Passes

Off until `PLANS_OPEN_FROM` holds a date (`2027-02-01`). While it is empty the pages do not exist and
nothing is counted against anybody. The plans, prices and counts are in
`app/src/modules/plans/plans.ts`; the reasons are in `docs/research/17-pricing.md`.

- Each side has two pages. `/plans` and `/hiring/plans` say what they have, what is left, what they
  made this month and their receipts. `/plans/choose` and `/hiring/plans/choose` sell the passes.
- What a pass raises carries a small mark and one line, the same words everywhere (`PassLine`). At
  the limit (`LimitNote`) people see what they made, what happens if they do nothing, and one price.
  After paying they go back to the work they came from: `back_to`, one of the paths in `plans.ts`.
- Passes use the same order, return and notice as sessions. The reference says which it is
  (`plan-pass:`), and the return address is `/api/payments/razorpay/pass/ID`.
- A payment that arrives after its order was let go is sent back whole. A second payment, a notice
  sent twice, or a refund asked for twice changes nothing.
- A pass bought while another runs starts when that one ends, but its uses can be spent at once.
- The refund rule people are shown: a pass nobody has used, in full, within 7 days of paying. They
  may ask later, and the receipt then says that a person decides. Refunds are decided at
  `/staff/plans`: all of it, the days left, or none. The worker sends the money.
- Nobody can start more than 10 purchases in 24 hours. A second pass is asked about before paying.
- No company is registered for GST. A receipt says that it is not a tax invoice (`TAX_LINE`).
- The worker writes to the buyer five days before the last pass ends. Nothing renews.
- A pass bought in test mode stops counting when real payments start.
- Receipts stay readable after plans are switched off.

### The founding offer: built, off, not agreed

`FOUNDING_OFFER=yes` turns it on, and only while plans are open. The founder has not agreed to it.
While it is off, no page, email or list tells a company about it. When on: the first 100 reviewed
companies get twice the extras of the 90-day team pass for six months, for answering every applicant
within 5 working days. Naming the company is a separate choice, not ticked, and can be taken back.
Places are counted in the database and given out one at a time. Staff see each company's late
answers at `/staff/plans` and can end a place. The company is written to 14 days before the end.
Turning the setting off stops new places; a company that holds one keeps it.

To open them:

1. Settle the four decisions at the end of `docs/research/17-pricing.md`, and the refund policy and
   price page on the website.
2. Raise `AI_DOLLARS_PER_DAY`. At $5 a day about 16 pitches use up everyone's AI, paid for or not.
3. Finish "Before real money" below.
4. Set `PLANS_OPEN_FROM` to a coming date and restart the app and the worker. People who joined
   before it keep what they had. Do not move the date later afterwards: it decides who those are.

## Payments that need a person

`/staff/plans` starts with them, and the desk counts them. They are kept in `payment_problems`, one
open row for each kind and reference:

- `paid_no_pass`: we were told of a payment 15 minutes ago or more, and the records show no money.
- `refund_failed`: a refund, of a pass or a session, was refused or failed afterwards.
- `payout_failed`: kept for money we pay out. Nothing writes it yet.

A problem that comes right is settled by itself. Otherwise staff press "Send it again" or "Look
again", or settle it after looking in the dashboard. "Sent back by hand" is written in the ledger,
so that the worker does not send the money a second time.

## Where a payout to an insider would hook in

Not built. These places are open to it:

1. **The ledger** (`modules/ledger`). `insider_payable` holds what each insider is owed. A payout is
   a new kind of entry: `insider_payable` up, `gateway` (or a bank account of its own) down, with a
   reference such as `payout:12`.
2. **The payments port** (`ports/payments.ts`). Add the call that sends a payout. A notice already
   has a `kind`, `payment` or `refund_failed`; add the payout kinds there and in the Razorpay adapter.
3. **Notices** (`acceptPaymentNotice` in `modules/insiders/payment-news.ts`). It branches on `kind`,
   then on the first word of the reference. The route passes a handler for each word (`others`).
4. **Problems** (`modules/payment-problems`). Call `noteProblem('payout_failed', 'payout:12', ...)`,
   and `settleProblem` when it went.
5. **Trying again** (`retryPaymentAction` in `(staff)/actions.ts`). Add `payout` to `fixers`. The page
   shows the button for passes only (`isPass` in `staff/plans/page.tsx`), so widen that as well.
   "Sent by hand" writes a refund in the ledger: a payout needs its own entry there first.

## Before real money

Real keys are refused unless `PAYMENTS_LIVE=yes`, and need the webhook secret. Before that:

- the founder's yes, and Razorpay's approval of the website and of selling these sessions;
- a decision on how insiders are paid, and advice on holding money meant for them;
- the live keys limited to the server's address in the dashboard;
- somebody who looks at `/staff/plans` every working day;
- Money kept in the Razorpay balance for refunds. Razorpay keeps its fee (₹45 on a ₹1,500 test
  card payment) and pays refunds out of our balance, so the very first full refund can fail. The
  worker tries again every minute and logs `insiders.refund_not_sent` with "the Razorpay balance
  is too low" until money is added.

## Tried for real, in test mode (27 Dec 2026)

Paid with Razorpay's own test card on its page, came back signed, session booked. Cancelled: the
full ₹1,500 refund was processed. Wrong code and "Cancel payment" both came back with nothing
booked and the time still held. The page works although we send no name, email or phone. Not
tried: notices to a public address, UPI, real money
