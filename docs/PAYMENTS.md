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
  asked for its list first. A refund that Razorpay reports as failed is logged as an error
  (`payments.refund_failed`) and a person has to look in the dashboard.

## Passes

Off until `PLANS_OPEN_FROM` holds a date (`2027-02-01`). While it is empty the pages do not exist and
nothing is counted against anybody. The plans, prices and counts are in
`app/src/modules/plans/plans.ts`; the reasons are in `docs/research/17-pricing.md`.

- Passes use the same order, return and notice as sessions. The reference says which it is
  (`plan-pass:`), and the return address is `/api/payments/razorpay/pass/ID`.
- A payment that arrives after its order was let go is sent back whole. A second payment, a notice
  sent twice, or a refund asked for twice changes nothing.
- A pass bought while another runs starts when that one ends, but its uses can be spent at once.
- Refunds are decided at `/staff/plans`: all of it, the days left, or none. The worker sends the money.
- The worker writes to the buyer five days before the last pass ends. Nothing renews.
- A pass bought in test mode stops counting when real payments start.
- Receipts stay readable after plans are switched off.

To open them:

1. Settle the four decisions at the end of `docs/research/17-pricing.md`, and the refund policy and
   price page on the website.
2. Raise `AI_DOLLARS_PER_DAY`. At $5 a day about 16 pitches use up everyone's AI, paid for or not.
3. Finish "Before real money" below.
4. Set `PLANS_OPEN_FROM` to a coming date and restart the app and the worker. People who joined
   before it keep what they had. Do not move the date later afterwards: it decides who those are.

## Before real money

Real keys are refused unless `PAYMENTS_LIVE=yes`, and need the webhook secret. Before that:

- the founder's yes, and Razorpay's approval of the website and of selling these sessions;
- a decision on how insiders are paid, and advice on holding money meant for them;
- the live keys limited to the server's address in the dashboard;
- `payments.refund_failed` seen by a person.
- Money kept in the Razorpay balance for refunds. Razorpay keeps its fee (₹45 on a ₹1,500 test
  card payment) and pays refunds out of our balance, so the very first full refund can fail. The
  worker tries again every minute and logs `insiders.refund_not_sent` with "the Razorpay balance
  is too low" until money is added.

## Tried for real, in test mode (27 Dec 2026)

Paid with Razorpay's own test card on its page, came back signed, session booked. Cancelled: the
full ₹1,500 refund was processed. Wrong code and "Cancel payment" both came back with nothing
booked and the time still held. The page works although we send no name, email or phone. Not
tried: notices to a public address, UPI, real money
