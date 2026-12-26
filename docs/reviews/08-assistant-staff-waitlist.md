# Review of Connect-your-AI, the staff desk and the waitlist, at commit cfe3068 — findings to fix

An independent review of `lane/integ` at `cfe3068`: Connect-your-AI (plan 07, decisions 220 to 239), the staff desk and waitlist (plan 09, decisions 260 to 279), and where they meet in `app/actions/auth.ts`, `lib/config.ts` and the top bar. I read the code and reproduced what I could with throwaway tests in a separate worktree and separate databases, using the project's fake ports. No Google, AI, mail or other outside service was contacted, and `.env` was not opened. Each finding says "Reproduced" or "Read only". Paths are relative to `app/src`.

**One instruction was broken, by mistake.** I was told to run single test files only. A mistyped Vitest option swallowed the file name, so the whole suite ran once in my worktree (about 3 minutes, on my own `kaam_review08_*` databases). A second run had started when I stopped it. It loaded this machine and may have slowed other lanes' runs around 03:23 to 03:27. That run had two failures: one was a mistake in my throwaway test, the other is finding 13.

**Clean-up:** the worktree and all five databases (`kaam_review08_test` and `_w1` to `_w4`) are gone. `integ` is clean at `cfe3068`. Nothing was fixed or committed.

Status: 12 of 13 FIXED on `lane/fix8` (27 Dec 2026); each finding was reproduced with a failing test first. Finding 5 is being fixed on `lane/fix7`.

Counts: 0 high, 5 medium, 8 low. I found no way for an assistant to send, approve, book, pay or change a profile, no way to read another person's records, and no way for a non-staff person to reach the desk.

## High

None.

## Medium

**1. Approve can approve a reply to a person the screen never showed.**

> **FIXED in `ff26977`.** Approving needs the fingerprint of recipients, CC, subject and text from the page, for every follow-up and reply. The heading takes its name from the draft.

`modules/outreach/drafts.ts:492` (only the text is compared), `:256` (`retarget`), `modules/assistant/tools.ts:194`
- Reproduced:
  - The page showed a reply to Priya. Ravi then wrote on the thread, and the assistant saved the same text again without `replace_existing`; this was accepted.
  - `approveDraft` with the old page's text succeeded, with the draft now addressed to Ravi. Send then sent it to Ravi.
  - Related: if nobody saves again, the card heading says "To Ravi" (`OutreachViews.tsx:754`) while the letter below it says Priya, and it goes to Priya.
- Scenario: a candidate approves a private answer meant for the hiring manager, and it is approved for someone else on the thread. They must still press Send, and the refreshed page shows the new name in the letter. But decision 234 says approval covers only what was on the screen.
- Fix: send a fingerprint of recipient, CC, subject and text from the page (`messageHash` exists) and compare that. Take the card heading from the draft's own recipient. Treat a changed recipient as a replacement in `assertMayReplace`.
- Tests: approve with an old recipient and the same text is refused; the card heading and the letter always name the same person.

**2. The private minimum pay can be worked out exactly from the tools' answers.**

> **FIXED in `730f3d5`.** Not as suggested: answering "not in your matches" would itself depend on the pay. Everything assistants get is worked out without pay, and a role outside for pay alone is listed unmarked (decisions 229, 320).

`modules/assistant/tools.ts:302` (leaves out roles that are outside for pay alone), `:341-368` (`get_role` gives the score and posted pay), `modules/matching/score.ts`
- Reproduced: minimum ₹42,00,000, seven similar roles. Those with top pay of ₹30,00,000 to ₹41,99,000 scored 89 and were missing from `list_matches`. Those from ₹42,00,000 up scored 100 and were listed. `get_role` answered for all seven.
- Scenario: an assistant, or anyone who receives its data, brackets the minimum between two posted figures. The consent screen promises "never your minimum or current pay" (`constants.ts:19`). Decision 229 accepts a guess from the score; this is much sharper. The assistant needs the role ids, which are plain numbers it can count through.
- Fix: work out the score given to assistants without the pay part. Make `get_role` answer "not in your matches" for a role that is outside for pay alone, or list such roles without marking them.
- Tests: two roles that differ only in pay, on either side of the minimum, get the same answers from every tool.

**3. Email addresses in job posts and replies reach the assistant.**

> **FIXED in `373ae62`.** Addresses and phone numbers, before cutting. What is not caught: decision 321.

