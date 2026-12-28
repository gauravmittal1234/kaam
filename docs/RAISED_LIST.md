# The list of funded startups with open jobs: the weekly round

The page is `/recently-funded-startups/`. Its facts are in `site/logic/raised.json`, its words in
`site/content/recently-funded-startups.md`. Set aside about 45 minutes a week: about 4 minutes for the
script, 20 to 25 for the companies counted by hand, and the rest for new ones.

Nothing here publishes by itself. The page changes only when you commit and push.

## 1. Run the check

    python3 site/check_raised.py --write

It asks each company's job board and opens each news link, one at a time. It fills in the counts it can
read, and prints `LOOK` with the reason beside every company that needs you. Without `--write` it changes
nothing. It does not open pages whose robots.txt says no to programs.

## 2. Do what it prints

| It says | You do |
|---|---|
| raised 91 days ago | Take the company out of `raised.json` |
| no open job in India on its board | Open the link. If it is so, take the company out |
| count its open jobs by hand | Open the link, count the jobs in India, then run `python3 site/check_raised.py --seen "Zouk" 4` |
| not found on its page any more | Put two or three titles that are there now in `titles` |
| not on its board for India any more | Nothing, if the new titles it shows read well |
| news link: the page is gone | Find another report of the same round, or take the company out |
| the site does not let programs read it | Open it yourself. Do not make the script get round it |

The date on the page is that of the company checked longest ago. Leave one out and the page keeps the old date.

## 3. Add new companies

Read the week's funding news (Entrackr and Indian Startup News both publish a weekly list). Add a company only
if you opened all of these yourself:

- a report of the round, dated in the last 90 days, and a second one for the amount if there is one
- its own jobs page or job board, with at least one job in India

Copy an entry in `raised.json` and change every line. `board` is `keka`, `greenhouse`, `lever` or `ashby` with
its short name in `slug` (the name in the address of the board), `page` if the jobs are written in the page
itself, or `hand` if only a browser shows them. `cities` is where the jobs are; `place` is what the row shows.
Then run the check for that one: `python3 site/check_raised.py --write "New company"`.

- If the reports give different amounts, write `Reports differ` as the amount and both numbers in `note`.
- If the money is a loan, write `Loan` as the round.
- Never write a person's name, email or phone. Choose a report whose address has no name in it.
- Say "raised" and "has open jobs". Never say that a company hires because it raised.

When the oldest round is no longer from October 2026, change that month in the page's description and intro.

## 4. Look, then commit

    git diff site/logic/raised.json
    node --test site/logic/*.test.mjs
    ROLISH_SITE_OUT=/tmp/site python3 site/build.py

The build stops on a company with a missing source, date, link or job. It does not stop because the list is
old, since that would hold up every other page. Instead the page shows a notice once its date is more than
14 days back, and marks each round older than 90 days. If nobody can do the round for a month, set the page
aside: take `/recently-funded-startups/` out of the `related` lines, and its file out of `site/content`.
