# Drafts written by the candidate's own AI

30 December 2026. The founder asked how a candidate can have their documents written by their own AI
instead of Rolish's Claude API, so that a draft costs us nothing. The provider pages below were read
in December 2026. Plans and menus change: read them again before promising anything new.

## The answer

Build two ways, side by side, that end in the same place:

- **(a) Connected.** The person's assistant reads a writing brief from Rolish through the connection
  we already have, writes, and saves the draft back.
- **(c) Copy and paste.** The person copies the same brief into any chat and pastes the answer back.
  It works with every AI, on every plan, at no cost. It is the way for most people in India today,
  because ChatGPT's and Gemini's connections are not open to ordinary personal plans here.

Do not build (b), the person's own API key, now. Keep (d) in sight.

## The ways compared

| | What works today | Cost to the person | Cost to us | Provider's terms | Quality | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| (a) Assistant connected to Rolish | [Claude, every plan; Free allows one custom connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), also in its phone app once added. [Claude Code](https://code.claude.com/docs/en/mcp). [Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). [ChatGPT on the web: Business, Enterprise and Edu](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt); not confirmed for Free, Go, Plus or Pro. [Gemini: only personal accounts in the US](https://support.google.com/gemini/answer/17209137), so not India | Their usual plan | No AI cost | The feature is made for this. The person's own app does the work | As good as their model; the assistant can repair what fails | Medium. Built |
| (b) Their own API key on our server | Any provider with keys. Needs an account with paid credit, apart from a chat plan | Pay per use | No AI cost, but key safety and support | Allowed for API keys; never for a chat plan's sign-in | Same as today | Medium, with lasting risk. Not built |
| (c) Copy the brief, paste the answer | Every chat, every plan, also on a phone | Nothing extra | No AI cost | Nothing is automated | Depends on the model; more is refused on small ones | Medium. Built |
| (d) Sign in and use their plan or account | See below | Their plan or credit | None | Not open to us today | Same as today | Unknown |

### What the terms say about (d)

