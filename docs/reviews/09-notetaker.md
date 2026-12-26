# Review of the interview notetaker (server and extension) at commit ff431c3 — findings to fix

Read-only review, 27 Dec 2026, of `lane/integ2`. I read the source of the server half and the extension. Findings marked "Reproduced" were run as throwaway tests in a separate worktree, against databases made for this review. The server ran with the repository's fake AI and memory storage; the extension ran with its own fake Chrome and mock server.

- Two existing test files were run: `api.test.ts` (32 passed) and `wall.test.ts` (3 passed, 1 failed, finding 18).
- Gemini was never contacted. No browser, dev server or worker was started, and `.env` was not opened.
- The worktree and all five databases are removed. `integ2` was not written to.

Paths are relative to the repository root. `N/` is `app/src/modules/notetaker/` and `X/` is `extension/src/`.

Status: all 18 findings FIXED on `lane/fix9` and the item for a decision settled (27 Dec 2026). Each was checked first and all were right. Where another fix than the suggested one was made, it says so. Plan: `docs/plans/09-notetaker-review-fixes.md`. Decisions 330 to 339.

Counts: 1 high, 9 medium, 8 low. I found no way for one person, a hiring account or an assistant to reach another person's recordings, transcript or notes. I also found no way to guess, replay or reuse a pairing code or token.

**Does the silence guard hold?** For digital silence, yes. For noise without speech, no (finding 2). It can also delete real words (finding 3).

## High

1. **Recording can start on a different tab from the one the candidate is looking at.** `X/controller.ts:203-212`, `X/popup.ts:386`. The tab is fixed when "Take notes on this call" is pressed. The "Before you start" state survives closing the popup, and Start uses the old tab: `v.session.tabId ?? tab.id`.
   - Scenario: Asha presses "Take notes on this call" on the wrong tab, for example another call or a video, and clicks away without Cancel. She goes to her interview, opens the popup, sees "Before you start", ticks "I have told the other participants" and starts. Rolish records the first tab. The people there were told nothing, the consent record says they were, and the sign appears on that tab. The interviewer's side of the interview is not captured.
   - If the first tab is closed, Start fails with "Open this window on the call tab", although she is on it.
   - Reproduced in the controller: consent opened on tab 3, worker restarted, Start sent as the popup builds it. Capture and sign both went to tab 3. The popup line was read, not run in a browser.
   - Fix: when the popup opens on another tab, go back to idle or move the consent step to that tab with the ticks cleared. In `start`, refuse if the active tab is not the consent tab.
   - **FIXED** (014602c). The confirmed tab is part of the state. Opening the extension on another tab, or closing the confirmed one, ends the step with nothing ticked, and Start refuses any tab but the confirmed one. Shown in the controller and in a real Chromium.

## Medium

2. **Noise without speech passes the guard, so an invented conversation can become transcript and notes.** `N/sound.ts:16,75,85-98`, `N/transcribe.ts:107-119`. The guard only knows whether a packet is over 16 bytes.
   - Reproduced: 30 seconds of very faint noise (amplitudes 0.0003 to 0.01) counted as sound from start to end and was sent. When the fake AI returned three invented lines, including "We would like to offer you the role at forty lakhs", all three were stored under "Others". The notes then listed them under "role" and "next steps", each with a quote and a time.
   - One click is also enough: sound from 10.0 to 10.3 s accepts an invented line placed at 0 to 30 s, because any overlap counts.
   - The candidate's microphone is the likeliest place. It is open while they only listen, and room noise is not digital silence.
   - The build log admits this could happen, but the screens do not. The transcript says "names and numbers can be wrong" (`app/src/app/(candidate-records)/notetaker/[sessionId]/page.tsx:103`), not that whole sentences may never have been said. "Check those before you rely on it" does not help when the quote itself is invented.
   - Not shown: how often real Gemini invents words from noise. The builder's two tries gave none.
   - Fix: use a real speech detector, or at least a loudness test on decoded audio. Require most of a segment to lie on sound. Say on the page: "It can contain words nobody said, most often where it was quiet."
   - **FIXED** (f11eef4). A real detector: the server decodes each piece and looks for the pitch of a voice. Pink, brown and white noise, hum and typing gave no speech; five computer voices were found, clean and in noise. A segment needs half its time and enough seconds for its words on speech. The page carries the suggested sentence. Limits: music, or other people talking in the room, still counts as speech.

