# First try on Naukri

**Nobody has done this on the real Naukri yet.** About 20 minutes, in Chrome on your computer. Rolish on app.rolish.in must already have this version.

Naukri could limit or close an account that uses tools like this one. **Only steps 7 and 9 send something to a real employer.** Before step 7 you can stop at any time, and nobody has received anything.

| #   | Do this                                                                                                                                                                                                                                                     | You should see                                                                                                                                                                      | Sent to an employer |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | **Load it.** In the `extension` folder run `npm ci` and then `npm run build:panel:live`. In Chrome open `chrome://extensions`, turn on "Developer mode", press "Load unpacked" and choose the folder `extension/dist-panel-live`                            | A card named "Rolish: save and follow jobs"                                                                                                                                         | Nothing             |
| 2   | **Connect it.** On app.rolish.in open "Connect Chrome" and get a code. Press the Rolish icon beside the address bar and type the code                                                                                                                       | "Connected as" and your name                                                                                                                                                        | Nothing             |
| 3   | Sign in to Naukri. **Download the resume you have there now and keep it.** In Rolish open "Job sites", "Naukri". Choose "Update my Naukri resume before each application", then "The file I use on Naukri now", and give it that file. Press "Allow"        | Naukri says "On"                                                                                                                                                                    | Nothing             |
| 4   | In the panel open "Apply". If Naukri has the button "Allow in Chrome", press it and say yes                                                                                                                                                                 | "Naukri: Ready. You send the first one."                                                                                                                                            | Nothing             |
| 5   | **The resume alone.** In Rolish, at Naukri, press "Update my Naukri resume now". Go back to the panel                                                                                                                                                       | Your Naukri profile opens by itself. The sign at the top says "Rolish is updating your resume here", then "Your resume is updated". The profile shows the new file and today's date | Nothing             |
| 6   | In Rolish press "Put my usual one back". Go back to the panel                                                                                                                                                                                               | The profile opens again. "Your usual resume is back". Look at the file name: is it yours? **If not, put your own file there by hand and stop here**                                 | Nothing             |
| 7   | **One application.** In Rolish get one Naukri job ready that you really want, with "Apply" and not "Apply on company site". Press "Apply for me". Wait until the sign on the job page says "Press Apply yourself, Rolish does the rest". Then press "Apply" | First the profile gets the resume for this job, then the job opens. After your press Rolish answers what it knows, and you answer the rest. Then "Applied"                          | **Yes, one**        |
| 8   | Wait a minute. Then look at your Naukri profile, and at this job under your applications on Naukri                                                                                                                                                          | Your usual resume is back. The job is there once. **Which resume does Naukri show for it: the one for the job, or your usual one?** Write it down                                   | Nothing             |
| 9   | **The second one.** Do the same with another job that you really want. Press nothing this time                                                                                                                                                              | The same, but Rolish presses "Apply" by itself, once. "Applied"                                                                                                                     | **Yes, one**        |
| 10  | Look at your Naukri profile a last time. To stop using it: "Turn off" at Naukri in Rolish                                                                                                                                                                   | Your usual resume, with today's date. The panel says "Your usual resume is back on Naukri."                                                                                         | Nothing             |

**If it stops anywhere,** that is what it should do when a page is not as expected. Do not press "Apply" again before you have looked under your applications on Naukri. Send us:

1. the text from the button "Copy form details" in the panel, if it is there. It holds the words and names of the form, nothing you typed
2. a picture of the Naukri page and one of the panel
3. the number of the step

"Stop" is on the page and in the panel all the time. If Naukri asks for a sign-in, a code or a check, do that yourself and press "Go on" in the panel.

# Try the notetaker on a real call

**Nobody has done this yet.** Tests have run the whole path with computer voices in a test browser. They cannot click the toolbar button or join a Meet, Zoom or Teams call. That is what this script is for.

Allow about 45 minutes. You need Chrome 116 or later, headphones, and a second person or a second device to be "the interviewer". Tell them it is a test. What they say is sent to Google to be written down.

## 0. Set up

