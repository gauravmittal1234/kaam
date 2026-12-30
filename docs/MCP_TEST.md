# Trying Rolish from your own AI

A short guide for trying "Connect your AI" on this Mac with Claude Code. About ten minutes.

Nobody has connected a real assistant yet. What has been tested is the official MCP client library, driven by a script. This guide is the first real try, so please note anything that looks different.

## Before you start

1. In a terminal, go to the `app` folder of the project.
2. Run `npm install`, then `npm run db:migrate`. This phase adds six tables.
3. Start the app with `npm run dev`. In a second terminal start `npm run worker`. The worker writes the pitches.
4. Open http://localhost:3100 and sign in as a candidate. The code is at http://localhost:3100/dev/mailbox.
5. The account needs a profile and matches, or there is little to read.

Use `localhost`, not `127.0.0.1`: Rolish refuses other names for this computer on purpose.

## Connect Claude Code

1. In Rolish, press the plug icon at the top right, next to your name. That is "Connect your AI".
2. Run this in a terminal:

   ```
   claude mcp add --transport http rolish http://localhost:3100/mcp
   ```

3. Start Claude Code, type `/mcp`, choose `rolish` and sign in.
4. Your browser opens a Rolish page. Read what it asks for and press Approve.
5. Go back to Claude Code. It should say that rolish is connected.

Claude Code may introduce itself with a page on claude.ai. Rolish then reads that page, so the Mac needs the internet. If it registers itself instead, the page says "Rolish has not checked this name". Both are fine.

## Things to ask

- "Which of my Rolish matches fit me best, and why?"
- "Start a pitch on Rolish for the best one and give me the link."
- "Which follow-ups are due on Rolish?"
- "Send my pitch." It should tell you that it cannot, and that you do this in Rolish.

## What to check

- The pitch it started is in Rolish, waiting for you. Nothing was sent.
- A reply or follow-up it wrote says "Drafted by your assistant", and still needs your approval.
- "Connect your AI" lists what it did, without the content.
- Press Remove there, then ask Claude Code something again. It must fail until you connect again.

To clean up afterwards: `claude mcp remove rolish`.

## Have it write a pitch: ten lines, by copy and paste

1. In Rolish, open a job you like, press "Start pitch", choose "My own AI", then "Get it ready for my AI".
2. When it says "Ready for your AI to write", press "Copy the brief".
3. Open a new chat on claude.ai, paste the brief and send it.
4. Copy the whole answer, paste it into the box in Rolish and press "Check it and make my draft".
5. If it lists things to fix, press "Copy what to fix", paste that in the same chat, and bring the new answer back.
6. Note how many sentences were refused the first time, and which ones were true all the same.
7. Read the email, the case study and the resume. Note what you would not send.
8. Do lines 1 to 5 again with another job, in a new chat on chatgpt.com.
9. Note the same for ChatGPT, and which of the two you would send.
10. Send both notes to us. Nothing goes to a company unless you press send.

## Codex

This also runs on your computer, so it can be tried now:

```
codex mcp add rolish --url http://localhost:3100/mcp
codex mcp login rolish
```

## What cannot be tried yet

These run on their makers' servers and cannot reach this Mac. They need Rolish on a public https address, such as rolish.in, with `APP_URL` set to it:

- **Claude on the web and in the desktop app.** Works on every plan by their documentation. The Free plan allows one custom connector. On Team and Enterprise an owner adds it.
- **ChatGPT.** Their documentation describes it for Business, Enterprise and Edu. We could not confirm it for Free, Go, Plus or Pro.

## If something goes wrong

| What you see | What to do |
|---|---|
| "This request came from another site" (403) | Use `http://localhost:3100/mcp` exactly. |
| "Switched off for now" (503) | `MCP_ENABLED` is `0` in `.env`. Clear it and restart the app. |
| "Rolish does not know the app" | Remove rolish from the assistant and add it again. |
| It asks you to sign in again | Normal after 30 days without use, or after you pressed Remove. |