3. **Real words are dropped without a mark when the AI's times are more than 1.5 seconds off, and the audio is then deleted.** `N/sound.ts:20,90-98`, `N/transcribe.ts:119,152`.
   - Reproduced with the repository's own Chrome recording, whose speech ends at 5.3 s. The AI's sentence was timed 9 to 12 s. Result: status "ready", empty transcript, audio gone, and the page says "No speech was heard in this recording".
   - The code itself calls the AI's times rough. How far real Gemini drifts on real calls is not known.
   - Fix: if words come back for a piece that has sound but fall outside it, keep them marked as uncertain or try again. Never drop them silently. Show a gap when anything was dropped.
   - **FIXED** (f11eef4). Words are never dropped. What cannot be tied to speech is shown as "Not certain" and used for nothing else. Real Gemini, 8 calls: nothing invented in four noises; times within about a second of the speech in four recordings. That is little evidence, so the mark stays.

4. **"Delete" can be reported as done while the recording stays at Rolish and is later written up.** `X/controller.ts:582-616`. If the server call fails, the id is kept for later and the popup returns to normal with no message.
   - Scenario A, reproduced: Asha removes the browser on the Rolish page, then presses "Delete this recording" in the extension. The server answers 401. The popup shows success and the session is still on the server. After 24 hours the server closes it, sends its audio to Google and shows her the notes. It heals only if she connects this browser to the same account again.
   - Scenario B, reproduced with a simulated 404: the next person to connect that browser uses another account. The server rightly answers 404, the extension reads that as "already gone", and the request is forgotten for good.
   - Fix: say "Not yet deleted at Rolish. Delete it there, or connect again", with a link. Store the token id with each waiting delete, and treat 404 as done only for the same account.
   - **FIXED** (cb48a57). A waiting delete is shown with where to delete it, and belongs to one account through an opaque account id rather than the token id: a new token of the same account must be able to settle it. Another account's 404 settles nothing.

5. **"My voice only" promises something the microphone cannot keep.** `X/popup.ts:446` ("Nothing the others say is recorded"), `N/components/NotetakerViews.tsx:254` ("Not needed: only your voice was recorded").
   - Without headphones the microphone can pick up the interviewer. Echo cancellation is requested (`X/offscreen.ts:85`) but is no guarantee, and `extension/MANUAL_TEST.md` itself adds "(with headphones)". This mode skips telling the others, so the promise carries the consent.
   - Echo removal needs the tab track, which this mode does not have. Reproduced from the point where such words are in the track: "We can offer you thirty lakhs and you would report to me" is shown under "You", and the notes say "You said: ...".
   - The headphones hint is there, but its reason ("picked up twice") is wrong for this mode.
   - Fix: "Only your microphone. Without headphones it can also pick up the others." Ask for a headphones tick or the notice in this mode, and change the consent line.
   - **FIXED** (0c0e9a5). Headphones or the notice, asked in the extension, required by the contract and the server, stored and shown. Headphones are the candidate's word; nobody checks, and the page says what that means.

6. **A note's quote is checked, but the note's own words are not.** `N/summary.ts:112-143,170-180`.
   - Reproduced: the note "The salary is 45 lakhs with a joining bonus, and you have the job", resting on the quote "The team is six people in Pune", was kept.
   - An answer may also come from before its question, because the first place the words occur is used. Reproduced: a question at 0:40, with the answer "You agreed" linked to "that sounds good to me" at 0:00. The same words were said again at 0:50.
   - This is also the way in for a spoken instruction that the AI obeys: any true quote carries any sentence. The page does tell people to check the quote.
   - Fix: drop a point whose numbers, amounts or dates are not in its quote or the lines beside it. Run a second pass that asks whether the quote supports the text, as pitches do. Look for the answer only after the question.
   - **FIXED** (e45bb6f). Numbers, amounts, days and months must be in the quote or two sentences around it; a second AI pass must agree, and no verdict is a no; an answer must follow its question. The second pass has only run against the fake AI.

7. **AI timeouts on notes are never counted, so one recording can make hundreds of paid calls.** `N/summarise.ts:45-51`, `N/upkeep.ts:62-65`. A timeout gives the use back and the job tries again. After five tries the upkeep run books it again, until 24 hours have passed. Transcription does count timeouts.
   - Reproduced: 40 timed-out calls, 0 counted, still pending, and the next upkeep queued another.
   - Scenario: a long interview takes the stronger model over the default 60 seconds every time. By my estimate that is several hundred calls of a full transcript in a day, past the limit of 10. Google may bill for work it did before we hung up.
   - Fix: count timeouts, and set "failed" after `SUMMARY_ATTEMPTS`. Allow more than 60 seconds for this call.
   - **FIXED** (e45bb6f). Each try is counted before it is made, over all runs: two tries, then "failed". Only a call the AI did not take on is given back. The call may take three minutes.