**Turn the AI on.** In `app/.env.local` there must be this line (create the file if needed):

```
LLM_ADAPTER=gemini
```

The key is read from the `.env` file in the main folder. Without this line nothing can be written down, and every piece shows as a gap.

**Start Rolish.** Open two terminals in the `app` folder:

| Terminal | Type                                     | Leave it running               |
| -------- | ---------------------------------------- | ------------------------------ |
| 1        | `npm run db:migrate`, then `npm run dev` | Yes                            |
| 2        | `npm run worker`                         | Yes. This one writes the notes |

**Build the extension.** In a third terminal, in the `extension` folder: `npm install`, then `npm run build`.

**Load it in Chrome.**

1. Open `chrome://extensions` and turn on "Developer mode" (top right).
2. Press "Load unpacked" and choose the `extension/dist` folder.
3. Click the puzzle icon in the toolbar and pin Rolish.

If you build again later, press the round arrow on the Rolish card in `chrome://extensions`.

## 1. Connect

Use Chrome itself for this, not another browser.

| Step                                                                                                    | Expect                                                               |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Open http://localhost:3100 and sign in as a candidate. The code is at http://localhost:3100/dev/mailbox | Your home screen                                                     |
| Go to Tracker, "Interview notes", "Set it up"                                                           | "Connect a browser" with the setup steps                             |
| Click the Rolish icon in the toolbar                                                                    | "Connect to Rolish". No password field anywhere                      |
| Type a wrong code                                                                                       | A plain error. Nothing else happens                                  |
| Press "Get a code" on the page and type that code into the extension                                    | The extension says "Ready when you are". The page lists this browser |

## 2. Google Meet (then the same for 3. Zoom and 4. Teams)

Start a call in a browser tab: `meet.google.com`; for Zoom choose "Join from your browser"; for Teams use `teams.microsoft.com`. The other person joins and keeps talking. **Wear headphones.**

| #   | Step                                                                                        | Expect                                                                                                                                                                 | Meet | Zoom | Teams |
| --- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---- | ----- |
| a   | Open the call, do nothing                                                                   | No badge, no sign on the page                                                                                                                                          |      |      |       |
| b   | Click the Rolish icon, "Take notes on this call"                                            | "Before you start". "Start notes" is grey                                                                                                                              |      |      |       |
| b2  | Leave that step open, click another tab, open the Rolish window there                       | "Ready when you are". Nothing is ticked. Go back to the call tab and begin again. This is the one that matters most: it must never record a tab you did not confirm on |      |      |       |
| c   | Press "Copy this line" and paste it in the meeting chat                                     | You pasted it. Rolish posted nothing itself                                                                                                                            |      |      |       |
| d   | First time only: "Allow the microphone"                                                     | A tab opens and Chrome asks once                                                                                                                                       |      |      |       |
| e   | Tick "I have told the other participants", press "Start notes"                              | Red "REC" badge, and "Rolish is taking notes" at the top of the call. **You still hear the other person**                                                              |      |      |       |
| f   | Talk for two minutes, both of you. Ask one clear question each, and say a name and a number | Still recording                                                                                                                                                        |      |      |       |
| g   | Switch to another tab and back                                                              | Still recording. The sign is only on the call tab                                                                                                                      |      |      |       |
| h   | Press "Pause" on the sign, say "pineapple", press "Resume"                                  | The badge shows "II" while paused                                                                                                                                      |      |      |       |
| i   | Do not touch the extension for two minutes, then open it                                    | Still "Taking notes", and the clock is right                                                                                                                           |      |      |       |
| j   | Turn Wi-Fi off for a minute, then on, if the call survives it                               | It catches up by itself                                                                                                                                                |      |      |       |
| k   | Press "Stop"                                                                                | The sign and badge go. The extension says "Done"                                                                                                                       |      |      |       |
| l   | Open Tracker, "Interview notes". Reload after a minute or two                               | The recording says "Ready"                                                                                                                                             |      |      |       |
| m   | Open it and read the transcript                                                             | Your words are under "You", theirs under "Others". "Pineapple" is not there. Words in a grey "Not certain" line may be there; tell us if someone really said them      |      |      |       |
| n   | Read the notes                                                                              | Each one shows the words it rests on. Click the time: it jumps to them                                                                                                 |      |      |       |
| o   | Look at "About this recording"                                                              | Audio: "Deleted"                                                                                                                                                       |      |      |       |

