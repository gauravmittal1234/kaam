# Test Rolish end to end

For the founder. About 45 minutes for steps 1 to 8. Nothing here sends a real email, costs a customer anything, or leaves this computer, except what the AI reads: that goes to Anthropic's Claude. Recorded calls go to Google.

Use made-up people where you can. If you upload your own resume, its text goes to Anthropic's Claude.

## Start it

Two terminals, both left running:

```sh
cd /Users/macbook/code/Project_Hiring/app && npm run dev
```

```sh
cd /Users/macbook/code/Project_Hiring/app && npm run worker
```

Open **http://localhost:3100** (not `127.0.0.1`). Pages are slow the first time each one opens, because this is the development build.

**Signing in:** type any email address. No email is sent: the 8-digit code is at http://localhost:3100/dev/mailbox. For two people at once (candidate and hiring), use a normal window for one and a private window for the other.

| Who                               | Address                                   |
| --------------------------------- | ----------------------------------------- |
| Candidate with a finished profile | `asha.sample@candidates.example`          |
| Hiring                            | `meera.demo@lanternlabs.example`          |
| Rolish staff                      | `desk@rolish.example`, then open `/staff` |
| New candidate or hiring user      | any address you like                      |

## 1. Join as a new candidate (5 minutes)

1. Sign in with a new address. Press **Set up your profile** and upload a PDF resume. Reading takes 15 to 30 seconds.
2. Check every line. Each one shows the words it came from. Confirm.
3. Set the roles, places and minimum pay you want. Your minimum is never shown to a hiring team.

**Look for:** anything read wrongly or left out.

## 2. Your resume (5 minutes)

1. Open **Resume**. Try the four formats and the colours, hide a line, and add a phone number.
2. Download the PDF and the Word file. Open both.
3. Press **Set it up** under **Web resume**, choose what to show, and publish. Open the link in a private window. Then press **Take it down**: the link must stop working.
4. If you have your LinkedIn data export, choose it on the resume upload screen instead of a PDF.

**Look for:** would you send this resume as it is? On the live site a web resume is a real public page, so use a made-up person, or take it down after.

## 3. Jobs (5 minutes)

Open **Jobs**. These are real open jobs read from about 39 companies' job boards. Companies marked "(fictional)" are samples.

**Look for:** are the first ten sensible for this person? Do the reasons make sense? Does **View original posting** open the real advert?

## 4. A pitch (10 minutes)

1. On **Senior Product Manager, Checkout** at Tidewater Pay (fictional), as Asha, press **Start pitch**. The first step shows who it goes to. Press **Write my pitch**. Drafting takes one to three minutes.
2. Read the email, the case study and the resume. Press the small numbers to see the evidence behind a claim.
3. Edit a sentence and add something untrue. It is marked "not checked", and a re-check says it is not backed. Put it back.
4. In step 1, **Who gets it**, press **Change** and then **Add someone** and give a made-up person at `tidewater.example`. Rolish then asks how big the company is, because that decides who is written to first.
5. Press **Send to ...**. A small sheet says exactly who gets it, what follows, and which files you have not opened. Nothing has gone yet: **Go back** leaves everything as it was. Press **Send now**: that one press approves these exact words and sends them. It goes to the pretend mailbox, never to a person. After that the pitch is locked exactly as it went out.

**Look for:** would you send this email in your own name? This is the most important question in the whole test.

## 5. A reply (5 minutes)

1. At `/dev/mailbox`, find the sent pitch and press the button to simulate a reply. Write what a recruiter might write.
2. Open **Messages**. The reply is there within a minute, sorted by AI.
3. Press **Draft with AI**, then approve and send.
4. Open **Applications**: the stage moved and the follow-ups were cancelled.
5. On **Home**, tap the four steps of **Your funnel**. Then press **See your plan**, move **Applications a week** and change the role type: the drawing and the estimate move, and both are kept when you reload.

## 5b. Prepare for an interview (5 minutes)

1. On Home, press **Prepare for an interview**. Give a real company with its website, the role, and paste the job description.
2. It takes about two minutes for a company nobody has looked up, and under one after that. You can leave the page.
3. Check three things in the result: a figure against its source, a question against your own resume, and one practice sum.
4. Limits: 5 packs a person in 24 hours, 10 new companies for everybody, and a share of the daily AI limit.

## 6. The hiring side (10 minutes)

Do this in a private window, **before** sending the pitch in step 4 if you want that pitch to appear here.