8. **Pressing Stop at the wrong moment throws away the last pieces.** `X/controller.ts:426-428,455-481,582-585`. "Everything is sent" is acted on whenever the state is "stopping", even if it was reported before the last pieces were saved.
   - Scenario: an earlier piece finishes uploading in the instant after Stop. The message waits its turn, is read after the state changes, and the extension finishes the session, closes the recorder and clears the audio still waiting. Up to 30 seconds of both sides are lost, often the next steps.
   - Reproduced: Stop answered "2 pieces waiting" and the queued message then cleared them. The window is short. The loss is shown as a gap.
   - Fix: on "drained", ask the recorder how many pieces are waiting and finish only at zero.
   - **FIXED** (cb48a57). The recorder is asked what is waiting before anything is finished.

9. **The popup makes a promise about AI training that nobody has confirmed.** `X/popup.ts:276`: "Never used to train AI." `docs/PENDING.md:16` and `:72` say the Google plan and the no-training terms are still to be confirmed. Read only.
   - Fix: remove the line until the terms are confirmed, or refuse to start with Gemini until a setting says they are.
   - **FIXED** (0c0e9a5). The line is gone. The terms are still open in PENDING.

10. **At the moment of consent, nothing says the audio leaves the computer.** `X/popup.ts:274` ("Recorded on this computer"), `extension/static/manifest.template.json:6` ("on your own computer"). The consent step never says the sound goes to Rolish and then to Google. Only the page for connecting a browser does. A candidate who connected weeks ago, or who reads only the store text, can believe it stays local. Read only.
    - Fix: put "The sound is sent to Rolish and written down by Google's AI, then deleted" on the consent step, and correct the description.
   - **FIXED** (0c0e9a5). Said on the first screen and on the consent step; the store description is corrected.

## Low

11. **Refusals at Start show the wrong words.** `X/controller.ts:113,765-768`. The daily or 30-day limit shows "Too many wrong codes. Wait ten minutes and try again." `employer_forbids` and `consent_required` show "Something went wrong at Rolish." All three reproduced. The server sends good sentences that are thrown away. Fix: add codes for these and show the server's message.
   - **FIXED** (cb48a57). Codes for each, with the server's own sentence.

12. **"Deleted" is shown while the audio is still there.** `N/components/NotetakerViews.tsx:227,268`. The words depend on the status, not on the files. Reproduced: storage refused every delete, all 4 files remained after 100 hours of upkeep, and the status the page relies on was "ready". Fix: show "Deleted" only when no piece still names a file, and alert staff when a file is past its limit.
   - **FIXED** (c8bd538). "Deleted" depends on the files. Staff get a count one hour after a limit is missed.

13. **A crash can leave audio that no record names.** `N/chunks.ts:84,105`, `app/src/adapters/storage/local-storage.ts:45-75`. If a recording is deleted while a piece is being written, and the process dies before the clean-up, the file stays for good. Reproduced by making that last delete fail: the file survived upkeep and had no row. A crash during the write can also leave a `.tmp-` file that nothing sweeps (read only). Fix: have upkeep list `notetaker/` in storage and remove anything over 72 hours old or without a row.
   - **FIXED** (c8bd538). Upkeep removes files no record names after one hour, and half-written ones. The storage port has `list` and `removeUnfinished`.

14. **Things said are left out without a word.**
    - A candidate who repeats the question aloud loses that sentence as "echo" (`N/transcript.ts:92-108`). Reproduced.
    - The filter against judging people also drops ordinary questions (`N/summary.ts:99-106`): "explain a confidence interval", "a good answer to a bad review", "score your leads". Reproduced: 3 of 3 gone from "What they asked".
    - Fix: mark removed echoes in the transcript. Apply the filter to practice ideas and to statements about people, not to questions the others asked.
   - **FIXED** (f11eef4, e45bb6f). Echoes are shown and marked. The filter no longer touches the others' questions, always applies to practice ideas, and elsewhere lets a word through that is in the quote.

15. **Two limits do not match what people are told.**
    - 20 recordings a day are allowed but only 10 sets of notes. The 11th says "The notes could not be written" with a "Try again" that cannot work that day (`N/summarise.ts:38-41`). Reproduced.
    - The same message calls the transcript "complete as it is" even when it has gaps (`page.tsx:53`). Read only.
    - Fix: name the limit and when it ends, and drop "complete".
   - **FIXED** (e45bb6f). The limit and its end are named and "Try again" is not offered then. "Complete" is gone.