## 5. My voice only

| Step                                                     | Expect                                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Choose "My voice only" and tick nothing                  | "Start notes" stays grey. It says a microphone without headphones can pick up the others |
| Put headphones on, tick "I am wearing headphones", start | It starts                                                                                |
| Stop, and read the transcript                            | Only "You". Nothing the other person said (with headphones)                              |

## 6. Linked to a role

This needs a role in your tracker, so a pitch that was sent. In development, pitches go to `/dev/mailbox`, not to real people.

| Step                                                                 | Expect                                |
| -------------------------------------------------------------------- | ------------------------------------- |
| In "Which interview is this?" choose the role, record a minute, stop | The notes carry the role's name       |
| Open that role in the tracker                                        | An "Interview notes" card with a link |
| Press "Copy the note" under the thank-you note                       | It is copied. Rolish sends nothing    |

The warning for employers that forbid notetakers shows only for a role at Thoughtworks, the one company on the list so far. Skip it if you have no such role.

## 7. When things go wrong

| Step                                                                                                            | Expect                                                                                                                |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| While recording, close the call tab                                                                             | "Sending the last pieces", then "Done"                                                                                |
| While recording, go to another site in the call tab                                                             | It pauses itself and says why                                                                                         |
| While recording, quit Chrome. Open it again and click the icon                                                  | It sends what was saved, then "Done"                                                                                  |
| While recording, "Delete this recording", "Delete"                                                              | Back to "Ready when you are". It is gone from Rolish too                                                              |
| On the notes page, "Delete this recording"                                                                      | It asks once, then it is gone                                                                                         |
| On "Connect a browser", remove this browser, then try to record                                                 | The extension asks for a code again                                                                                   |
| Remove this browser on "Connect a browser" while recording, then press "Delete this recording" in the extension | It says "not yet deleted at Rolish". Connect again with the same account: the message goes, and so does the recording |
| Put the computer to sleep for five minutes while recording, wake it, stop                                       | The rest arrives. The missing time shows as a pause or a gap                                                          |
| Once without headphones, on laptop speakers                                                                     | Note how much of the other person lands under "You"                                                                   |

To check that no sound stays on the computer: `chrome://extensions`, Rolish, "service worker", then Application, IndexedDB, `rolish-notetaker`. It should be empty after "Done".

## 8. What to send back

For Meet, Zoom and Teams: pass or fail for each row, your Chrome version and computer, and anything odd. Most useful of all:

- **Row e.** If it says "The recording could not start", Chrome refused the tab after the consent step. The fix is small: ask for the tab when the popup opens.
- **Row m.** Any sentence that nobody said, whether or not it is marked "Not certain", real words that are marked so, and any wrong name or number.
- Whether the sign covers a button in the call.

When you finish, delete your test recordings from "Interview notes".

# Try applying from the side panel

**Nobody has done this yet on a real site.** It sends real applications. Use only jobs you want, and your own account.

Build it with `npm run build:panel` in the `extension` folder, load `extension/dist-panel` in `chrome://extensions`, and connect it to Rolish. In Rolish, switch the site on under "Job sites", get a job ready and approve it.

## The shortest first try on LinkedIn

Naukri comes first: see the top of this page. LinkedIn forbids tools like this one and can restrict your account: leave this out if that is too much.

1. Sign in to LinkedIn in Chrome. Switch it on under "Job sites" in Rolish, and allow it in the panel.
2. In Rolish approve one LinkedIn job that has "Easy Apply".
3. The window is filled in step by step. Read every step. Is the resume the one from Rolish?
4. When the sign says "Check it, then press send yourself", press "Submit application".
5. If it stops anywhere: "Copy form details", and send us that text with a picture of the page and one of the panel.

