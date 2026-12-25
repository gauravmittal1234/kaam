# Interview notetaker by device capture (no bot): technical feasibility notes

Researched 25 December 2026. Companion to `interview_notetaker.md` (bot route and speech-to-text prices, not repeated here). Every fact was read on the linked page on that date unless tagged **[not confirmed]**, **[secondary]** (search summary or non-primary source) or **[inference]** (my reasoning). Not legal advice.

Decision already made and not reopened: capture on the candidate's own device (mic + call audio), no bot in the call.

---

## 0. Short answer

- **Recommended route:** ship a **Chrome/Edge extension first** (tab audio + mic), then a **Windows-first desktop app** (Electron) for people who use the Zoom/Teams desktop apps. macOS desktop third. Phones get a mic-only / spoken-recap fallback.
- **Why:** India desktop is ~80% Windows, ~6% macOS (StatCounter, Nov 2026). An extension needs no code-signing, no installer and no OS permission prompts, and one build covers Windows, macOS, Linux and ChromeOS. Its gap is that it only hears calls running in a browser tab.
- **Cost:** capture itself is free if we build it; per interview we pay only speech-to-text (about ₹29 to ₹35 or US$0.26 to $0.35 per hour, from the earlier note) plus the LLM summary. Recall.ai's Desktop Recording SDK is a buy option at US$0.50/h plus transcription, but it does not run on Intel Macs and needs an Electron app anyway.
- **Biggest risks are legal and social, not technical:**
  1. *Chamberlain v. Granola* (N.D. Cal., filed 30 July 2026) sues the **vendor** of exactly this design, pointing at notices that default to off and training on recordings by default.
  2. Some employers ban it in writing (Thoughtworks, including its India careers page).
  3. ~84% of India web traffic is mobile, and phones cannot capture another app's call audio.

---

## 1. Build routes and what each can capture

### 1a. Chrome extension (Manifest V3)

How it works
- `chrome.tabCapture` "lets you access a MediaStream containing video and audio of the current tab". It "can only be called after the user invokes an extension" (similar to `activeTab`). "Capture can only be started on the currently active tab after the extension has been invoked." https://developer.chrome.com/docs/extensions/reference/api/tabCapture
- "Starting in Chrome 116, you can call the browser.tabCapture API in a service worker" to get a stream ID after a user gesture, then pass it to an offscreen document that records. https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture
- Stream ID "can only be used once and expires after a few seconds if it is not used"; "a stream ID obtained in a service worker can be used in an offscreen document". (tabCapture page above)
- Once captured, "audio in that tab will no longer be played to the user" unless the extension re-plays it through an `AudioContext`. This must be done or the candidate goes deaf to the interviewer. (tabCapture page above)
- No picker dialog: after the user clicks the extension's toolbar button, the tab is captured directly. `getDisplayMedia()` is the alternative and "triggers the dialog box"; inside a content script it ends on navigation, so use an offscreen document with the `DISPLAY_MEDIA` reason. (screen-capture page above)
- Capture "stops when the tab is closed, or the media stream is closed by the extension". (tabCapture page above)

What it captures
- Google Meet in a tab: yes **[inference from the API description: it captures any active tab's audio; Chrome's docs do not name Meet]**.
- Zoom web client and Teams web client in a tab: same mechanism, so yes **[inference; not tested, not stated by Chrome, Zoom or Microsoft]**.
- Zoom or Teams **desktop apps: no**. The API is scoped to "the current tab"; Chrome's page covers "only the current tab's audio" and "does not discuss system-wide audio capture". (tabCapture page above)
- Candidate's microphone: `getUserMedia` in the offscreen document or an extension page. Chrome's screen-capture guide does not cover the mic. How the mic permission prompt is shown for an extension origin (commonly a one-time extension page) is **[not confirmed]**.

One click per interview is unavoidable: the extension must be "invoked" on the Meet tab each time. (tabCapture page above)

Chrome Web Store policy (no rule names recording or meeting audio; the general rules apply) https://developer.chrome.com/docs/webstore/program-policies/policies
- "Extensions may only collect, use, or transmit user data that is necessary for the extension's disclosed single purpose".
- "Prominently disclose what user data will be collected and how it will be used." "Obtain the user's affirmative and informed consent for such use."
- "If your Product handles any user data, then you must post an accurate and up to date privacy policy."
- "Do not allow humans to read user data, unless" an exception such as "the user's explicit consent to read specific data" applies.
- "Request access to the narrowest permissions necessary". "An extension must have a single purpose that is narrow and easy to understand."
- Remote code: "the full functionality of an extension must be easily discernible from its submitted code".
- "Spyware, malicious scripts, and phishing scams are also prohibited". The policy consent rules protect the **extension user** (the candidate); they say nothing about the interviewer.

