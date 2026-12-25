# Interview notetaker bot: technical feasibility notes

Researched 25 December 2026. Every fact below was read on the linked page on that date unless it is tagged **[not confirmed]** or **[secondary]**. Prices are list prices in the vendor's currency. No INR conversion of USD prices was verified.

Decision already made and not reopened here: a visible, named bot joins the call as a participant.

---

## 0. Short answer

- Buildable with an off-the-shelf meeting-bot API. All-in cost is roughly **US$0.45 to $0.80 per one-hour interview** (bot + transcription), before the LLM summary.
- The cost is not the risk. The risk is **admission**: in a job interview the employer hosts the meeting, and on all three platforms the host (or the host's IT admin) decides whether a bot gets in.
  - **Zoom** is the hardest. Since March 2026 a Meeting SDK bot joining another account's meeting needs a token tied to a Zoom user who is in the meeting, the app needs Zoom app review, and Zoom's own Meeting SDK page now says the SDK "does not support bots or AI notetakers".
  - **Teams** now detects external bots and, by default, holds them in the lobby with a warning for the organiser. Admins can block them outright.
  - **Google Meet** bots join as anonymous guests who must be admitted by someone in the host's organisation; hosts can switch off "ask to join", which auto-declines the bot.
- Google's Meet Media API (the official media route) is being shut down on 15 January 2027. It is not an option.

---

## 1. Meeting-bot providers

### Summary table

| Provider | Bot price / recording hour | Transcription | Platforms | Speaker labels | Real-time | Regions | Source |
|---|---|---|---|---|---|---|---|
| Recall.ai | $0.50 (PAYG); startup programme $0.25 for first 10,000 h; first 5 h free | Built-in $0.15/h; or third-party providers | Zoom, Meet, Teams, Webex, GoTo, Slack Huddles | Yes, per-participant audio streams on Zoom/Meet/Teams | Yes | US West, US East, EU (Frankfurt), Asia (Tokyo). No India | https://www.recall.ai/pricing , https://docs.recall.ai/docs/regions |
| Meeting BaaS | 1 token/h; token = $0.50 down to $0.35 by pack size; 8 h free | Gladia +0.25 token/h; own key +0.05 token/h | Zoom, Meet, Teams | Yes ("including speaker diarization") | Yes (streaming +0.10 to +0.20 token/h; page inconsistent) | "Multi-zonal data residency" listed as coming soon, Enterprise only | https://www.meetingbaas.com/en/pricing |
| Skribby | $0.35/h, billed per minute | Bundled per model: $0.39 to $1.36/h all-in (table below); own key allowed | Zoom, Meet, Teams | Depends on model (diarization flag per model) | Yes (+$0.05/h, free on realtime models) | Not stated | https://skribby.io/pricing |
| Vexa | $0.30/bot-h hosted; $0 self-hosted (Apache 2.0) | +$0.20/h ("$0.50/hr all-in") | Meet, Teams, Zoom | [not confirmed] | Yes | Self-host = wherever you run it | https://vexa.ai/pricing |
| Attendee | $0.50/h, volume down to $0.35; 5 h free; self-host on Enterprise | No separate price on the pricing page; repo says Zoom transcription needs your own Deepgram key | Zoom confirmed in repo; Meet/Teams status unclear from the README as fetched | Yes (`speaker_name`, `speaker_uuid`) | Partial transcripts during the meeting | Self-host possible | https://attendee.dev/pricing , https://github.com/attendee-labs/attendee |
| Nylas Notetaker | Plans: Free 5 h; Essentials $15/mo incl. 10 h then $0.80/h; Pro $49/mo incl. 70 h then $0.70/h ($0.65 annual) | Included (transcription, recording, AI summaries, action items) | Meet, Teams, Zoom | [not confirmed] | [not confirmed] | [not confirmed] | https://www.nylas.com/pricing/ |

### Recall.ai detail
- Pricing page, verbatim: "$0.50/hr of recording"; transcription "$0.15/h"; "7 days of free storage for every recording", then "$0.05 per hour of recording retained for 30 days"; "your first 5 hours of recording are free"; startup programme "$0.25 per hour for their first 10,000 hours". https://www.recall.ai/pricing
- Residency: "Choose between US, EU or JP data residency." Regions are "completely separate deployments". Base URLs: us-west-2, us-east-1, eu-central-1, ap-northeast-1 (Tokyo, labelled APAC). **No India region.** https://docs.recall.ai/docs/regions
- Speaker labels: default "perfect diarization" "transcribes each participant's audio stream separately"; supported on Zoom, Teams and Meet. Cost note: real-time roughly 1.8x standard transcription credits, async 0.6x to 1.2x. Does not separate two people on one microphone. https://docs.recall.ai/docs/diarization
- Real-time: supported; providers include Recall's own, ElevenLabs, AssemblyAI, Deepgram, AWS Transcribe, Rev, Speechmatics, Gladia, xAI, Soniox. Google Cloud STT is not supported for real-time bot transcription. Each event carries a participant object (name can be null). https://docs.recall.ai/docs/bot-real-time-transcription.md
- Consent tooling: the docs index lists only a chat-message page (send and pin a notice) for consent. https://docs.recall.ai/docs/sending-chat-messages.md (listed in https://docs.recall.ai/llms.txt; page body not read)
- Terms: the terms page read does **not** contain an express "you may embed this in your product" clause, and it bars use "for timesharing or service bureau purposes or otherwise for the benefit of a third party". Recall is sold as an API for building products, so this is almost certainly covered by an order form or DPA, but it is **[not confirmed]**. Ask Recall in writing. https://www.recall.ai/terms

### Skribby all-in prices (bot + model, per hour) relevant to us
Soniox v6 Async $0.45 (diarization); AssemblyAI Universal $0.52; AssemblyAI Universal-3.5 Pro $0.58; Deepgram Nova-3 $0.67; Gladia $0.67; Google Chirp 3 $1.31. Add-ons: video +$0.05/h, 1-year storage +$0.05/h (default one week). Sarvam is not on the list; "Bring Your Own Key" is offered. https://skribby.io/pricing

### Embedding in our own product
- Nylas lists "bot whitelabeling", "custom meeting announcements" and "custom avatars" on every plan, which is an explicit embed-and-rebrand offer. https://www.nylas.com/pricing/
- Vexa is Apache 2.0, "self-host forever", "no licence fee". https://vexa.ai/pricing
- Recall, Meeting BaaS, Skribby, Attendee: all are developer APIs for this purpose, but an express embedding/white-label clause in their terms was **[not confirmed]**.
- Attendee's licence was **[not confirmed]** (the repo page fetched did not show the LICENSE text).

---

## 2. Platform rules: what stops the bot joining another company's meeting

### Google Meet
- How a bot joins: "By default, Google Meet bots need to be manually admitted into calls and will be an 'anonymous' user." "Any signed in participant in the host's Google Workspace can let the bot in." Signed-in bots "are still subject to any waiting room settings enabled by the host". https://docs.recall.ai/docs/google-meet
- Host can switch knocking off: "Meeting hosts can now control who can request to join a meeting", by clearing "Anyone with the meeting link can ask to join" on Trusted or Restricted meetings. "There is no admin control for this feature." Rolled out from 12 June 2025. https://workspaceupdates.googleblog.com/2025/06/google-meet-host-management-control-for-asking-to-join-a-meeting.html
- Effect on bots: with that box unticked, "all anonymous participants and participants not on the calendar invite" "will be automatically declined". Recall has a `google_meet_bot_blocked` failure code. A separate error fires when the meeting "requires all participants to be signed in to Google accounts" (Workspace admin setting). Workaround: a signed-in bot whose "email address has been added to the meeting invite", which needs the employer to invite the bot's address. https://docs.recall.ai/docs/google-meet-faq.md
- New admit flow (Mar to Apr 2026): join requests are split into two queues; for the second queue "the default action ... is to deny entry". Google does not say what puts a request in the second queue; whether bots land there is **[not confirmed]**. https://workspaceupdates.googleblog.com/2026/02/safeguarded-guest-admit-flow-in-google-meet.html
- Admin controls: Google's admin page lists no dedicated "block bots" switch. It suggests blocking app domains in Chrome, asking the vendor to block the organisation, blocking API access, and making Restricted the default so anyone "who hasn't been invited must ask to join". "If you see a third-party app in a meeting, you can remove it like any other participant." https://knowledge.workspace.google.com/admin/support/troubleshooting/external-apps-are-recording-meet-meetings
- Meet Media API: launched to Developer Preview 24 Feb 2025; on 28 Oct 2026 Google announced "we have decided to wind down the Google Meet Media API and permanently turn down its endpoints on January 15, 2027." https://developers.google.com/workspace/meet/release-notes
  - While it existed it required the Cloud project, the OAuth principal and all participants to be enrolled in the Developer Preview, and someone from the host's organisation to consent. **[secondary: search summary of developers.google.com pages; the overview page itself returned 404 when fetched]**

### Zoom
- Zoom's Meeting SDK landing page, verbatim: "The Meeting SDK is designed for human use cases and does not support bots or AI notetakers." and "To build an AI notetaker application or access realtime media, use Zoom RTMS (Real-time media streams)." https://developers.zoom.us/docs/meeting-sdk/
- OBF tokens: "AI agents, bots, and other non-human users can use the Meeting SDK" with an On-Behalf-Of token. "An AI agent or bot can only join a meeting or webinar once its associated owner is in the meeting or webinar" and "must leave when its owner leaves". Token "expires after 2 hours". "All apps must go through app review in order to access meetings or webinars hosted outside the developer account." https://developers.zoom.us/docs/meeting-sdk/auth/obf/
- Date: "Starting March 2, 2026, all apps joining external meetings must be attributed to a specific user." Three paths: RTMS, OBF, ZAK. For notetakers Zoom says RTMS "is the clearest fit"; OBF "is not a fit for large scale automation or data driven analytics use cases". https://developers.zoom.us/blog/app-attribution-path/ (Recall's blog gives 23 Feb 2026 as the date: https://www.recall.ai/blog/zoom-obf)
- The two Zoom pages contradict each other on whether an OBF notetaker bot is allowed. Developers asked Zoom directly in Nov and Dec 2026; neither thread has a Zoom staff answer. https://devforum.zoom.us/t/is-a-visible-obf-meeting-sdk-notetaker-allowed-or-must-ai-notetakers-use-rtms/148178 , https://devforum.zoom.us/t/linux-meeting-sdk-notetaker-with-an-obf-token-eligible-for-marketplace-review-given-the-usage-policy/148616
- What OBF means for us: the candidate is the "owner". The candidate needs a Zoom account, must authorise our Zoom app (scope `user:read:token`), and must already be in the interview before the bot joins; the bot drops when they leave. Our Zoom app must pass Zoom review. https://www.recall.ai/blog/zoom-obf
- Recall's Zoom overview still says bots "only require a meeting URL to join Zoom calls", with no mention of OBF. Whether Recall's default Zoom bot avoids the Meeting SDK (and so the OBF rule) is **[not confirmed]**. https://docs.recall.ai/docs/zoom-overview
- Host-side blocks: waiting room ("Only participants with the host and co-host role can let participants in"); "Only Authenticated Users can Join" fails the bot with `meeting_requires_sign_in`; passcode must be in the link. https://docs.recall.ai/docs/zoom-faq
- Recording consent prompt: Recall's FAQ says the Zoom consent disclaimer "can only be customized at the organization level". https://docs.recall.ai/docs/zoom-faq . That the bot must get recording permission from the host before it can capture audio, and that the prompt cannot be suppressed, is **[secondary: Recall blog and Zoom forum threads surfaced in search, not read in full]**.
- RTMS: "a data pipeline that gives your app access to live audio, video, and transcript data from Zoom meetings" without a bot participant. "To use RTMS, you'll need credits on your account." https://developers.zoom.us/docs/rtms/ . RTMS has no visible participant, which conflicts with the visible-bot decision, and whether a non-host guest can start it in an employer-hosted meeting is **[not confirmed]** (a Recall employee on Zoom's forum says "the host org controls whether your app can access content": https://devforum.zoom.us/t/pricing-feasibility-validation-rtms-vs-linux-sdk-for-external-meeting-capture/141332). RTMS per-minute price **[not confirmed]** (forum posts quote about $0.01/min stream, $0.02/min with transcript).

### Microsoft Teams
- Bots join via the web client and "must be admitted from the lobby" by default; Recall recommends "telling the meeting host in advance that a notetaker will attend". Bots show an "Unverified" label by default. https://docs.recall.ai/docs/microsoft-teams , https://docs.recall.ai/docs/microsoft-teams-bots-faq.md
- New admin policy (Microsoft Learn, updated 24 Nov 2026), "Manage external bots and their access to meetings", PowerShell `ExternalBotAccessMode`:
  - `AllowBots` (do not detect)
  - `RequireApprovalWhenDetected` (**default**): "Detected bots are placed in the meeting lobby regardless of the meeting's lobby configuration." Organisers see "additional information and warnings".
  - `BlockDetectedBots`: "Detected external bots are automatically blocked from joining meetings. They can't be admitted by meeting organizers or other participants."
  - Detection uses "infrastructural and behavioral signals". Vendors can register in a "bot identification program"; registered bots show under **Waiting**, unregistered ones under **Suspected threats**. "Some bots may not be detected."
  - https://learn.microsoft.com/en-us/microsoftteams/manage-external-bots
- Whether Recall or any other provider has registered with Microsoft's bot identification programme is **[not confirmed]**.

### Net effect for an interview hosted by the employer
1. The bot never gets in silently. The interviewer (or their co-host) must click admit on all three platforms.
2. An IT admin can make admission impossible: Teams `BlockDetectedBots`; Meet "signed-in users only" or knocking off; Zoom authenticated-users-only.
3. On Zoom there is also a platform-policy question that Zoom has not answered publicly.
4. Expect a meaningful share of interviews where the bot does not get in. No published admission-rate figure was found. **[not confirmed]**

---

## 3. Speech-to-text for Indian English and Hindi-English mixed speech

| Provider | Indian English | Hindi | Hindi-English code-switch | List price per audio hour | Diarization | Source |
|---|---|---|---|---|---|---|
| Sarvam (Saaras v4) | `en-IN` | `hi-IN` | Yes: `codemix` mode, "English words in English and Indic words in native script" | ₹29.40 (₹0.49/min, real-time and batch); ₹35.40 batch with diarization | Batch API only | https://www.sarvam.ai/api-pricing , https://docs.sarvam.ai/api-reference-docs/getting-started/models/saaras |
| Deepgram Nova-3 | `en-IN` listed | `hi` listed | `multi` covers "English, Spanish, French, German, Hindi, Russian, Portuguese, Japanese, Italian, and Dutch" | Monolingual: $0.26 pre-recorded ($0.0043/min), $0.29 streaming. Multilingual: $0.31 pre-recorded ($0.0052/min), $0.35 streaming | Included pre-recorded; +$0.12/h streaming | https://deepgram.com/pricing , https://developers.deepgram.com/docs/models-languages-overview , https://developers.deepgram.com/docs/multilingual-code-switching |
| AssemblyAI | [not confirmed on page] | [not confirmed on page] | Claims lead on "code-switched speech (6.20%, 15 systems)"; language pair not stated | STT-3.7 $0.21 pre-recorded, $0.30 streaming; Universal-2 $0.15 | +$0.02/h async; +$0.12/h streaming | https://www.assemblyai.com/pricing |
| Google Cloud STT v2 | [not confirmed on page] | [not confirmed on page] | [not confirmed] | $0.96 ($0.016/min) standard; $0.18 dynamic batch | [not confirmed] | https://cloud.google.com/speech-to-text/pricing |

Hourly figures are per-minute list prices multiplied by 60.

Published accuracy:
- Sarvam: about 19.3% WER for Saaras v3 on a 10-language IndicVoices subset, claimed ahead of Deepgram Nova-3, GPT-4o Transcribe, ElevenLabs Scribe v2 and Gemini 3 Pro. **[secondary: search summary of Sarvam's v3 blog https://sarvam.ai/blogs/asr; vendor's own claim, not independent]**
- Sarvam Saaras v4 post (25 Sep 2026): claims lowest average WER on seven English sets including Svarah (Indian-accented English) and state of the art on 22 Indian languages, but the numbers are in charts, not in the text read. https://www.sarvam.ai/blogs/saaras-v4
- AssemblyAI: 6.20% on "code-switched speech"; dataset and language pair not given. https://www.assemblyai.com/pricing
- No independent Hinglish interview-speech benchmark was found. **[not confirmed]** Run our own test on 10 to 20 recorded mock interviews before choosing.

Practical note: Recall's separate-stream diarization gives speaker names from the platform, so STT-side diarization is not needed when the bot route is used. Sarvam is not a built-in provider at Recall or Skribby; it would run as a post-call batch job on the downloaded audio.

---

## 4. Consent and law

Not legal advice. Get an Indian privacy lawyer to sign off before launch.

### India: recording a call you are party to
- *Vibhor Garg v. Neha* (Supreme Court, 14 July 2025, 2025 SCC OnLine SC 1421): a spouse's covert recording of their own conversation was held admissible in matrimonial proceedings. The ruling turns on spousal privilege under the Evidence Act, not on a general right to record. https://www.scconline.com/blog/post/2025/10/22/covert-voice-recording-matrimonial-disputes-privacy-infringement-dpdpa/
- Commentary commonly describes India as effectively one-party consent, tracing to *R.M. Malkani* (1973); some 2026 High Court rulings (Telangana, Chhattisgarh) treated secret spousal recordings as an Article 21 privacy breach. **[secondary: search summaries of Mondaq, Verdictum and others; judgments not read]**
- No Indian statute or ruling specific to recording a job interview was found. **[not confirmed]**

### India: DPDP Act
- Voice is personal data when ss. 2(h) and 2(t) are read together, so recording a voice is "processing personal data" (SCC Times authors' reading). Same source as above.
- s. 3(c)(i): the Act does not apply to "personal data processed by an individual for any personal or domestic purpose". The authors argue this covers a recording kept within a private circle, and that once it is put to another use the recorder "steps into the shoes of a data fiduciary" and owes a s. 5 notice. Same source.
- Applied to us (my reasoning, not a source): the exemption is for the individual candidate. Our company runs the bot, stores the audio and generates the summary for commercial purposes, so we are most likely a data fiduciary for the interviewer's voice and words and would need the interviewer's consent after notice, or another lawful ground. **[not confirmed by any legal commentary on notetakers; none was found]**
- Status: Act and DPDP Rules 2025 notified 13 Nov 2025, coming into force in phases. **[secondary: search summary of law-firm pages]** The official Act PDF on meity.gov.in returned 403, so section wording above is from the SCC Times article, not the gazette text.

### Outside India
- US all-party consent states per Mayer Brown (June 2026): California, Connecticut, Florida, Illinois, Maryland, Massachusetts, Michigan, Montana, Nevada, New Hampshire, Pennsylvania, Washington. Federal law is one-party. https://www.mayerbrown.com/en/insights/publications/2026/06/ai-notetakers-productivity-tool-or-emerging-legal-risk
- EU: GDPR likely applies if participants are in Europe; some member-state laws require consent or criminalise unauthorised recording; under the EU AI Act, tools used for recruitment may be "high-risk". Same source.
- Litigation: *In re Otter.AI Privacy Litigation*, No. 5:25-cv-06911 (N.D. Cal., filed 15 Aug 2025), alleging recording without participant permission. Same source.
- Relevance: Indian candidates interviewing with US or EU employers will hit these rules. Apply the strictest standard.

### Consent practices used by established notetakers
- Visible named participant that anyone with remove rights can eject (Google: "you can remove it like any other participant"). https://knowledge.workspace.google.com/admin/support/troubleshooting/external-apps-are-recording-meet-meetings
- Chat notice sent and pinned on join (Recall supports this). https://docs.recall.ai/llms.txt
- Custom meeting announcements and custom bot name/avatar (Nylas). https://www.nylas.com/pricing/
- Employer-side recruiting tools make recording opt-in for the candidate: Greenhouse "The candidate must provide consent for interview recording and transcription"; Ashby keeps recording disabled unless the candidate opted in before scheduling. **[secondary: search summaries of https://support.greenhouse.io/hc/en-us/articles/50523570982939 and https://docs.ashbyhq.com/ai-notetaker-recording-consent-management]**
- Fireflies: optional pinned chat message and pre-meeting email with a decline link; inviter is responsible for the right to record. **[secondary: search summary; the Fireflies page fetched did not contain this]**
- Mayer Brown's recommended practice: notice before recording covering purpose, retention and rights; affirmative consent from all participants; consent logs; apply the strictest jurisdiction. Link above.

Suggested minimum for us: bot named "Kaam Notetaker (for <candidate name>)"; pinned chat line on join stating it is recording for the candidate's own notes; candidate prompted to ask the interviewer aloud; bot leaves on a chat command or when removed; a pre-interview email template the candidate can send to the recruiter; no training on recordings; short default retention.

---

## 5. How interviewers and employers react

- No documented case was found of a candidate bringing their own AI notetaker to an interview, of an interviewer refusing one, or of an employer policy that bans candidate-side notetakers. Two searches. **[not confirmed either way]**
- Adjacent evidence:
  - Microsoft frames external notetaker bots as a security problem: they may "record or transcribe meetings without participant awareness" and "introduce compliance, privacy, and data leakage risks", and the default policy now holds them in the lobby. https://learn.microsoft.com/en-us/microsoftteams/manage-external-bots
  - Google publishes an admin troubleshooting page titled "External apps are recording Meet meetings" that calls it "a security risk". https://knowledge.workspace.google.com/admin/support/troubleshooting/external-apps-are-recording-meet-meetings
  - Recruiters "generally agree that it's inappropriate — even deceptive — for candidates to use AI when answering questions" (Built In, Feb 2026). That is about live answer assistants, but a candidate-side bot may be read the same way. **[secondary: search summary of https://builtin.com/articles/ai-job-interview-cheating-debate]**
  - Employers increasingly record interviews themselves (Greenhouse Notetaker, Ashby AI Notetaker), with candidate consent. Links in section 4.
- Read-across: the realistic downside is that the interviewer declines the bot, or quietly marks the candidate down for bringing one. This is the largest product risk and has no data behind it. Worth a small survey of Indian recruiters before building.

---

## 6. Cost per one-hour interview (list prices)

| Stack | Bot | Transcription | Total |
|---|---|---|---|
| Recall + Recall transcription | $0.50 | $0.15 | **$0.65** ($0.40 on startup programme) |
| Meeting BaaS + Gladia | 1.25 tokens | included in tokens | **$0.44 to $0.63** |
| Skribby + Soniox v6 async | bundled | bundled | **$0.45** |
| Skribby + Deepgram Nova-3 | bundled | bundled | **$0.67** |
| Vexa hosted | $0.30 | $0.20 | **$0.50** |
| Nylas Notetaker (overage rate) | bundled | bundled, incl. summary | **$0.65 to $0.80** |
| Any bot at $0.35 to $0.50 + Sarvam batch with diarization | $0.35 to $0.50 | ₹35.40 | **$0.35 to $0.50 + ₹35.40** |

Not included: LLM summary cost (not researched), storage beyond the free window (Recall $0.05 per recording hour per 30 days), our own Zoom app review effort, engineering for the candidate OAuth flow.

---

## 7. Not confirmed

1. Whether Zoom permits a visible Meeting SDK notetaker bot with an OBF token at all (Zoom's own pages conflict; no staff answer).
2. Whether Recall's default Zoom bot is subject to the OBF rule, and what Recall customers must build for Zoom today (Recall's OBF doc page returned an empty body).
3. Whether a guest can use Zoom RTMS in an employer-hosted meeting; RTMS price.
4. Zoom's recording-permission prompt behaviour for bots (secondary sources only).
5. Whether any bot provider is registered in Microsoft's Teams bot identification programme.
6. Whether Meet's new second admit queue (default deny) catches notetaker bots.
7. Real-world admission rates for bots in employer-hosted meetings.
8. Express embedding/white-label rights in Recall, Meeting BaaS, Skribby and Attendee terms; Attendee's licence; Attendee's Meet/Teams support.
9. India data residency: no provider offers an India region; Recall's nearest is Tokyo. Whether DPDP rules require India storage for this data was not researched.
10. Independent accuracy numbers for Hinglish; Hindi/en-IN support for AssemblyAI and Google (not on the pricing pages read); Sarvam's WER figures (vendor claims, via search summary).
11. DPDP treatment of an interviewer's voice in a candidate-initiated recording: no legal commentary found; official Act text not fetched (403).
12. Indian case law beyond *Vibhor Garg* (secondary summaries only).
13. Fireflies, Otter and Fathom consent defaults from their own help pages.
14. Any direct evidence of employer reaction to candidate-side notetakers.
15. USD to INR conversion.