## 1. Before anything is sent

| Step                                                                     | Expect                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Open the panel, "Apply", with no site on                                 | "Choose sites in Rolish", and a button that opens them                         |
| Switch a site on in Rolish, after its rules, and come back to the panel  | One line for that site. The panel has no switch                                |
| It says "Chrome has not allowed it yet": press "Allow in Chrome"         | Chrome asks about that site only. Say no: nothing starts. Say yes: "Ready"     |
| Press "Pause everything"                                                 | "Paused. Nothing starts by itself." until you press "Go on"                    |
| Approve a job on that site, and press "Stop" while the form is filled in | The page says "Stopped". Nothing was sent. Read the form: is everything right? |

## 2. Company career pages: Greenhouse, Lever and Ashby, one job each

| Step                                  | Expect                                                                                         |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Approve a job again and press "Go on" | A tab opens by itself, within five minutes at most                                             |
| Watch it                              | Name, email, phone, place and resume are yours. A question you never answered is not filled in |
| If the form asks something new        | It stops. The question is in the panel and in Rolish. Answer it there, and it is tried again   |
| If a check or a code comes            | The tab comes to the front. Do it yourself. It goes on by itself after that                    |
| When it is sent                       | The site's own confirmation, "Applied" in the panel, and one email from the company, not two   |

## 3. Naukri

Everything here is assumed from public scripts, so go slowly. Sign in to Naukri yourself in the same Chrome first.

| Step                               | Expect, if we assumed right                                                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A job with "Apply on company site" | It stops and says that the job is applied for on another site                                                                                             |
| A job with "Apply", signed out     | It stops and asks you to sign in                                                                                                                          |
| A job with "Apply", signed in      | The first time you press "Apply" yourself, as the sign says. Later Rolish does, once. Questions with a saved answer are answered in the chat on the right |
| A question without a saved answer  | It stops, and the chat stays open for you                                                                                                                 |
| At the end                         | "Applied". Check "My applies" on Naukri: it is there once                                                                                                 |

## 4. LinkedIn and Indeed

Both forbid tools like this one, and can restrict or close your account. Decide for yourself. Everything is assumed from public scripts. Sign in yourself first.

| Step                                            | Expect, if we assumed right                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The first job on LinkedIn                       | The window is filled in step by step. At the end: "Check it, then press send yourself". Nothing is sent before you do                 |
| The resume step                                 | The resume from Rolish is on top and chosen, with the company in its name                                                             |
| "Follow (company)" in the last step             | The tick is gone                                                                                                                      |
| The second job on LinkedIn                      | Rolish presses send itself                                                                                                            |
| A job on Indeed                                 | Each step is filled in. If a button waits for you, the sign says "Read this, then press the button yourself". Sending is always yours |
| A job that is applied for on the company's page | It goes there. It fills in the form if the page is Greenhouse, Lever or Ashby and "Company career pages" is on                        |

## 5. The other portals

Foundit, Shine, TimesJobs, Instahyre, Hirist, IIMJobs, Cutshort, Apna, Internshala, Wellfound, WorkIndia, Glassdoor: one job each, where you have an account.

| Step                             | Expect                                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A job opens                      | The sign says "Press Apply, Rolish helps you fill in". Nothing is filled in yet                                     |
| Press "Apply"                    | What Rolish is sure of is filled in. Is each one right? The rest has a dashed line                                  |
| Search box, job alerts           | Untouched                                                                                                           |
| Press "Next" and "Send" yourself | Rolish never does                                                                                                   |
| At the end                       | "Did it go through?" on the page and in the panel. "Yes" makes it "Applied, as you said". "Not yet" changes nothing |

On Instahyre one press on "Apply" may send at once, and the window may offer the next job or all similar ones: close it.

## 6. What to send back

If the panel shows "Copy form details", press it and paste what it copied. It holds the words and buttons of the form, and nothing you typed. For each site: pass or fail for each row, and a picture of the page where it stopped. If it says "The page is not what Rolish knows", the picture is what we need to fix it. If it says "Could not confirm", look on the site first: it may well have gone.