Review time https://developer.chrome.com/docs/webstore/review-process
- "For most extensions, review is completed within a few days, but it can take up to a few weeks." "If your extension is pending review for more than three weeks, please contact developer support."
- Longer for "new developers", "new extensions", "dangerous permission requests", and "extensions that request broad host permissions or sensitive execution permissions". Keep host permissions to the three meeting domains.
- Developer registration fee (commonly US$5 one-off): **[not confirmed; page not fetched]**.

Other browsers
- Edge, Brave, Arc: Chromium-based and generally run Chrome extensions; `tabCapture` behaviour in each was **[not confirmed]** on a vendor page. (Recall's SDK lists Chrome, Arc, Brave, Comet, Dia and Edge as Meet browsers, which shows Meet runs in them: https://docs.recall.ai/docs/dsdk-supported-platforms.md)
- Firefox: `tabCapture` is not implemented; Mozilla bug 1391223 "Implement tabCapture API" is still open. **[secondary: search summary of https://bugzilla.mozilla.org/show_bug.cgi?id=1391223]** Firefox also has no audio in `getDisplayMedia` (section 1b).
- Safari: no audio in `getDisplayMedia` (section 1b); `tabCapture` support in Safari web extensions **[not confirmed]**, assume none.

### 1b. Plain web app, no install (`getDisplayMedia`)

Browser support for audio in `getDisplayMedia` (MDN browser-compat-data) https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/MediaDevices.json
- Chrome 74+ and Edge: supported. "On Windows and ChromeOS, the entire system audio can be captured when sharing an entire screen." "On Linux and macOS, only the audio of a tab can be captured."
- Firefox, Safari, Chrome for Android, Safari on iOS: **not supported**.
- `systemAudio` option: Chrome 105+. `windowAudio`: Chrome 141+, partial ("Only supports values "exclude" and "system", not "window""). `audioSelection`: Chrome 152+.
- macOS system audio in Chrome: an independent test says it "works starting with Chrome 141 on macOS 14.2 or newer" (post dated 19 Feb 2026). https://blog.addpipe.com/getdisplaymedia-allows-capturing-the-screen-with-system-sounds-on-chrome-on-macos/ **[secondary; MDN's note above still says tab-only on macOS; no Chrome release note found]**

So with a plain web page:

| Candidate's setup | Meet/Zoom-web/Teams-web in another Chrome tab | Zoom/Teams desktop app |
|---|---|---|
| Chrome/Edge on Windows | Yes (share the tab with audio) | Yes, by sharing the **entire screen** with system audio |
| Chrome on macOS | Yes (tab) | Only on Chrome 141+/macOS 14.2+ **[secondary]** |
| Firefox, Safari, any phone browser | No | No |

User steps every time
- "The go-ahead permission to use getDisplayMedia() cannot be persisted for reuse. The user must be prompted for permission every time." "Transient user activation is required." https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia
- The user must pick the right tab or screen and tick the audio box. "Sharing tab audio is offered in "Chrome Tab" pane, but not in "Entire Screen" pane" (Chrome's page; conflicts with MDN's Windows note, so the picker's exact wording per OS is **[not confirmed]**). https://developer.chrome.com/docs/web-platform/screen-sharing-controls
- "Capturing audio is always optional ... the returned MediaStream may still have only one video track, with no audio." https://developer.mozilla.org/en-US/docs/Web/API/Screen_Capture_API/Using_Screen_Capture
- A video track is always requested; we would discard it. The candidate must keep our tab open for the whole interview **[inference]**.
- Verdict: works as a zero-install fallback on Chrome/Edge desktop, but the picker is error-prone (wrong tab, audio box unticked gives a silent recording).

### 1c. Desktop app

macOS
- **Core Audio process taps.** "Use a Core Audio tap to capture outgoing audio from a process or group of processes." Needs `NSAudioCaptureUsageDescription` in Info.plist. "The first time you start recording from an aggregate device that contains a tap, the system prompts you to grant the app system audio recording permission." Sample needs "macOS 14.2 or later". https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps
  - `AudioHardwareCreateProcessTap` availability: macOS **14.2** (the task brief said 14.4; Apple's metadata says 14.2). https://developer.apple.com/documentation/coreaudio/audiohardwarecreateprocesstap(_:_:)
- **ScreenCaptureKit audio.** `SCStreamConfiguration.capturesAudio`: macOS **13.0**+. "A stream doesn't capture audio by default." Uses the Screen Recording permission. https://developer.apple.com/documentation/screencapturekit/scstreamconfiguration/capturesaudio
- macOS 12 and earlier: "apps that want to access the system's audio require a signed kernel extension"; "Only in macOS 13 and onwards does Apple provide APIs to capture desktop audio". https://www.electronjs.org/docs/latest/api/desktop-capturer
- Plus the ordinary microphone permission.
- Whether macOS shows an on-screen recording indicator for a Core Audio tap or ScreenCaptureKit audio capture: **[not confirmed on an Apple page]**. Either way it is shown to the candidate only, never to the interviewer.

Windows
- **WASAPI loopback**: "a client of WASAPI can capture the audio stream that is being played by a rendering endpoint device"; works "regardless of whether the audio hardware contains a loopback device". Shared-mode only. DRM-protected streams are excluded. No consent step is described. https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording
- **Per-process loopback**: capture "only audio from the specified process, and its children", or everything except a process tree. "This sample requires Windows 10 build 20348 or later." https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/
- Recall's product page: "Windows has no permission system" for this. https://www.recall.ai/product/desktop-recording-sdk
- Any Windows recording indicator for loopback capture: **[not confirmed]**.

Electron vs Tauri vs native
- Electron on Windows: `setDisplayMediaRequestHandler` with `audio: 'loopback'`. "Specifying a loopback device will capture system audio, and is currently only supported on Windows." https://www.electronjs.org/docs/latest/api/session
- Electron on macOS: "Electron 39+: Chromium uses the CoreAudio Tap API by default for system audio capture on macOS 14.2 and later", needs `NSAudioCaptureUsageDescription`, gated by the "System Audio Recording" permission. Failure is silent: "desktopCapturer still produces an audio track, but it is created in the ended state and never delivers samples." No automatic fallback to the ScreenCaptureKit path. https://www.electronjs.org/docs/latest/api/desktop-capturer (The session page's "only supported on Windows" line and this page disagree; test before relying on Electron for macOS.)
- Tauri: no built-in system-audio API was found; it would need a native Rust/Swift/C++ module **[not confirmed; Tauri docs not read for this]**. Recall says its SDK works with Tauri only via "a Node.js sidecar". https://www.recall.ai/product/desktop-recording-sdk
- Native (Swift + C++/C#): full control, two codebases.
- Practical pick: **Electron**, Windows first (loopback is one documented line), macOS second with a small native helper if Electron's tap path proves flaky **[inference]**.

Signing costs
- Apple Developer Program: "99 USD per membership year". https://developer.apple.com/programs/whats-included/ That Developer ID signing and notarisation need this paid membership is standard but was **[not confirmed on the page fetched]**.
- Windows (Microsoft Learn, updated 10 Nov 2026) https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options
  - Azure Artifact Signing (formerly Trusted Signing): "~$9.99/month". Basic $9.99/mo incl. 5,000 signatures, Premium $99.99/mo (https://azure.microsoft.com/en-us/products/artifact-signing). **Availability: "Organizations: USA, Canada, EU, UK. Individuals: USA and Canada only". An Indian company is not eligible.**
  - OV certificate: "$150–300/year", worldwide, key must be on an HSM or hardware token. This is the route for an Indian entity.
  - EV: "$400+/year"; instant SmartScreen bypass "was removed in 2024".
  - Microsoft Store MSIX: free, Store re-signs, "No warnings".
  - With OV or Artifact Signing: "Reputation builds over time; initial warnings expected". First users will see a SmartScreen warning.
- Auto-update: Electron has a built-in `autoUpdater` (Squirrel) and the electron-updater package **[not confirmed; docs not fetched]**. Tauri's updater plugin requires signed updates and can use "a static JSON file on a host such as S3 or GitHub". https://v2.tauri.app/plugin/updater/

### 1d. Ready-made SDKs

Recall.ai Desktop Recording SDK
- "SDK to build on-device recording for Zoom, Google Meet, Microsoft Teams, Slack Huddles and in-person meetings. No meeting bots." Detects meeting start; delivers "separate audio streams, and accurate speaker labels" with "actual speaker names (eg. "John Smith"), not placeholders". https://www.recall.ai/product/desktop-recording-sdk
- Price: same as the bot API, "$0.50/hr of recording" pay-as-you-go; transcription "$0.15/h"; first 5 hours free; startup programme "$0.25 per hour for their first 10,000 hours"; storage free for 7 days then $0.05 per recording-hour per 30 days. https://www.recall.ai/pricing
- Platforms: "macOS 13.0 or later, Apple Silicon only." "Intel Macs are unsupported." "Windows 10 version 1803 or later, or Windows 11", 64-bit. Meet in Chrome/Arc/Brave/Comet/Dia (macOS, "set as the default browser") or Chrome/Edge (Windows); Teams desktop app; Zoom desktop app. Other platforms: no detection, ad hoc audio capture only. https://docs.recall.ai/docs/dsdk-supported-platforms.md
- Built for Electron (npm package); non-Electron via sidecar. Uploads to Recall, then webhook; real-time or async transcription. https://docs.recall.ai/docs/desktop-sdk
- macOS permissions it asks for are **Automation** of the meeting app (`browser-automation`, `teams-automation`, `zoom-raw-media`, with `NSAppleEventsUsageDescription`). https://docs.recall.ai/docs/macos-permissions.md
- "There is no recording indication, the responsibility is on your user to notify others that the meeting is being recorded." The user "can start recording without the hosts permission." (product page) "The developer is responsible for staying compliant with recording laws." No offline recording. https://docs.recall.ai/docs/desktop-recording-sdk-faq.md
- No India region (earlier note). Teams and Zoom **web** clients are not on its supported list.
- Mobile Recording SDK is mentioned in Recall's docs index but no pages were listed. **[not confirmed]** https://docs.recall.ai/llms.txt

Alternatives: none verified. No other vendor's desktop-capture SDK page was read. **[not confirmed]**

### 1e. Phones

Android
- Playback capture only works when the playing app's audio usage is `USAGE_MEDIA`, `USAGE_GAME` or `USAGE_UNKNOWN` and its capture policy allows it; the user must approve a MediaProjection prompt. Voice-call audio usage is not on the list. https://developer.android.com/media/platform/av-capture (That Meet/Zoom/Teams on Android use the voice-communication usage is **[inference]**.)
- Microphone: "Two ordinary apps can never capture audio at the same time." During a call (`MODE_IN_CALL` or `MODE_IN_COMMUNICATION`): "The call always receives audio." An ordinary app can capture only "if it is an accessibility service", and can capture the call itself only "if it is a privileged (pre-installed) app with permission CAPTURE_AUDIO_OUTPUT". Otherwise it "receives silence". https://developer.android.com/media/platform/sharing-audio-input
- So on Android a third-party app gets neither the interviewer's audio nor, while the call app holds the mic, the candidate's own voice.

iOS
- No Apple page stating the rule in one sentence was found. **[not confirmed on a primary Apple page]**
- Vendor confirmation: Granola: "Mobile Granola can't capture audio from virtual meeting apps." https://docs.granola.ai/help-center/taking-notes/transcription . Notion: the mobile app transcribes only what the phone's microphone picks up; remote participants are not captured with headphones. https://www.notion.com/help/ai-meeting-notes
- Developer reports of silent or all-zero audio when trying to capture VoIP call audio. **[secondary: Apple developer forum thread titles in search results, not read]**

Phone fallback options **[inference]**
1. Second-device mode: interview on the laptop on speakers, our phone app/PWA records the room through the phone mic (how Granola and Notion position mobile, for in-person meetings).
2. Interview on the phone itself: no capture possible. Offer a spoken or typed recap right after the call ("tell me what they asked"), which the LLM turns into notes.
3. Do not attempt accessibility-service tricks on Android; Play policy risk and not researched.

---

## 2. How existing no-bot notetakers do it

| Product | Platforms | Capture | Audio kept? | Consent features and guidance | Source |
|---|---|---|---|---|---|
| Granola | macOS, Windows desktop; iPhone and Android apps (mobile cannot capture virtual meetings) | "captures the combined system audio stream" plus mic; cannot "isolate audio from a single application" | "doesn't record or save audio or video"; "Audio passes directly from your microphone and system audio to our transcription provider in real time"; blog: "deletes the raw audio after transcription is complete". Transcripts in US-hosted AWS | Optional chat message + camera watermark "visible to everyone in the meeting" on Zoom, Meet, Teams; any plan; Enterprise admins can enforce. Page says features "give notice, not agreement"; "letting people know is up to you". Per the lawsuit commentary these default to **off** | https://docs.granola.ai/help-center/taking-notes/transcription , https://www.granola.ai/blog/local-first-ai-notetaker-vs-cloud , https://docs.granola.ai/help-center/consent-security-privacy/getting-consent , https://www.granola.ai/blog/ai-notetaker-participant-privacy-consent |
| Notion AI meeting notes | Desktop app Mac (macOS 13+) and Windows; browser; mobile | Desktop: "captures all sides of the conversation using your system audio and mic". Browser and mobile: mic only | Local audio storage off by default; mobile audio "uploaded for transcription and deleted after processing" | Reminds user to "disclose your use of Notion Notetaker and obtain consent"; chat text to paste, a **voice message played through the speakers**, Meet add-on that posts and pins a chat message; owners can "Enforce consent for all workspace members" | https://www.notion.com/help/ai-meeting-notes |
| ChatGPT record mode | macOS app only on the page read; Plus, Pro, Business, Enterprise, Edu | "microphone and system audio" | Deletes audio "after transcription"; 2 hours max per session | "always get the right consents before recording others"; user responsible | https://help.openai.com/en/articles/11487532-chatgpt-record |
| Krisp | Desktop app; virtual "Krisp Microphone and Krisp Speaker" devices selected in the call app | Virtual audio devices | Recordings on the "My Notes" page of the Krisp account; on-device vs cloud split **[secondary, vendor blog]** | Setting "Notify others you're using Krisp" under Privacy & Consent; "Some platforms may block chat messages or audio prompts" | https://help.krisp.ai/hc/en-us/articles/30146816045980-Record-your-meetings-with-Krisp-AI-Note-Taker |
| Jamie | macOS 13.1+ and Windows; mobile for in-person | Device system audio | Uploaded to Frankfurt, audio deleted once transcript is ready | Optional notice email to invitees and chat message, off by default; says verbal consent is the user's obligation | **[secondary: search summary of meetjamie.ai blog pages]** |

Pattern: desktop app, system audio + mic, audio discarded after transcription, consent left to the user with optional notice tools. Nobody in this list ships a browser extension as the main route, and none captures calls on phones.

Speaker names: Granola's "Speaker tags label who said what using each participant's display name" in Meet, Zoom and Teams on macOS and Windows; otherwise "the transcript labels your microphone as Me and system audio as Them". (Granola transcription page above)

---

## 3. Speaker separation and echo

- Two streams give "Me" (mic) and "Them" (system or tab audio) for free. Granola does exactly this. (link above)
- Several interviewers on the "Them" stream need speech-to-text diarization. Deepgram: "Combining Deepgram's Multichannel and Diarization features can provide very specific, useful information": multichannel splits by channel, diarization then separates people within a channel. https://developers.deepgram.com/docs/multichannel-vs-diarization . Sarvam offers diarization in batch only (earlier note). Send mic as channel 1 and call audio as channel 2. Whether multichannel is billed per channel is **[not confirmed]**.
- Diarization yields "Speaker 1/2", not names. Names need platform data: Recall's SDK and Granola read them from the meeting app. An extension could read the active-speaker name from the Meet page **[inference; fragile, breaks when Google changes the page]**.
- Echo: when the candidate uses laptop speakers, the mic also hears the interviewers, so their words can appear twice and be attributed to the candidate. No vendor page read explains its fix; Granola only says "Use a headset in noisy environments". Recall's audio-behaviour page does not mention echo. **[not confirmed how vendors solve it]**
- Our options **[inference]**: request `echoCancellation` on the mic track; prompt "headphones recommended" at start; drop mic-channel text that duplicates system-channel text in the same time window; in a desktop app, run acoustic echo cancellation with the loopback stream as reference (Microsoft notes loopback exists "primarily to support acoustic echo cancellation": https://learn.microsoft.com/en-us/windows/win32/coreaudio/loopback-recording).

---

## 4. Where audio is processed

Cloud streaming (what Granola does) or upload after the call (what Jamie does) are the proven patterns (section 2).

On-device Whisper (whisper.cpp) https://github.com/ggml-org/whisper.cpp
- Memory: tiny ~273 MB, base ~388 MB, small ~852 MB, medium ~2.1 GB, large ~3.9 GB. Disk: 75 MiB to 2.9 GiB.
- "Support for CPU-only inference"; integer quantization reduces memory and disk; Windows supported; real-time example is described as "naive".
- On an 8 GB Windows laptop already running Chrome and a video call **[inference, no benchmark found]**: tiny/base/small fit in memory; medium is tight; large is unrealistic. CPU speed on budget processors, fan noise and battery during a live interview, and accuracy of small models on Indian English and Hinglish are all **[not confirmed]**. The earlier note found no independent Hinglish benchmark even for cloud models.
- In-browser Whisper via WebGPU: **[not confirmed; not researched on a primary page]**. Extra first-run model download of 75 MB to 1.5 GB.
- Recommendation: cloud transcription for v1. Record locally during the interview, upload after (or stream), delete audio once the transcript is accepted. Treat on-device as a later privacy tier.

Privacy benefit of deleting audio
- It is the market norm: Granola, ChatGPT, Notion mobile and Jamie all delete audio after transcription (section 2).
- It removes the voice recording itself (and voiceprint-type claims such as the Illinois biometric counts in the Otter case, section 5) but the transcript is still personal data of the interviewer **[inference]**.
- Do not train on transcripts by default: the Granola complaint leans on "AI training by default" (section 5).

---

## 5. Consent and law for recording the other side cannot see

### India
- From the earlier note: commonly described as one-party consent (*R.M. Malkani*, 1973); *Vibhor Garg v. Neha* (SC, 14 July 2025) admitted a spouse's covert recording, on spousal-privilege grounds. https://www.scconline.com/blog/post/2025/10/22/covert-voice-recording-matrimonial-disputes-privacy-infringement-dpdpa/
- "Recording a conversation you are part of is not, by itself, a named offence in India", but the DPDP Act "does not authorise a participant to make a recording" and privacy as a fundamental right can still bite. **[secondary: search summary of vendor and practitioner blogs, e.g. https://theshin.ai/guides/recording-meetings-india-law/ ]**
- DPDP personal-use exemption (s. 3(c)(i), "personal or domestic purpose"): covers the individual candidate, per the SCC Times reading in the earlier note. It does not cover us **[inference]**: we run the software commercially, receive the audio, and store the transcript, so we are most likely a data fiduciary (or at least a processor) for the interviewer's voice and words, with no consent from the interviewer. Processing fully on the candidate's device, with nothing sent to us, would be the strongest position, but no commentary confirming that was found. **[not confirmed by any legal source]**
- DPDP timing: Rules notified 13 Nov 2025; core notice and consent duties reported to apply from 13 May 2027. **[secondary: search summary; Gazette not read]**
- No Indian case, statute or regulator statement on AI notetakers or on recording job interviews was found. **[not confirmed]**

### All-party-consent places
- US states (Mayer Brown, June 2026, earlier note): California, Connecticut, Florida, Illinois, Maryland, Massachusetts, Michigan, Montana, Nevada, New Hampshire, Pennsylvania, Washington. Federal law is one-party. https://www.mayerbrown.com/en/insights/publications/2026/06/ai-notetakers-productivity-tool-or-emerging-legal-risk
- California: all-party consent under Penal Code s. 632; "$5,000 per violation" under the Invasion of Privacy Act. https://www.cnbc.com/2026/12/05/ai-notetaker-workplace-legal-risks.html
- EU: Germany criminalises recording the non-public spoken word without consent (s. 201 StGB, up to 3 years); France (Penal Code art. 226-1) and Austria are also described as all-party; Spain is described inconsistently; GDPR applies on top everywhere. **[secondary: search summary of non-primary sites; statutes not read]**
- Relevance: an Indian candidate interviewing with a US, German or French employer can commit an offence in the interviewer's jurisdiction by recording silently.

### Litigation and guidance aimed at no-bot notetakers
- ***Chamberlain v. Granola, Inc.*, No. 3:26-cv-07926 (N.D. Cal., filed 30 July 2026)**, also naming Granola Labs Ltd. Seven claims: intrusion upon seclusion, federal Wiretap Act (ECPA), California Penal Code ss. 631 and 632 (CIPA), s. 502 (computer fraud), Unfair Competition Law, unjust enrichment. https://btlaw.com/en/insights/alerts/2026/what-the-granola-class-action-means-for-companies-building-and-deploying-conversation-capture-tools
  - Allegations: system audio + mic capture with no bot; marketing line "Other people in the room won't know it's there."; chat notice and watermark exist "but default to off"; AI training on by default on free and business plans.
  - The suit is against the **vendor**, not the users. Granola's position that customers "remain responsible for determining what notice or consent is required" is read by plaintiffs as liability-shifting.
  - Weak spot for plaintiffs: under federal one-party consent, the user's own consent may make the interception lawful; the case then rests on California law.
  - The firm calls it the first major product in this line "designed never to be disclosed at all".
  - Status: allegations only; no ruling found. CNBC (5 Dec 2026): the suit "accuses Granola of recording meeting participants without telling them"; Granola did not comment. https://www.cnbc.com/2026/12/05/ai-notetaker-workplace-legal-risks.html
- *In re Otter.ai Privacy Litigation*, No. 5:25-cv-06911 (N.D. Cal.): in August 2026 a judge let the core wiretap, privacy and biometric claims proceed (CNBC, above). Class-certification motion due 13 May 2027 **[secondary: search summary]**. Otter's own statement: "Nobody should be recorded without their knowledge or permission, regardless of the recording device used."
- Fireflies: a complaint filed 18 Dec 2025 about voiceprints. **[secondary, single source]**
- Regulator statements about no-bot notetakers (FTC, EU DPAs, India): none found. **[not confirmed]**
- Lawyers' advice in the same coverage: "affirmative consent from all participants before recording"; "Appearing in the attendee list is not consent." (CNBC)

### Employer policies and detection
- **Thoughtworks** (India careers site): "candidates are not permitted to use personal AI notetakers or recording tools during interviews", for fairness and IP protection; disability accommodations via the recruiter. https://www.thoughtworks.com/en-in/careers/ai-policy-for-recruitment
- **Guard** interview guidelines: candidate confirms they are not recording or using any AI bot, transcription service or note-taking application; interviewer may pause or end the interview. **[secondary: search summary; https://www.guard.com/careers/interview-guidelines/ returned 403]**
- Harvard bans third-party bots and requires attendee permission for approved ones (CNBC; about bots, not device capture).
- "Violating employer policies can end your candidacy even where recording is technically legal." **[secondary: search summary of an advice blog]**
- Detection: no source showed any tool that detects a device-capture notetaker on the candidate's machine. Recall states "There is no recording indication". Interview-proctoring vendors (Honorlock, CodeSignal) describe locking down or flagging non-exam applications in proctored assessments, which could catch a desktop app or extension in a locked-down test, but nothing names notetakers. **[not confirmed either way]**
- Interviewers tend to treat any candidate-side AI as cheating (earlier note, section 5). A silent notetaker discovered later carries that risk.

### What this means for the product **[inference]**
1. Notice on by default, not off: a spoken line the candidate reads out and/or an automatic chat message ("I'm using Kaam to take notes of this call for my own use. OK?"), with a logged yes/no tap before capture starts. Notion's play-a-voice-message option is a useful precedent.
2. Never market invisibility.
3. No training on transcripts; delete audio after transcription; short transcript retention; one-tap delete.
4. A "mic only" mode (the candidate's own answers) for interviews where the other side says no or the employer bans recording. It still supports self-review.
5. Ask where the interviewer is located; hard-stop or force explicit consent for all-party places.
6. Indian privacy counsel sign-off on the fiduciary question before launch.

---

## 6. India device reality

- All web traffic, India, Nov 2026 (StatCounter): mobile **83.81%**, desktop **15.58%**, tablet 0.62%. https://gs.statcounter.com/platform-market-share/desktop-mobile-tablet/india
- Desktop OS, India, Nov 2026 (StatCounter): Windows **79.65%**, Linux 14.16%, macOS 3.29% + OS X 2.47% (about 5.8% Apple together), ChromeOS 0.43%. https://gs.statcounter.com/os-market-share/desktop/india (The Linux figure looks high; it is what the page shows.)
- These are page-view shares for all internet users, not job seekers.
- Device used for remote interviews in India: no survey found. Old adjacent data only: ManpowerGroup 2017 (70% of Indian candidates wanted to apply via smartphone apps), BCG 2015. **[secondary, dated; not confirmed]**
- Share of Indian job seekers on desktop vs mobile: **[not confirmed]**. White-collar and tech interviews are plausibly laptop-heavy; entry-level and blue/grey-collar plausibly phone-heavy **[inference]**. Ask our own users at onboarding.
- Implications: Windows first; a macOS app serves about 6% of desktops (and Recall's SDK would serve only the Apple Silicon part of that); the phone fallback matters more here than for Granola's market.

---

## 7. Costs

One-off / annual

| Item | Cost | Source |
|---|---|---|
| Chrome extension | Dev registration fee **[not confirmed]**; no signing | — |
| Apple Developer Program (macOS app) | US$99/year | https://developer.apple.com/programs/whats-included/ |
| Windows OV code-signing certificate (Indian entity) | US$150 to 300/year | https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options |
| Azure Artifact Signing | US$9.99/month, **not available to Indian organisations** | same |
| Microsoft Store (MSIX) | Free signing | same |
| Engineering | Not estimated | — |

Per one-hour interview (list prices; speech-to-text figures from the earlier note)

| Stack | Capture | Speech-to-text | Total before LLM summary |
|---|---|---|---|
| Own extension or app + Sarvam batch with diarization | 0 | ₹35.40 | **₹35.40** |
| Own + Sarvam real-time | 0 | ₹29.40 | **₹29.40** |
| Own + Deepgram Nova-3 multilingual, pre-recorded | 0 | $0.31 | **$0.31** (double if two channels are billed separately, **[not confirmed]**) |
| Recall Desktop SDK + Recall transcription | $0.50 | $0.15 | **$0.65** ($0.40 on startup programme) |
| On-device Whisper | 0 | 0 | **0** (quality and speed not confirmed) |

LLM summary cost not researched.

---

## 8. Blockers and open risks

1. Vendor liability is now being tested in court against the closest comparable product (Granola). Defaults (notice off, training on) are what the complaint attacks.
2. DPDP: we likely hold the interviewer's personal data without their consent. No legal commentary found.
3. Employer bans exist in writing (Thoughtworks India). A candidate caught may lose the offer.
4. Mobile: no capture possible on iOS or Android; ~84% of Indian traffic is mobile.
5. Extension misses Zoom/Teams desktop apps; candidate must join in the browser.
6. Windows signing: cheap Microsoft route closed to Indian organisations; SmartScreen warnings for early installs regardless.
7. Echo on laptop speakers and unnamed interviewers reduce transcript quality.
8. Recall SDK: no Intel Macs, no India region, vendor says no recording indication.

---

## 9. Not confirmed

1. `tabCapture` actually capturing Meet, Zoom web and Teams web audio (inferred from the API; needs a one-day prototype), and behaviour in Edge, Brave and Arc.
2. How an MV3 extension obtains microphone permission; Chrome Web Store registration fee; whether reviewers treat tab audio as sensitive.
3. Safari `tabCapture`; Firefox status is from a search summary of the Bugzilla bug.
4. Chrome on macOS system audio via `getDisplayMedia` (third-party test says Chrome 141+/macOS 14.2+; MDN says tab only). Exact picker wording and audio checkbox per OS.
5. macOS and Windows recording indicators for system-audio capture.
6. Electron system audio on macOS (two Electron pages disagree); Tauri system-audio support; Electron auto-update details.
7. That Apple notarisation requires the paid programme (standard, but not on the page fetched).
8. Any desktop-capture SDK other than Recall; Recall's Mobile Recording SDK.
9. iOS: no primary Apple statement that third-party apps cannot capture another app's call audio (confirmed only through Granola and Notion help pages). Android: that Meet/Zoom/Teams use the voice-communication usage.
10. How vendors handle echo; whether Deepgram bills multichannel per channel.
11. On-device Whisper speed and Hinglish accuracy on 8 GB Windows laptops; WebGPU Whisper in the browser.
12. Jamie and Krisp storage details (vendor blogs via search summary).
13. DPDP: whether the personal-use exemption extends to a platform acting for the candidate; commencement dates; any Indian ruling or regulator view on notetakers or interview recording.
14. EU country rules (Germany, France, Austria, Spain) from primary statutes.
15. Details and status of *Chamberlain v. Granola* beyond one law-firm alert and CNBC; the complaint itself was not read. Otter schedule and Fireflies suit are from search summaries.
16. Guard's interview policy (403). Any regulator statement on no-bot notetakers.
17. Whether any tool detects candidate-side capture.
18. Device split for Indian job seekers and for remote interviews in India.
19. LLM summary cost; USD to INR conversion.