1. Sign in with a new address and choose **Hiring**.
2. Press **Check my work email** and use a made-up address at `tidewater.example`. The code is in `/dev/mailbox`.
3. You land on **Post a role**. Post one. Then open **Applicants** and the application a candidate sent. An emailed pitch appears here within about two minutes.
4. Propose interview times. As the candidate, accept one.
5. Make an offer. As the candidate, open it and use **Ask for more** to draft a counter.
6. **Not moving forward** asks once more before it closes the application.
7. A verified hiring user gets at most one email every three hours when new applications or replies wait. It holds counts and a link, no names. Here it goes to `/dev/mailbox`.

## 7. Network, groups and insiders (5 minutes)

- **Network:** upload a LinkedIn connections export if you have one. The page says how to ask LinkedIn for it; it can take up to two days.
- **Side panel for jobs** (Chrome on a computer):
  1. Open `/network/side-panel`. No page leads there until the panel is in the Chrome Web Store. It says how to add the panel to Chrome from `extension/dist-panel`. That folder is built for one address: `ROLISH_ORIGIN=https://app.rolish.in npm run build:panel` in `extension/` for the live server.
  2. Press the Rolish icon in the toolbar. The panel must open beside the page. Press **Get a code**, copy it, and paste it in the panel: it connects by itself.
  3. Open one job on Naukri, one on IIMJobs and one on LinkedIn, and press the icon on each. The title, company, city, experience and pay must be right. Press **Save this job**.
  4. Press the icon on a saved job again: it must say it is saved. Press **I applied** and give the day. It must show in Applications.
  5. Open a post on LinkedIn in which somebody says they are hiring, and press the icon. Check the job and the person, and save both. On the feed, select the words of the post first.
  6. Open the profile of a hiring manager, press the icon, add them to a job with a reminder, and copy the note.
  7. Go to another page: the panel must say that you are on another page, and read it only when you press.
  8. Look at **Today** and **Answers**, and download the resume.
- **Groups:** create one and post in it.
- **Insiders:** open one and book a session. Payments are pretend here. To pay on Razorpay's own page with a test card, no money moving, follow [PAYMENTS.md](PAYMENTS.md). On the live server payments are off, so nothing can be booked and the pages say so.

## 8. The staff desk (3 minutes)

1. Sign in as `desk@rolish.example` and open `/staff`: new companies, reports, the waitlist, and a log of everything staff do.
   On **Waitlist**, "Let people in" emails the next people in line that they can sign in, once each (to the pretend mailbox).
2. Under **Companies**, press **Take back…** and put a sample company on hold. Its hiring team then sees no applicants at all, and the candidate sees "On hold". Lift the hold, and it all comes back.
3. On a company that waits for review, press **Decline**. Its team is told by email that it was not accepted, without your reason, and its roles close.

## Leaving

Use an account you made for this, not Asha: it cannot be undone. Press the name at the top right, then **Send me a code**. The code is in `/dev/mailbox`. The page says what goes and what stays. Afterwards the same address can join again as someone new.

## 9. The website (3 minutes)

In a third terminal:

```sh
cd /Users/macbook/code/Project_Hiring/app && npm run site
```

Open http://localhost:3105. This is the private-testing website, as it is live: it has no form.

To try the waitlist form as well, put any made-up `COMPANY_LEGAL_NAME` and `PRIVACY_CONTACT_EMAIL` in `.env`, restart the app and run `npm run site` again. Then join the waitlist. The confirmation is in `/dev/mailbox`.

## Separate tests, each with its own guide

| Test                                                 | Time       | Guide                                         |
| ---------------------------------------------------- | ---------- | --------------------------------------------- |
| Real Gmail: one real email to an address you own     | 15 minutes | [GMAIL_TEST.md](GMAIL_TEST.md)                |
| Rolish from your own Claude Code                     | 10 minutes | [MCP_TEST.md](MCP_TEST.md)                    |
| Interview notes on a real call, with a second person | 45 minutes | [MANUAL_TEST.md](../extension/MANUAL_TEST.md) |

## What is not real yet

- **Email:** the pretend mailbox, until you do the Gmail test.
- **Payments:** pretend, or Razorpay's test mode. Real money is off.
- **Finding a hiring manager's address:** here you type it. On the live server the finder (Hunter) is on for invited testers, 20 look-ups a month.
- **LinkedIn and WhatsApp:** Rolish writes the message and opens the app. You press send there.
- **Not published:** the privacy, terms, refund and complaints pages. They are built only on your machine and no page links to them. With the website running, open http://localhost:3105/privacy.html, `terms.html`, `refunds.html` and `grievance.html`. What is still open in them is in `docs/LEGAL_NOTES.md`.

## When something is wrong

Write down the page address, what you pressed and what you expected. A screenshot helps. If a draft or a resume never finishes, check that the `npm run worker` terminal is still running.
