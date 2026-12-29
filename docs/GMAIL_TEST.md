# Try Connect Gmail for real

About 15 minutes, on this computer. Until you do this, Rolish has only ever talked to a stand-in for Google, never to Google itself. The test sends one real email, to an address you own.

## 1. Check the Google project

In the Google Cloud console, project `rolish-518919`:

- **Gmail API** is switched on (APIs & Services, Library, "Gmail API").
- The app's publishing status is **Testing**, and the Gmail account you will connect is listed under **Test users**.
- The web client's redirect address is exactly `http://localhost:3100/api/gmail/callback`.

## 2. Settings

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are already in the root `.env`. Do not paste them anywhere else.

Add these lines to `app/.env.local` (create the file if it is not there):

```
MAIL_ADAPTER=gmail
LLM_ADAPTER=claude
WEB_RESEARCH_ADAPTER=off
```

The first turns Gmail on. The second lets Rolish draft a pitch. The third keeps it from reading company websites, which this test does not need. Leave `APP_URL` unset. No encryption key is needed on this computer: one is made from the development secret.

## 3. Start

```sh
cd app
npm run db:migrate
npm run dev        # leave running
npm run worker     # in a second terminal, leave running: it does the sending
```

If either prints a list of settings that are wrong, fix those first. Restart both after changing a setting.

Open **http://localhost:3100** and not `127.0.0.1:3100`. Google sends you back to `localhost`, and the browser treats the two as different sites.

## 4. Connect

1. Sign in as a candidate. The sign-in code is at http://localhost:3100/dev/mailbox, as before.
2. Open **Preferences**. The first card is "Your mailbox". If you do not see it, save your preferences once.
3. Read the panel and press **Connect Gmail**.
4. At Google, choose the test account. Google's wording may differ a little from this:
   - "Google hasn't verified this app". This is expected for a project in testing. Press **Continue**.
   - A page listing what Rolish may do. **Tick both boxes**: sending email, and viewing your email messages. Press **Continue**.
5. You come back to Preferences. The card shows the address and "Your Gmail is connected."

## 5. Send one real email, to yourself

1. Start a pitch for any role and wait for the draft.
2. **Before approving, look at "Who it goes to".** Rolish may have added a real careers inbox from the company's website. Press **Remove** on every person and inbox there.
3. Add one person: any name, and an address **you own**. A different account from the connected one makes the reply easier to try.
4. Press **Send to ...**. In the sheet, check that **To** is your own address and that there is **no Copy** line.
5. Check that **From** is your connected address, and press **Send now**. It should say "Sent" within a minute.
6. Look in the Sent folder of the connected account and in the inbox you wrote to. The link in the email opens only on this computer.

## 6. Reply, then disconnect

1. Reply to the email from the other account.
2. The reply shows in **Messages**, and the tracker says "Heard back". New replies are looked for every few minutes, while the worker runs.
3. In Preferences press **Disconnect** and agree. The reply's text goes from Messages and the tracker still says "Heard back".
4. At https://myaccount.google.com/connections Rolish should no longer be listed.

## What else you may see

| You see | Why |
|---|---|
| "Error 400: redirect_uri_mismatch" at Google | The redirect address in the console is not exactly the one above. |
| "Access blocked", or "has not completed the Google verification process" | The account is not in the list of test users. |
| "the box for … was not ticked" | One permission was left out. Connect again and tick both. |
| "a problem in how Rolish is set up with Google" | The client id or secret is wrong, or the Gmail API is not switched on. |
| "Reconnect your Gmail" after a week | Google ends every connection after 7 days while the project is in testing. |
| "Did this email go?" | Gmail's answer to a send was lost. Look in Sent and choose. |

## Done for real on 27 December 2026

- Connected the test account, approved one pitch and sent it to one address we own. It arrived in the **inbox**, with the case study and resume attached, a minute after Send. Opening its page was counted.
- Gmail does **not** keep our Message-ID: the one it stores ends in `@mail.gmail.com`. Replies are read by thread, so they are not affected. Finding a send after a lost answer was: fixed (decision 515).
- Gmail cut the plain text into short lines. Fixed (decision 514). The new layout has not been sent through Gmail yet.
- 29 December 2026: a real reply came in, was sorted, and moved the application to "Heard back". It showed the whole quoted email under the answer: fixed, the earlier email is now folded away and is not given to the AI. Read with one single check, not by the worker's own timer.
- Still to see: the worker finding a reply by itself, and Disconnect.

## Please note down

- Whether each step went as described, with a screenshot of anything that did not. Hide the address bar if it shows `code=`.
- Whether the email arrived in the inbox or in spam.
- In Gmail, "Show original" on the sent email: does the Message-ID end in `@mail.rolish.in`?

To go back to the development mailbox, remove `MAIL_ADAPTER=gmail` and restart both programs.
