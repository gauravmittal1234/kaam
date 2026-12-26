# Phase 8a notes: notetaker extension (merged)

Merged on 26 Dec 2026 into `docs/DECISIONS.md` (decisions 119 to 132), `docs/PENDING.md` and `docs/BUILD_LOG.md` (section "Phase 8a"); those files are now the ones to read and change.

Written 26 Dec 2026 by the phase that built `extension/`. These three sections are in the formats of `docs/DECISIONS.md`, `docs/PENDING.md` and `docs/BUILD_LOG.md` and are meant to be merged into them, with numbers added then. Plan: `docs/plans/08a-notetaker-extension.md`.

## For DECISIONS.md: decided on the founder's behalf (review these)

| # | Decision | Why | Easy to change? |
|---|---|---|---|
| | The extension asks for one permission beyond the four named in the brief: `scripting`. Full list: `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting`, plus the Rolish origin as the only host. | The on-page recording sign must be put on the call tab. In Manifest V3 the only ways are `scripting` (used only on the tab the candidate clicked on) or a content script on every site, which the brief forbids. `scripting` adds no install warning. | Yes, but dropping it means no on-page sign |
| | Sign-in is a pairing code: Rolish shows the signed-in candidate an 8-character, single-use, 10-minute code; the candidate types it into the extension, which receives a token that works only on the notetaker endpoints, lasts 90 days and can be removed from either side. | The extension never sees a password or an email code, and a lost token cannot open the account. | Yes |
| | The two sides of the call are recorded as two separate series of files (`tab` = the others, `mic` = the candidate), never mixed. Each 30-second chunk is a complete WebM/Opus file. | The server can tell speakers apart without guessing, and one lost chunk does not damage the rest. | Costly later: the server is built against it |
| | If the employer linked to the interview forbids notetakers, the extra "start anyway" tick is required in both modes, including "My voice only". The warning suggests taking notes by hand. | The written ban found in the research covers any personal notetaker or recording tool, not only recording the interviewer. | Yes |
| | When the employer check cannot be made (no interview linked, server unreachable), the extension shows a neutral "could not check" note and does not block. The server checks again when the session is created and refuses if it knows of a ban and no override was given. | Fail safe as the brief asks, without letting a network blip skip a known ban. | Yes |
| | Audio that could not be uploaded when the candidate stops (no connection, or the token was removed) stays on the computer for at most 24 hours while the extension keeps trying, then is deleted. The candidate can delete it sooner with one click. Once everything is confirmed, nothing is left. | "Nothing kept after stop" read literally would throw away an interview whenever the Wi-Fi dropped at the last minute. | Yes: one constant (`KEEP_UNSENT_MS`) |
| | If the recording sign can no longer be shown on the call tab (the tab moved to another site), recording pauses itself until the candidate opens the popup on that tab again. | The sign is a requirement, so recording without it is not allowed to continue. | Yes |
| | If the browser or the recorder dies mid-interview, capture is not restarted automatically. What was already saved is uploaded and the session is closed as "interrupted". | Chrome needs a fresh click to capture a tab, and capture must never start by itself. | No (browser rule) |
| | The extension stops by itself after four hours of recording. | A forgotten recording should not run for a day. | Yes |
| | The extension sends only which call site the tab was on (Meet, Zoom, Teams, other), never the tab's address or title. A tab that is not a known call site gets a gentle note but is not blocked. | Meeting links are personal; other call tools exist. | Yes |
| | The Rolish address is fixed when the extension is built and is the only address its pages may connect to (host permission and content security policy). | The browser itself then enforces "audio goes only to Rolish". | Yes: a build setting |
| | Deleting a recording from the extension asks the server to delete the session, its audio and any transcript already made. If that request fails it is retried on later wake-ups. | A delete the candidate asked for must not be lost to a network error. | Yes |
| | The notice wording is exactly the line from the brief, versioned (`NOTICE_VERSION = 1`); the consent record carries its SHA-256 and whether "Copy" was pressed. "Copied" is information only: the extension cannot know the line was pasted. | Honest logging: we record what the candidate confirmed, not what we cannot see. | Yes: bump the version when the text changes |
| | Fonts are not bundled: the popup names Bricolage Grotesque and Inter and falls back to the system font. | Keeps the package small and avoids shipping font files; no font is ever downloaded. | Yes |

## For PENDING.md

### Accounts and keys

- [ ] **Run `extension/MANUAL_TEST.md` on real calls** (about 45 minutes, needs a second person): Google Meet, Zoom web client and Teams web, in Chrome and ideally Edge. Tab audio has never been captured in any test; until this is done the notetaker's main function is unproven.
- [ ] **Chrome Web Store listing** (nothing was published). Needed: a Chrome Web Store developer account (one-time US$5 fee, verified email, and for a company listing a verified publisher); the production Rolish address to build with (`ROLISH_ORIGIN`); a public privacy policy page; the store's privacy form (single purpose, a justification for each of `tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting` and the host permission, and the data-use declarations for audio and account data); screenshots and a 128-pixel icon (a placeholder icon is in `extension/static/icons/`); then Google's review, which is slower for audio-capturing extensions. Edge Add-ons is a separate, similar listing.
- [ ] The final product name: "Rolish" appears in the extension's name, popup and recording sign.

