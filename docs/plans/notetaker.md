# Interview notes: complete, and recorded from the page

Written 30 December 2026. Prices and support pages were read on 29 and 30 December 2026.

## What was missing

A person could not use interview notes from start to end:

| Missing | Now |
| --- | --- |
| No way to record without the extension, and the extension is not in the store | The Rolish page records: a browser tab, the whole computer's sound, in person or on the phone, only my voice |
| Nothing for a phone | One microphone, with the screen kept awake |
| A closed tab lost the call | Pieces are kept on the device and sent later. The recording can be carried on |
| No sign on other pages that a recording is on | A bar on every page, with pause and finish |
| No sound was found out at the end | A level for each side, and a warning within 8 seconds with what to do |
| Notes said little about the job | Pay, process, team, dates, what landed well, what to prepare, a thank-you |
| Wrong words and names stayed | Correct a sentence, say who spoke, name them, write the notes again |
| No own notes | Typed during or after the call, each with its time. No AI reads them |
| No search, no copy | Search in all interviews. A copy as text or PDF, with the parts that were picked |
| Notes stood alone | They open from the tracker and the calendar entry, fill in the debrief, move the stage by choice, and give the questions to prep and practice |
| No way in for a recording or a memory | Upload a sound file, or say or write what is remembered |

## What each browser can record

| | Microphone | A tab's sound | The whole computer's sound |
| --- | --- | --- | --- |
| Chrome, Edge on Windows and ChromeOS | yes | yes | yes |
| Chrome, Edge on a Mac | yes | yes | the pages disagree, see below |
| Safari on a Mac, 18.4 or newer | yes | no | no |
| Firefox | not tested | no | no |
| Phones | yes | no | no |

- MDN's own data says the whole system's sound works on Windows and ChromeOS, and that on macOS and Linux only a tab's sound can be captured: <https://github.com/mdn/browser-compat-data/blob/main/api/MediaDevices.json>
- One company's test found it on a Mac from Chrome 141 with macOS 14.2: <https://blog.addpipe.com/getdisplaymedia-allows-capturing-the-screen-with-system-sounds-on-chrome-on-macos/>. We did not find it in Chrome's own notes. So the page offers it, and stops with a clear message when no sound comes with the share.
- Safari records WebM with Opus from 18.4: <https://webkit.org/blog/16574/webkit-features-in-safari-18-4/>
- The browser cannot be asked for sound alone. The picture track is stopped at once and is never kept or sent.

## The cost of turning speech into words

One interview is 45 minutes with two sides, so 90 minutes of sound. An interview hour has 120. Prices are lists read from the makers' pages; the sums are ours.

