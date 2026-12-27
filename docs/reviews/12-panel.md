# Review 12: the panel (27 December 2026)

Five roles judged the whole system in the founder's place, from screenshots, code and documents:
product owner, founder, investor, design head, component critic. None had seen the others' view.

| Role             | Score    | In one line                                                                                   |
| ---------------- | -------- | --------------------------------------------------------------------------------------------- |
| Founder          | 5.5/10   | People will pay to reach the right person and to prepare for a real interview, not for lists. |
| Investor         | 3.5/10   | Better than rivals on evidence and restraint; nothing measured yet.                           |
| Design head      | 3/10     | Clean base, but nothing leads the eye or the next step.                                       |
| Component critic | 4/10     | Contrast passes; structure, repetition and drift do not.                                      |
| Product owner    | no score | Strong parts; the journey breaks at three handoffs.                                           |

## What we build, in order

**Structure**

1. Five sections for candidates: Home, Jobs, Applications, Messages, Resume. The rest is in the
   menu under the person's picture. Hiring: Home, Roles, Applicants, Messages.
2. Applications joins Pitches and Tracker. One application holds its pitch, conversation,
   follow-ups, interviews, preparation, notes and offer. Old addresses keep working.
3. One "needs you" list, by deadline, on Home and in the number on the section: offers,
   interview times, replies, drafts to approve, approved but not sent, follow-ups.

**Broken handoffs** 4. "Who do I send it to?": find the person while the pitch is written; if nobody is found, offer
the careers inbox, a text to copy for LinkedIn, or typing an address. 5. Tell hiring teams about new applicants and messages by email. Show "asked for other times"
and accepted offers on their Home. 6. After preferences go to the matches. After the work-email check go to "Post a role". Say how
long the company review takes, and tell staff at once. 7. A sent pitch is a receipt: read only, badge "Sent", no forms. 8. Offer preparation where an interview exists; elsewhere it is one item in a menu. 9. Show pay on a job ("Pay not stated" if so), reasons that tell jobs apart, and the age of an
old posting, which also ranks lower. 10. Hide insider sessions while payments are pretend.

**Design system**: exact values are in `src/styles/tokens.css`. One solid button in a view, always
the next step. Marigold means the brand or "needs you", nothing else. Page titles sit on the
ground, not in a card. Three breakpoints: 1200, 960, 640. Computer controls are 40 high, phone 44.

| Frame           | Columns          | Screens                             |
| --------------- | ---------------- | ----------------------------------- |
| Three columns   | 224 / rest / 300 | Home, hiring home                   |
| List and detail | 400 / rest       | Jobs, messages, a role's applicants |
| Main and rail   | rest / 324       | One job, resume, applicant, network |
| Workspace       | rest / 360       | Pitch                               |
| Reading         | 208 / 680 / 192  | Interview preparation               |
| Single          | 680              | Forms and settings                  |
| Table           | full             | Applications                        |

## Wrong on the website, to correct before it goes live

- Insider sessions are "paid after": they are charged at booking (decision 201).
- "Finds who is hiring": not until the email finder is real.
- "Identity and employer verified": only a work email is checked.

## Open for the founder

- The founder and investor roles would sell passes, not subscriptions: about ₹999 for 30 days and
  ₹299 for one interview's preparation. These prices rest on assumptions, not on sales.
- They would prove replies with 30 real candidates before building more. The full redesign and the
  Resume section go on because the founder asked for them.