- **Claude plans: not allowed.** Anthropic "does not permit third-party developers to offer Claude.ai
  login into their own applications" or to send requests through a person's plan on their behalf
  ([source](https://code.claude.com/docs/en/legal-and-compliance)).
- **Claude, billed to the person's own account:** real, called
  [Linked billing](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing), in
  beta. It needs an organisation that pays Anthropic for API use directly. A person with only a Claude
  subscription cannot link. So it fits companies, not job seekers. Look again for hiring teams.
- **ChatGPT plans:** ["Sign in with ChatGPT"](https://learn.chatgpt.com/docs/sign-in-with-chatgpt.md)
  can lend a plan's allowance to an app, but [its terms](https://openai.com/policies/sign-in-with-chatgpt-terms/)
  ask that requests start from the person's own machine or a runtime only they control, and access is
  [by application](https://developers.openai.com/siwc/request-client-id.md). Our server does not
  qualify. Our browser extension or a phone app might, one day.

## How it is checked without our AI

Today two AI passes list the claims and judge whether each quote supports its claim. That costs money,
so it is not done here. The person's AI must send the quote for every sentence that states a fact, and
code checks:

1. The quote is there, word for word, in a source Rolish holds.
2. Anything about the candidate rests on their confirmed profile only, a resume line on its own job.
3. Every figure in the sentence is in the quoted line, and so is every employer it names.
4. Strong words such as "led", "won" or "doubled" must be in the quoted line too.
5. The sentence and the quote share enough words to be about the same thing.
6. A sentence that states a fact by our rules and has no quote is refused.
7. The resume guard, the shape, the lengths and the no-job rules are the same as today.

What this cannot do: judge meaning. The review screen says so, in plain words. A fact the person's AI
found on the web is kept with its link and marked "not checked", because Rolish did not read that page.

If anything is refused, nothing goes into the pitch. The draft and the list of what to fix are kept, so
the AI can repair single sentences, and the person can also leave the refused sentences out.

## Money

From `modules/plans/plans.ts`, estimates at ₹100 to the dollar: a pitch costs us up to **$0.35 (₹35)**.
With the person's own AI it costs **₹0** in AI. We still read the company's website, which is free, and
may look for people to write to, which has its own monthly limit.

Does such a pitch use up one of the person's pitches? It is a setting, `OWN_AI_PITCHES_COUNT`, and the
founder chooses before plans open:

| Value | Without a pass | With a pass | For and against |
| --- | --- | --- | --- |
| `never` | Not counted | Not counted | Helps people who cannot pay. Gives those who use AI most no reason to buy |
| `without_pass` (now) | Counts as one of the 5 free ones | Not counted | A clear reason to buy, at no AI cost to us. Free people get no more than today |
| `always` | Counts | Counts | Simplest to explain. The person does the work and gains nothing |

The fair-use limits stay in each case: 10 pitches a day in all, 40 saves a day, and the call limits of the
connection. A pitch is counted once, whoever writes it in the end. People who joined before plans open
have no monthly limit, so nothing changes for them. The rule stands in one place, `countsAgainstPlan` in
`modules/pitch/own/writer.ts`, and the plan pages, the limit note, "Connect your AI" and the first step of
a pitch all say what the setting says. A pass used only for such pitches still counts as unused, so it can
be refunded in full within 7 days.

## What else can be written this way

| Writing | Now |
| --- | --- |
| Case study, cover email, tailored resume | Both ways, with the rule checks |
| Follow-ups and replies | A connected assistant saves the draft; or copy a brief and paste the answer. These are not checked against the profile, and say so. With "My own AI" chosen, Rolish no longer drafts due follow-ups by itself |
| Interview prep notes | Copy a brief and read the answer in that chat. It is not saved in Rolish |
| Resume review and wording | Done by rules already. No AI cost, so nothing to move |

**Stays on Rolish:** the interview preparation pack (five linked parts and sums that code must check),
practice feedback, LinkedIn rewrites, reading a resume into a profile, match reasons, voice and
recordings, the page for one job, other-ways-in notes, negotiation wording, sorting replies.

## Security

- What comes from an assistant or a paste is untrusted: size limits, zod, plain text only, never HTML,
  never given to our own AI as instructions.
- The brief holds the confirmed profile without the name, the job post and public company text. No email
  address or phone number, no pay, no notes, no messages from others.
- Text by outsiders is marked as such in the brief. An assistant may still be fooled by a bad page. What
  protects the person: it can only save a draft, the rules check it, and only the person can send.
- A tool reaches only its own person's pitch. No tool approves or sends; `no-sending.test.ts` holds.
- The person's AI company sees what is in the brief. The screens say so before the copy.

## The design for (b), if the founder wants it later

- **Why not now:** few job seekers here have an API account; a leaked key spends their money; and every
  question about their bill comes to us. (a) and (c) give the same saving with nothing to guard.
- **Keep:** one row per person: provider, last four characters, the key sealed with AES-256-GCM using a
  key-encryption key that is not in the database, a new nonce each time, and the person's id as bound data.
- **Show:** never again after saving. Only the provider, the last four characters and "last used".
- **Use:** only in the worker, only for that person's own pitch drafts, only to a fixed list of provider
  addresses. Never in an error, a log, the browser, a backup export or the staff desk.
- **Limits:** a daily cap we enforce, and advice to set one at the provider too. Stop at the first refusal.
- **Remove:** one press deletes the row at once; closing the account does too. Tell them to revoke it at
  the provider.
- **Before building:** a new logging rule with a test, a key rotation plan, and a written answer for
  "somebody used my key".

## Not proven yet

Tried with scripted clients and pasted text only. Before it is announced: one real pitch each through
Claude on a free plan, Codex, and a free ChatGPT and Gemini chat by copy and paste, on a public https
address. Count how many sentences are refused each time, and tune the rules on that.