### Company and legal

- [ ] A lawyer's view on the notetaker before real users: the notice wording, the logged confirmation, all-party-consent places (California, Germany and others in the research note), and Rolish's position under the DPDP Act as holder of the interviewer's voice and words.
- [ ] The list of employers that forbid candidate notetakers: who maintains it and what counts as a source. The research note has one named employer with a written ban; the server phase needs the first entries.
- [ ] Terms with the transcription provider that forbid training on the audio and allow deletion right after transcription.

### Product decisions to confirm

- [ ] Keeping unsent audio on the computer for up to 24 hours (see the decision above), or delete at stop no matter what.
- [ ] Whether "My voice only" should also need the override tick when the employer forbids notetakers (built: yes).
- [ ] Whether to restrict the notetaker to known call sites (built: any tab, with a note).

## For BUILD_LOG.md

## Phase 8a: Interview notetaker, browser extension (26 Dec 2026)

Plan: `docs/plans/08a-notetaker-extension.md`. Client half only; nothing under `app/` was touched.

### Built

- **`extension/`**: a Manifest V3 extension for Chrome and Edge 116+, TypeScript strict, esbuild, own `package.json` with pinned versions, ESLint and Prettier matching `app/`, Vitest, Playwright.
- **Contract** (`src/contract.ts`, `API_CONTRACT.md`): eight endpoints under `/api/notetaker/v1`, Zod schemas, limits, error codes, and the server's duties (consent record kept, audio deleted after transcription, no training use).
- **State machine** (`src/machine.ts`): idle, consent, recording, paused, stopping, uploaded.
- **Consent gate** (`src/consent.ts`): Start needs "I have told the other participants" or "My voice only", the employer override when the employer forbids notetakers, and the microphone. Enforced in the popup, in the controller and in the contract schema.
- **Recorder** (`src/recorder.ts`): one MediaRecorder per track, rotated every 30 s with the new run starting before the old one stops; tab audio is played back to the candidate; pause, stop, four-hour limit.
- **Uploader** (`src/uploader.ts`, `src/chunk-store.ts`): chunks go to IndexedDB first, upload oldest first with idempotency keys, retry with backoff, and are deleted locally on confirmation.
- **Controller** (`src/controller.ts`): pairing, start, pause, resume, stop, delete, and recovery after a worker restart, a dead recorder or a browser restart. State in `chrome.storage.session`; token in `chrome.storage.local`.
- **UI**: popup (connect, consent, recording, sending, done), a microphone permission page, toolbar badge, and an on-page recording sign with Pause and Stop on the call tab only. Brand tokens, plain words, keyboard usable.
- **Mock server** (`test/mock-server.ts`): a full in-memory implementation of the contract, used only by tests and by `npm run mock` for manual testing.

### Verified, and how

- `npm run lint`, `npm run typecheck`, `npm test` (226 unit tests) and `npm run build` pass in `extension/`.
- `npm run test:e2e`: three Playwright tests load the real build into headless Chromium. They cover the popup, pairing, the consent gate, keyboard use, and one complete "My voice only" run with Chromium's fake microphone against the mock server (permission page, offscreen recording, IndexedDB, upload, finish, nothing left behind, badge and sign).
- Uploader and API client tests run over real HTTP to the mock server on 127.0.0.1; Chrome APIs and IndexedDB are faked in unit tests.

### Left out or not verified

- **Tab audio was never captured, in any test, and the extension has never been on a real call.** Chrome refuses tab capture without a real click on the toolbar icon ("Extension has not been invoked for the current page"). Meet, Zoom web and Teams web are untested; `extension/MANUAL_TEST.md` is the script.
- Not verified: that the others stay audible during capture; that the stream id can be requested from the service worker after the consent step (fallback noted in the manual test); Edge.
- The real server does not exist yet. Not published to any store.
- Not built: echo removal beyond the browser's own, a movable recording sign, bundled fonts, more than one interview at a time, desktop apps, phones.

### Notes for later phases

- The server phase implements `extension/API_CONTRACT.md` and can copy `extension/src/contract.ts` unchanged. It also needs two pages: `/notetaker/connect` (shows a pairing code, lists paired browsers with "remove") and `/notetaker` (finished notes).
- Endpoints: `POST /pair`, `POST /token/revoke`, `GET /interviews`, `GET /employer-check`, `POST /sessions`, `PUT /sessions/:id/chunks/:track/:seq`, `POST /sessions/:id/finish`, `DELETE /sessions/:id`.
- Each chunk is a standalone WebM/Opus file; `tab` is the others, `mic` is the candidate; `X-Chunk-Start-Ms` lines the tracks up.
- `test/mock-server.ts` shows the expected behaviour for every status code and is a good source for the server's own tests.
- Build for a given server with `ROLISH_ORIGIN=<origin> npm run build`; the default is `http://localhost:3100`.
