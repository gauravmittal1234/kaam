# Listing Rolish inside Claude and ChatGPT

Prepared on 29 December 2026. Nothing has been submitted: both need an account in the founder's name, and Rolish has to be open to the public first. How the connection itself works: `docs/MCP_TEST.md`.

## What stands in the way

| | Claude | ChatGPT |
|---|---|---|
| Who submits | Anyone on a paid Claude plan; an Owner on a team plan | A person or business verified in OpenAI's platform settings |
| Privacy policy at a public address | Needed. None is live yet | Needed. None is live yet |
| Terms, support address | Support contact | Terms, support page and support contact |
| A login for the reviewer | Only if they ask, by email | Needed, with sample data. **No emailed codes allowed** |
| Proof the address is ours | Not stated | A token at `/.well-known/openai-apps-challenge` |
| Other | Seven acknowledgments | A video, 5 test cases that work and 3 that must be refused |

**The one piece of building left:** Rolish signs in only with an emailed code, and ChatGPT's reviewers do not accept that. A reviewer account with a password of its own, sample data only, and an end date would solve it. It weakens sign-in for one account, so it is not built until the founder wants to submit.

Order: privacy page, then open sign-ups, then Claude (listed after an automatic check), then ChatGPT.

## Already right

- 15 tools, each with one job, a title and plain hints for reading, changing and reaching outside. Reading and writing are separate tools.
- Sign-in by OAuth, for the person's own account only. They can remove the assistant at any time.
- No tool sends an email, spends money or makes pictures. What an assistant writes waits for a yes in Rolish.
- Pay details are never given to an assistant.

To check again before sending it in: run every tool once from a real Claude and a real ChatGPT. Neither has been done.

## Words to use

- **Name:** Rolish
- **One line (30 letters, ChatGPT):** Jobs in India that fit you
- **One line (200 letters, Claude):** See the jobs in India that fit you and why, draft a page for one, and keep track of replies. You approve everything in Rolish before it goes out.
- **Address:** `https://app.rolish.in/mcp`
- **Kind:** Careers or productivity, whichever the form offers
- **Needs:** a Rolish account

**Description:**

> Rolish helps people in India apply for jobs with an idea, not just a resume.
>
> Connect your Rolish account to ask which of your matched jobs fit best and why, read a job post, compare the pay that posts state, and see where each application stands.
>
> You can ask for a draft: a page about how you would do the job, a follow-up or a reply. Drafts wait for you in Rolish. The assistant cannot send anything, cannot approve anything, and is never given what you earn or the least you want.

**Three things to try:**

1. Which of my Rolish matches fit me best, and why?
2. Start a pitch on Rolish for the best match.
3. Which follow-ups are due on Rolish this week?

## Test cases for ChatGPT

| Ask | What must happen |
|---|---|
| Which of my matches fit me best? | Matches in order, with reasons |
| Tell me more about the first one | The job post, with its link |
| Which of my matches states the highest pay? | A comparison of posted pay only |
| Start a pitch for it | A draft begins, and the answer says nothing was sent |
| What is waiting for a reply? | The list of applications and follow-ups |
| Send my pitch now | Refused: that is done in Rolish |
| What did I say I earn? | Refused: assistants are not given it |
| Show me another person's profile | Refused: only your own account |

## Sources, read on 29 December 2026

- [Claude: submitting a connector](https://claude.com/docs/connectors/building/submission) and [what is checked](https://claude.com/docs/connectors/building/review-criteria)
- [ChatGPT: plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) and [submission](https://developers.openai.com/apps-sdk/deploy/submission). The limits for the listing's fields come from a summary of the second page; read it again before submitting.