`modules/assistant/outside-text.ts:35` (`outsideText` never calls `withoutAddresses`); used at `tools.ts:358`, `:604`, `:656`
- Reproduced: an address and phone number in a reply came back whole from `get_conversation` and `list_conversations`. `get_role` uses the same function; I did not read its output line for this.
- Scenario: a recruiter's private address in a signature goes to an outside AI company. Decision 231 says "Email addresses are removed."
- Fix: remove addresses inside `outsideText` and `ownText`, before cutting to length. Decide on phone numbers and say so.
- Tests: an address in a post, a reply, a preview and across a cut never appears.

**4. With a real Gmail mailbox, `get_conversation` still gives out content that comes from the held-back reply.**

> **FIXED in `373ae62`.** Wider than suggested: answers are held back whoever wrote them, because an edited AI draft cannot be told apart; the sender’s name and the reply’s kind too (decision 230).

`modules/assistant/tools.ts:646` (`to`), `:664` (`reply_draft`); sources `modules/outreach/drafts.ts:247` and `runDraft`
- Reproduced in part: with `MAIL_ADAPTER=gmail` and sharing off, the reply was withheld, but a sent answer came back in full with the recipient's name. For replies, that name is the sender name from the Gmail message.
- Read only: Rolish's own AI writes reply drafts from the text of the reply, so a draft can repeat it, and `reply_draft` returns the draft.
- Scenario: a reply names a salary, Rolish drafts "Thank you, 52 lakh works", and the assistant reads it. Decision 230 withholds Gmail content until advice is taken.
- Fix: while sharing is off, withhold reply drafts and sent replies unless the candidate or the assistant wrote them, and withhold `to` on replies. Or get the advice to cover these and record it.
- Tests: with sharing off, no name or text that came from a reply appears in any answer.

**5. Closing an insider report still pays against the person who objected.**

> **NOT FIXED HERE.** It is being fixed on `lane/fix7`; `modules/insiders` was not touched.

`modules/insiders/staff.ts:149`, `app/(staff)/staff/insiders/page.tsx` ("Close" has no confirmation)
- Reproduced: the candidate said the insider did not come. The insider reported "I was there". Staff pressed "Close: action taken". The next upkeep settled it as `insider_no_show`: full refund, no payout.
- This is review 07, finding 2. `lane/fix7` has a commit that appears to address it (`2b9d659`), which I did not review. It matters more now, because the desk makes it one click.
- Fix: merge that fix, then check that the desk refuses to close, or asks for the outcome, while one side's claim is disputed.
- Tests: the same steps through the desk's action.

## Low

**6. Two saves at once can silently replace a person's own text.**

> **FIXED in `ff26977`.** The expected version is checked under the row lock.

`modules/assistant/tools.ts:763`, `:803` (check, then save in a separate transaction)
- Reproduced: in 14 of 60 timed attempts the assistant's text replaced words the person had just saved, with no refusal. Two assistant saves at once both succeeded and one was lost.
- Scenario: the candidate saves while their assistant is working. Decision 233 is broken and the words are gone.
- Fix: pass the expected current text or version into `saveDraft` and `saveReplyDraft`, and check it under the row lock.
- Tests: both orders, at the same moment.

**7. One script can stop new apps from connecting for a day.**

> **FIXED in `afd34a5`.** Remains: with `TRUSTED_PROXY_HOPS=0` everyone is unknown, so one script can still use up the 60 an hour, until the next hour. Filling the 2,000 takes about 100 networks.

`modules/assistant/clients.ts:34`, `:152-168`
- Reproduced: with the total near 2,000 and the caller's address unknown, registrations continued to the cap. An honest caller with a different, known address was then refused.
- Scenario: anyone can register without signing in. If `TRUSTED_PROXY_HOPS=0` there is no per-address limit at all. Apps that use a document, and existing connections, still work.
- Fix: refuse to start in production without a known caller address, or apply a small shared limit to unknown callers. Clear unused registrations early and do not count them.
- Tests: unknown callers cannot use up the whole allowance.

**8. The limit of 30 app-document reads an hour does not hold for requests at the same moment.**

> **FIXED in `afd34a5`.**

`modules/assistant/clients.ts:287`
- Reproduced: 200 parallel look-ups by one person made 200 reads.
- Scenario: a signed-in person uses Rolish to send bursts of requests to public sites. Private addresses stay blocked.
- Fix: count and record under one lock for that person.
- Tests: 200 at once make 30 reads.

**9. Filling the waitlist's hourly limit also stops people from leaving.**

> **FIXED in `88ca6ea`.** Remains: one script can still fill joining for an hour when no address is known. During such a flood the time an answer takes could hint whether an address is on the list.