How we counted: Google counts 32 units for a second of sound (<https://aistudio.google.com/docs/audio>), so 172,800 units in. We assumed 15,000 units of written answer. The notes by Claude are two passes with Sonnet, about $0.10, estimated from a transcript of 10,000 units and not measured. A longer interview costs more in proportion.

| Way | Words, one interview | With notes, one interview | 1,000 interviews | One interview hour |
| --- | --- | --- | --- | --- |
| **(a) Today: `gemini-helium`, every second sent** | $0.37 | $0.47 | $470 | $0.63 |
| **(a) As built now: silence is not sent** (estimate: half the sound) | $0.24 | $0.34 | $340 | $0.46 |
| (b) In the browser page | $0 | $0.10 | $100 | $0.13 |
| (c) In the extension or a small desktop app | $0 | $0.10 | $100 | $0.13 |
| (d) Gemini 2.5 Flash-Lite | $0.06 | $0.16 | $160 | $0.21 |
| (d) Gemini 3.5 Flash-Lite | $0.09 | $0.19 | $190 | $0.25 |
| (d) Gemini Transcribe 1 | $0.29 | $0.39 | $390 | $0.52 |
| (d) OpenAI `gpt-4o-mini-transcribe` | $0.27 | $0.37 | $370 | $0.49 |
| (d) Whisper large-v3-turbo at Cloudflare | $0.05 | $0.15 | $150 | $0.19 |
| (d) Whisper large-v3-turbo at Groq | $0.06 | $0.16 | $160 | $0.21 |
| (d) Sarvam | $0.44 | $0.54 | $540 | $0.72 |

Pages: [Gemini](https://aistudio.google.com/docs/pricing), [OpenAI](https://developers.openai.com/api/docs/pricing), [Cloudflare](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Groq](https://console.groq.com/docs/speech-to-text), [Sarvam](https://www.sarvam.ai/api-pricing) at ₹0.49 a minute and ₹100 to the dollar. The rows (d) are without the silence cut, which would lower them too.

### Accuracy on Indian speech

Published measurements only. The figure is the share of words that were wrong; lower is better.

| Test | Gemini | Whisper large-v3 | Sarvam |
| --- | --- | --- | --- |
| Interviews between two people, Indian English ([paper](https://arxiv.org/pdf/2512.10967), table 3) | 14 (2.5 Pro) | 47 | 34 |
| The same, Hindi | 19 (2.5 Pro) | 72 | 39 |
| Everyday Hindi ([paper](https://arxiv.org/pdf/2606.21408)) | 19 (3.1 Pro), 22 (3.5 Flash) | 33 | 20 |
| Hindi and English mixed ([HiACC](https://huggingface.co/Trelis/whisper-hinglish-preview)) | not found | 29 | 14 |

- The first test is nearest to ours: long talks between two people, recorded on phones. They were medical interviews.
- The sizes that fit a browser do worse on Hindi: tiny 109, base 107, small 54, turbo 30, on 40 clips ([test](https://github.com/pulkitsachdeva508-ops/hinglish-asr-bench)). Clean read Indian English is easier: base 14, large 7 ([Svarah](https://ar5iv.labs.arxiv.org/html/2305.15760)).
- **Not found for Indian speech:** `gemini-helium`, which we use, the Flash-Lite models and Gemini Transcribe 1. Our own model's accuracy is therefore not proven either.

### What the person's own computer would need

| | (b) In the page | (c) Installed |
| --- | --- | --- |
| Download | 41 MB (tiny) to 564 MB or 1.1 GB (turbo) ([files](https://huggingface.co/onnx-community)) | 466 MB (small) to 2.9 GB (large) ([whisper.cpp](https://github.com/ggml-org/whisper.cpp)) |
| Laptop | WebGPU: Chrome and Edge from 113, Safari 26 in part, not Firefox ([support](https://caniuse.com/webgpu)) | About 852 MB of memory for small, 3.9 GB for large |
| Time | On a laptop's processor turbo took 1.39 times the length of the sound, small 0.96 ([test](https://github.com/pulkitsachdeva508-ops/hinglish-asr-bench)). 90 minutes would take about two hours. On a good graphics chip it is far quicker, but we found only one developer's claim | The same or better, not measured by us |
| Battery and heat | No published figure found. The processor works at full load for all that time | The same |
| Privacy | Best: no sound leaves the device. The words still go to Claude for the notes | The same |
| Work | A model loader, a weaker security rule (`wasm-unsafe-eval`), and the server way still needed for phones and weak laptops | All of that. A desktop app also needs signing, updates and support on two systems |

The browser's own recognition on the device (`processLocally`, Chrome 139 and newer) costs nothing, but its language packs have Hindi and no Indian English ([list](https://chromium.googlesource.com/chromium/src/+/main/components/soda/constants.h)). No accuracy figure was found.

## Recommendation

**Keep writing speech down on the server, do not send silence, and build no installed tool.**

1. *Is there a need to install something?* No. The page records all that the extension records. The extension stays as the comfortable way once it is in the store.
2. *Can the cost fall a lot on the person's own computer?* Yes, by about four fifths, from $0.47 to $0.10. But in the nearest published test Whisper large got 47 of 100 words wrong where Gemini got 14, and the sizes for a browser are smaller still. Wrong questions and wrong promises make notes useless. It fails the bar of "no loss a person would notice".
3. *What would pay off first?* A cheaper hosted model. Gemini 3.5 Flash-Lite brings one interview from $0.47 to $0.19, a fall of 60%, with nothing to install and no change for the person. Its accuracy on Indian speech is unknown, so it is not switched on.

**The threshold.** "Significant" means the whole interview costs at most half: $0.23 instead of $0.47. A way that reaches it is taken when, on the same test recordings, its share of wrong words is no more than 2 points above today's, and no question, date or amount is lost that today's way has.

**Next step.** Ten interviews of about 10 minutes, recorded with the agreement of everybody in them, half in Indian English and half mixed with Hindi, with the right words typed by a person. Run today's model, both Flash-Lite models and Transcribe 1 on them. Everything goes through one small interface (`app/src/modules/notetaker/speech-to-text.ts`), and the model is one setting (`GEMINI_MODEL_FAST`). That setting is also used for spoken practice answers, so split it first.

Look at the person's own computer again when a model of at most 600 MB is within 5 points of Gemini on Indian two-person talk. A first look at the money: at 1,000 interviews a month it would save about $240 a month against what is built now, which does not pay for keeping a desktop app on two systems.

## Limits and a free count

The limits stay: 40 hours of sound in 30 days (an hour with both sides counts as two), 20 recordings a day, notes written 10 times a day.

The plans module has no key for interview notes. **Proposal for the founder:** 2 interviews free each month, then part of the paid candidate plan. Two of 45 minutes cost Rolish about $0.68 a month as built, or about ₹68. Notes from memory stay free: they need no sound beyond a short memo. Nothing is limited or sold until this is decided.

## AI assistants

The assistants a person connects still read nothing of interview notes. The rules that exist do not allow it, the words belong partly to the interviewer, and who connected an assistant earlier did not agree to it. Opening it needs its own permission.

## Hiring teams: what they would need (not built)

They have scorecards for a role and a comparison of candidates (`app/src/modules/hiring`), and no recording or transcript.

- **Consent from the candidate, asked before the call.** A "no" costs them nothing and is not shown as a mark against them.
- Notes sorted by the role's scorecard, with the candidate's words beside each point. No score by the AI.
- Who may read them: only the people on that role. Each reading is written down.
- A date when they are deleted, and the candidate's right to see what was written about them.
- One recording for both sides when both want notes, so nobody records twice.
- A plan and a price: a team records far more than one candidate.

## Tried and not tried

- **Tried in a real browser by a test:** sharing a tab with real sound, the microphone (the browser's pretend one), pause, a page that goes away, carrying on, sending, notes, corrections, the PDF; and one microphone at phone size.
- **Not tried:** a real call on Meet, Zoom or Teams; choosing the tab by hand; the whole computer's sound; a real iPhone or Android phone; a full device; a real AI call from these pages.
