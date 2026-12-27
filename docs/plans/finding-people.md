# Finding the hiring manager, recruiter and founder

**The founder's ask:** "automations that we have to do for finding out the email of hiring managers is important".
Built with a paid email finder (Hunter) behind a port. **On for the invited testers since 27 December 2026** (decision 516), 20 credits a month.

Measured that day on 5 companies for 8 credits: hiring manager found for 3 of 5 (1 address checked), recruiter for 4 of 5 (3 checked), founder not looked for. One hiring manager looked like the wrong person: candidates see who it is before anything is sent.

## How it works

1. A pitch is started. People and inboxes named in the job post come first, as before.
2. For the places the post leaves open, the program works out whom to look for. A small company: the founder,
   then the hiring manager. Any other, or size unknown: the hiring manager, then a recruiter.
3. The role's title gives the department. "Reporting to the Director of Sales Engineering" in the post is used
   as the wanted title. No AI is used, so this step costs nothing.
4. The company and department are looked up in our own table first. Only when nothing recent is there is
   Hunter asked, once, for at most 10 people.
5. Rules choose the best person. A hiring manager leads the role's own area from above its level, never a peer.
   Former staff, advisers, assistants and leaders of other regions are left out. If nobody fits, nobody is named.
6. The candidate sees the name, why this person, where the address came from and whether it was confirmed.
   **Nothing is sent before they approve it.** Weekly limits per person written to are unchanged.

If nobody is found, the pitch carries what the candidate can do (`contactHelp`): the careers inbox if one is
printed, the company's apply link, typing an address, or copying the email to send it themselves.

## Limits

| What | Limit |
|---|---|
| Credits for everybody together | `EMAIL_FINDER_CREDITS_PER_MONTH`, 50 by default, counted by month in India |
| A found department is reused | 60 days, for every candidate |
| "Nobody found" is remembered | 14 days |
| A found person is kept | 90 days, longer only while a pitch uses them |
| Names a candidate may add without an address, with a paid search | 5 in 24 hours |

When the credits are used up, pitches go on as if there were no finder. Our code never builds an address:
Hunter may work one out from how the company writes its addresses, and the candidate is told so.

## Cost

Prices as read in December 2026. Check them before paying.

| Plan | Price | Gives |
|---|---|---|
| Hunter Free | nothing | 50 credits a month |
| Hunter Starter | $49 a month, or $34 billed yearly | 2,000 credits a month |
| Anymail Finder, decision-maker search (the alternative, not built) | 2,599 rupees a month | 400 credits, about 13 rupees per person found |

- Today a search costs 1 credit for up to 10 people, and nothing if it finds nobody. A pitch needs at most two
  searches, and none if somebody pitched to the same department in the last 60 days. So 50 credits cover about
  25 new companies a month.
- From 12 January 2027 Hunter charges 1 credit **per address** when a search filters by level, title, location
  or verification. We filter by department and "decision maker", which Hunter does not list among these.
  Check the first bill after that date: if they are charged too, a search could cost up to 10 credits.

## To turn it on

1. Speak to the lawyer about the points below.
2. Make a Hunter account (Free is enough to measure) and copy its API key.
3. On a test machine set `EMAIL_FINDER_ADAPTER=hunter` and `HUNTER_API_KEY`. Run
   `npm run people:test -- --limit 20`: it says what it would cost and stops. Add `--yes` to spend the credits.
   It prints how often each type was found, with titles but no names or addresses.
4. If the result is good enough, set the same two values on the server, and `EMAIL_FINDER_CREDITS_PER_MONTH` to
   the plan's credits. Restart the web server and the worker.
5. To turn it off, set `EMAIL_FINDER_ADAPTER=off`. Pitches work as before.

## Privacy: for the lawyer

- **What is kept:** name, job title, department, work address, the public page it was seen on, how sure the
  finder is, and the date. Phone numbers and social profiles that Hunter sends are dropped at once.
- **Whose data:** people who have no account with us and have not agreed. Under the DPDP Act, is data that
  Hunter gathered from public pages exempt, given that the person may not have published it themselves? What
  about addresses that were worked out and are not public at all?
- **Notice:** must we, or the candidate's first email, say where the address came from and how to be removed?
- **Removal:** `forgetPerson(email)` erases the person from our table and from unsent pitches, and puts the
  address on the do-not-contact list so it is not found again. The list must keep that one address. Emails
  already sent stay with the candidate. There is no screen for this yet: a developer runs it.
- **Do-not-contact always wins:** a listed address or company is not stored, shown or used, and listing one
  later hides it at once.
- **Hunter** gets company domains, and the names of people a post or a candidate names. It gets nothing about
  the candidate. Its data processing terms need a look, as it is outside India.

## Known gaps

- How many people are found for Indian companies is not measured: that needs a key.
- If the company's size is unknown, the founder is not looked for, also when the candidate later says "small".
- Hunter's billing month may start on another day than ours. Its own "limit reached" answer is handled the same way.
- "Choose someone else" works in the module (`listOtherPeople`, `chooseOtherPerson`), but no screen uses it yet.