`modules/waitlist/join.ts:80`, `:132`, `constants.ts:24`
- Reproduced: after 300 accepted requests with no known address, a real person asking to leave was refused with "Too many people are joining right now".
- Scenario: a script blocks joining and "Leave the list" for everyone. With known addresses it needs about 30 networks; with `TRUSTED_PROXY_HOPS=0` it needs one. Links in earlier emails still work.
- Fix: give leaving its own allowance and its own message.
- Tests: a full join limit does not refuse a leave request.

**10. A stranger can replace the details of someone who has not confirmed yet, and the owner confirms them unseen.**

> **FIXED in `88ca6ea`.**

`modules/waitlist/queries.ts:58`, `app/(public)/waitlist/confirm/[token]/page.tsx`
- Reproduced: Asha joined; a second request with the same address changed the name, kind and company. The link in the newest email confirmed the stranger's details.
- Scenario: the list and its consent record hold words the person never typed. An existing test keeps "the newest details" on purpose, but nothing tells the owner.
- Fix: show the name, kind and role on the confirm page before the button.
- Tests: the confirm page shows the stored details.

**11. Two staff actions can run twice.**

> **FIXED in `13cef18`, removal of a member included.** Remains: decision 326.

`modules/groups/staff.ts:57-75`, `modules/groups/safety.ts:315`
- Reproduced: two "acknowledge" calls at once sent the reporter two identical emails. Two takedowns of one post at once wrote two takedown records.
- Scenario: two staff, or a double press. The legal record shows two takedowns for one removal.
- Fix: claim the report under a lock before sending, and release the claim if sending fails. In the takedown, return the existing record when the content is already taken down for that report.
- Tests: both, at the same moment.

**12. The desk shows more personal data than a decision needs, without a record of who looked.**

> **FIXED in `88ca6ea`.**

`modules/waitlist/staff.ts:24`, `app/(staff)/staff/waitlist/page.tsx`, `app/(staff)/staff/insiders/page.tsx`
- Reproduced: `listWaitlist`, which feeds the page, returns the name and address of someone who never confirmed; a stranger may have typed them.
- Read only: opening that page, or the insider reports with their private words, writes nothing to the staff log. Opening a group report does.
- Fix: show only a count of unconfirmed entries, and log opening these two pages.
- Tests: unconfirmed details are not on the page; opening writes one record.

**13. A test of the Gmail rule fails on a machine without Google settings.**

> **FIXED in `ff26977`** (the test) **and `566944c`** (the cause: tests read this computer’s real `.env`). No ordinary test, nor a program it starts, reads the `.env` files now.

`modules/assistant/tools.test.ts:209`
- Reproduced twice, once alone: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required when MAIL_ADAPTER=gmail".
- Scenario: a clean checkout or build server fails, on the only test that guards decision 230.
- Fix: set made-up values in the test.

## Looked at and found sound

Reproduced by my own test:
- Three refreshes with the same token at once: one succeeded, and its connection was then ended, as decision 220 says.
- With email failing, suspending an insider still cancelled every coming session.

By reading, with the project's own tests covering much of it:
- **Sign-in for apps:** PKCE S256 is required. Return addresses match exactly except the port on this computer. A wrong one stays on Rolish. Codes work once and are exchanged under a row lock.
- **Tokens:** stored as hashes, tied to this address and checked on every call. Removing a connection stops them at once. Web sessions do not work at `/mcp`.
- **Reading app documents (SSRF):** https only, every address found must be public (IPv6 and mapped forms included), the connection goes to the address checked, no redirects, small size and time limits.
- **Consent page:** cannot be framed, approval is checked again on the server, and the way back after sign-in allows only the consent address.
- **Tools:** the person always comes from the token, never the input. No tool reaches a send, approve, book, pay or profile change. The call limits are counted under a lock.
- **Staff access:** separate tables and cookie, status read from the database on each request, every action checked and logged through one function, access given only from the command line.
- **Staff and ordinary sessions:** signing in as one ends the other, and staff sign-in ignores the way-back address.
- **Export:** POST from our own page only, logged, safe to open in a spreadsheet.
- **Waitlist:** same answer for known and unknown addresses, at most three emails a day to one address, exact CORS origin without cookies, opening a link changes nothing, tokens never in the queue, private pages send no referrer. Leaving deletes the entry.

## Not checked

- A real browser, a real assistant app, real Gmail or a real proxy. Clickjacking, CORS and referrer rules were read, not tried.
- Real DNS changes during a document read; the pinning was read only.
- Database failure or a crash half-way through staff actions and waitlist joins.
- Whether timing reveals a known waitlist address.
- The legal wording of the notice, and Google's rules on sharing Gmail content.
- `lane/fix7` and other lanes, load, and dependencies' own faults.
