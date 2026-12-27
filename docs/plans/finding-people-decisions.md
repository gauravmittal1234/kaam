# Decisions for finding people (to be numbered in DECISIONS.md)

| # | Decision | Why | Can be changed? |
|---|---|---|---|
| | Hunter finds people at a company, behind the email-finder port; off in production until a key is set | It searches by company and department, and has a free plan to measure with | Yes: another adapter |
| | Rules, not AI, choose the person, and every choice carries its reason | No cost, the same answer every time, and the candidate can judge it | Yes |
| | A hiring manager must lead the role's own area from above its level; if nobody fits, nobody is named | A pitch to the wrong person costs the candidate more than no name | Yes |
| | The founder is looked for only at small companies, a recruiter only at others | Follows the table of recipients, and saves a search | Yes |
| | What is found is shared by all candidates: 60 days, 14 days for "nobody", deleted after 90 days unless a pitch uses it | Each search costs money; titles go out of date | Yes: three constants |
| | One limit of credits a month for everybody, taken before a search and given back if unused | A busy day cannot run up a bill | Yes: EMAIL_FINDER_CREDITS_PER_MONTH |
| | When credits run out or the finder fails, the pitch goes on without it | The finder is a help, not a condition | Yes |
| | Only addresses on the company's own domain are kept; our code never builds one | A wrong address may belong to a stranger | No |
| | Do-not-contact is checked when storing and at every reading; adding an entry also takes found people out of unsent pitches and cancels their approval | The list must win whatever the order of events | No |
| | A person who asks is erased, and only their address stays, on the do-not-contact list | Without it the next search would find them again | Ask the lawyer |
| | A candidate can have 5 people a day looked up by name | One person cannot use up everybody's credits | Yes |