16. **The 40-hour AI limit can be stretched about four times by a changed client.** `N/transcribe.ts:39,65-68`. Length is taken from the client's claim or from file size at 32 kbit/s. Reproduced: 1,200 seconds at 8 kbit/s, claimed as 1 ms, counted as 283. Fix: use the last packet time, which `sound.ts` already reads, and refuse files longer than 120 seconds.
   - **FIXED** (f11eef4). The longer of the file's own times and its packets is charged. More than 120 seconds of sound is never sent.

17. **Two edge cases in the extension.**
    - If the computer sleeps during a piece, its length passes 120 seconds and the server refuses it, so that piece is lost (`X/recorder.ts:174`, `X/contract.ts:269`). The refusal of a 15-minute length was reproduced; the sleep itself was not. Fix: cap the claimed length.
    - Deleting while offline waits for the current retry delay, up to about a minute, before the audio on the computer is cleared (`X/offscreen.ts:155`, `X/uploader.ts:127`). Recording has already stopped. Reproduced. Fix: let `halt()` end the wait.
   - **FIXED** (cb48a57). Length capped; halting ends the wait.

18. **One wall test fails on this commit.** `N/wall.test.ts:93` expects the table names only in `test/db.ts`; they are now in `test/tables.ts`. Reproduced. It is a list that moved, not a leak. Fix: update the expected name.
   - **FIXED** (b2e73ff). Fixed before this work.

**Worth a decision, not counted:** a thank-you note already put into a reply draft stays in Messages after the recording is deleted, and the delete question does not say so (`N/components/NotetakerControls.tsx:156`). Usage counts also stay for up to 31 days, on purpose and without content.

- **SETTLED** (0c0e9a5, decision 338). The delete question now says both.

## Looked at and found sound

- **Pairing:** codes are single-use, last 10 minutes, are replaced by a newer one and are stored only as a keyed hash. Two uses at once give one token. The wrong-code lock is per address and is taken before the code is tried.
- **Tokens:** 256 random bits, stored as a hash, checked before anything else is read. They are refused when expired, revoked, or when the owner is gone or not a candidate. A token is not a web session, and a web session is not a token.
- **Ownership:** every endpoint and screen action loads by owner. Another person's id gives "not found". Hiring accounts are refused in every exported function, and no hiring, public or assistant code imports the module.
- **Consent on the server:** no session without a known notice text and matching mode, backed by a database constraint. "My voice only" refuses the other side's track at every step. The employer rule is looked up again. In the extension, the sign goes up before capture, a dead recorder is never restarted by itself, and losing the sign pauses recording.
- **Uploads:** wrong hash, empty, over 5 MB, past the last number, other bytes under a used number and pieces after finish are all refused. Repeats, any order and many copies at once keep one file. The size is held while reading, whatever length was declared.
- **Finish and crashes:** a second finish changes nothing. Lost jobs are booked again. A piece held by a dead worker is taken over after 10 minutes. Two runs at once do not pay twice.
- **Deletion on the server:** words go first, then files, then the row, and upkeep finishes an interrupted delete. Words that arrive from the AI after a delete are not kept.
- **Audio age:** unfinished audio is expired 24 hours after the end and 72 hours after arrival, also with AI switched off. This needs the worker to be running.
- **Spoken instructions:** the transcript is fenced as data, one line per turn, and shown escaped. Links are kept out of the thank-you note. Nothing here sends or approves anything.
- **Logs:** the calls I read carry ids, sizes, timings and outcomes. AI errors do not carry the words. I found none that log sound, a transcript, a code or a token.
- **Contract:** the two copies are compared by a test, and the extension's own client passes against the real routes. Apart from finding 11, I found no mismatch.

## Not checked

- Real Gemini: how often it invents words from noise, how far its times drift, how it handles Hindi, and whether timed-out calls are billed.
- A real call on Meet, Zoom or Teams, and whether Chrome's echo cancellation removes the interviewer's voice from the speakers.
- Findings 1, 4 and 8 in a real browser. They were shown in the controller with the fake Chrome.
- My noise files were made with ffmpeg. Chrome's recorder may size packets differently, although the comment in `sound.ts` gives 57 bytes for its quietest noise, also above the limit of 16.
- The screens in a browser, the browser tests and the full test suites.
- The legal questions already in PENDING.
