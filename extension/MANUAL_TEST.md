# Manual test: the notetaker on a real call

**Status: never run against a real call.** Automated tests cover everything except real tab audio, because Chrome only allows tab capture after a real click on the toolbar button, which test automation cannot make. Until someone runs this script, "records the other side of a Meet, Zoom or Teams call" is unproven.

Allow about 45 minutes. You need Chrome 116 or later (repeat sections 2 to 4 in Edge if you can), headphones, and a second person or a second device to be "the interviewer".

## 0. Set up

There is no real server yet, so use the test stand-in:

1. In `extension/`: `npm install`, then `npm run mock` in one terminal. It prints an address (`http://127.0.0.1:3987`) and a pairing code, and logs each chunk it receives. It keeps received audio in `extension/manual-audio/` so you can listen to it; delete that folder when you finish.
2. In another terminal: `ROLISH_ORIGIN=http://127.0.0.1:3987 npm run build`.
3. Chrome: open `chrome://extensions`, turn on "Developer mode", "Load unpacked", choose `extension/dist`. Pin the Rolish icon to the toolbar.

Once the server phase is done, repeat with the real app (`ROLISH_ORIGIN=http://localhost:3100`) and real pairing from `/notetaker/connect`.

## 1. Connect

| Step                           | Expect                                          |
| ------------------------------ | ----------------------------------------------- |
| Click the Rolish icon          | "Connect to Rolish". No password field anywhere |
| Type a wrong code              | Plain error; nothing else happens               |
| Type the code the mock printed | "Ready when you are", "Connected as Asha"       |

## 2. Google Meet (repeat for 3. Zoom web client and 4. Teams web)

Start a call in a browser tab (`meet.google.com`; for Zoom choose "Join from your browser"; for Teams use `teams.microsoft.com` or `teams.live.com`). Have the other person join and keep talking.

| #   | Step                                                                                                 | Expect                                                                                                                    | Meet | Zoom | Teams |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---- | ---- | ----- |
| a   | Open the tab, do nothing                                                                             | No badge, no banner, nothing in the mock log                                                                              |      |      |       |
| b   | Click the Rolish icon, "Take notes on this call"                                                     | Consent step. "Start notes" is greyed out                                                                                 |      |      |       |
| c   | Press "Copy this line", paste in the meeting chat                                                    | The agreed line is pasted by you. Rolish posted nothing itself                                                            |      |      |       |
| d   | First time only: "Allow the microphone"                                                              | A tab opens; Chrome asks once; then the popup no longer asks                                                              |      |      |       |
| e   | Tick "I have told the other participants", "Start notes"                                             | Red "REC" badge; a dark pill "Rolish is taking notes" at the top of the call tab; **you can still hear the other person** |      |      |       |
| f   | Talk for two minutes, both sides                                                                     | Mock log shows `tab` and `mic` chunks arriving about every 30 s                                                           |      |      |       |
| g   | Switch to another tab and back                                                                       | Still recording; the pill is only on the call tab                                                                         |      |      |       |
| h   | Press "Pause" on the pill, talk, press "Resume"                                                      | Badge shows "II" while paused; nothing said while paused is in the audio                                                  |      |      |       |
| i   | Wait 2 minutes without touching the extension (Chrome puts the worker to sleep), then open the popup | Still "Taking notes", clock still right, chunks kept arriving                                                             |      |      |       |
| j   | Turn Wi-Fi off for a minute, then on                                                                 | Chunks stop, then catch up in order; none missing                                                                         |      |      |       |
| k   | Press "Stop"                                                                                         | Pill and badge go; popup says "Done"; mock log shows `finish` with `processing`                                           |      |      |       |
| l   | Listen to the files in `manual-audio/`                                                               | `tab` files hold only the other person; `mic` files hold only you (with headphones). Each file plays by itself            |      |      |       |
| m   | `chrome://extensions` → Rolish → "service worker" → Application → IndexedDB                          | `rolish-notetaker` holds no chunks                                                                                        |      |      |       |

## 5. My voice only

| Step                                                 | Expect                                                    |
| ---------------------------------------------------- | --------------------------------------------------------- |
| Start with "My voice only", without ticking anything | Starts. Only `mic` chunks in the mock log; no `tab` files |
| Listen                                               | The other person is not in the recording (use headphones) |

## 6. Employer that says no

The mock lists "Northwind Looms" as forbidding notetakers.

| Step                                                 | Expect                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Choose "Northwind Looms, Growth Lead"                | Red notice; "Start notes" greyed out until the extra box is ticked                                             |
| Stop the mock, reopen the popup, choose an interview | Neutral "could not check" note; you can still start (start will then fail politely because the server is down) |

## 7. Things going wrong

| Step                                                       | Expect                                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| While recording, close the call tab                        | Recording stops; "Sending the last pieces", then "Done"                                       |
| While recording, navigate the call tab to another site     | Recording pauses itself; popup explains; "Resume" works after reopening the popup on that tab |
| While recording, quit Chrome; reopen it and click the icon | "Sending the last pieces", then "Done"; mock shows `finish` with reason `interrupted`         |
| While recording, "Delete this recording" → "Delete"        | Mock shows the session deleted; IndexedDB empty; popup back to "Ready when you are"           |
| "Disconnect"                                               | Popup back to "Connect to Rolish"; the old token no longer works                              |
| Without headphones, on laptop speakers                     | Note how much of the other person leaks into the `mic` files (known limit: echo)              |

## 8. What to send back

For each of Meet, Zoom and Teams: pass or fail per row, Chrome version, operating system, and anything odd (for example the pill covering a button in the call). If row e fails with "The recording could not start", that is the open question about calling `tabCapture.getMediaStreamId` from the service worker: note it, because the fix (asking for the stream id in the popup instead) is small.
