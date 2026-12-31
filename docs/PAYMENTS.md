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

On the live site insider sessions open only with real money: with a test key there the Insiders pages
say that booking is not open, no time can be held and no pay button shows. Try test payments for
sessions on a development copy. Payments made before are still looked up.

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
- `payout_failed`: a payout to an insider was refused, came back, or the service could not be reached.

A problem that comes right is settled by itself. Otherwise staff press "Send it again" or "Look
again", or settle it after looking in the dashboard. "Sent back by hand" is written in the ledger,
so that the worker does not send the money a second time. A payout works the same way.

## Paying insiders

Built, with a stand-in for the payout service. Decisions 870 to 880.

1. A session settles: `insider_payable` holds the insider's part.
2. The insider gives a UPI ID or a bank account on `/insiders/earnings`. It is sealed (`token-box`),
   and usable a day later.
3. The worker (`runPayouts`, in the insiders upkeep) runs each minute. From 10:00 am on Monday it
   writes one payout for each insider with settled money, and moves it in the ledger from
   `insider_payable` to `payouts_due`, in one transaction. Then it calls the port.
4. The port (`src/ports/payouts.ts`) is asked with the reference `payout:12`. Asked twice, it must
   answer about the same payout: a real adapter has to keep to that.
5. Arrived: `payouts_due` to `gateway`, and the sealed copy is erased. Failed: back to
   `insider_payable`, an email, and a row in `payment_problems`.

Staff see who is owed what, and every payout, at `/staff/insiders?show=payouts`. "Send it now" does
not wait for Monday. Failed ones are on `/staff/plans` with the other payments that need a person.

| Setting                | Means                                                                         |
| ---------------------- | ----------------------------------------------------------------------------- |
| `PAYOUTS_ADAPTER`      | `fake` in development and tests, `off` in production. `fake` is refused there |
| `PAYOUTS_LIVE`         | Real payouts need `yes`, besides a real service and `PAYMENTS_LIVE=yes`       |
| `TOKEN_ENCRYPTION_KEY` | Without it no payout details can be saved                                     |

Try a refusal: a UPI ID that starts with `refused` is refused by the stand-in.

### Before real payouts

- a registered company, and an account with a service that pays out;
- the answers of the accountant and the lawyer in `docs/PENDING.md` (tax held back, PAN, holding
  money for others). Rolish collects no PAN and holds no tax back today, so nothing real may go out;
- an adapter for that service behind the port, with its notices, tried in its test mode;
- money in the payout account before each Monday.

## Before real money

Real keys are refused unless `PAYMENTS_LIVE=yes`, and need the webhook secret. Before that:

- the founder's yes, and Razorpay's approval of the website and of selling these sessions;
- "Before real payouts" above, or insiders earn money that cannot be sent;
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

  Seen again on 30 December 2026 with a pass (test mode, simulated bank): order, payment, receipt and
  the pass itself worked; the refund was approved, and Razorpay refused it for want of balance. The
  buyer read "we are sending it now", staff saw the reason, and the worker kept trying.