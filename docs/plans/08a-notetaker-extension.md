# Phase 8a: Interview notetaker, browser extension (client half)

Written 26 Dec 2026. The server half (upload endpoint, transcription, summary, screens) is built later in `app/` against `extension/API_CONTRACT.md`. This phase touches nothing under `app/`.

Binding inputs: decision 11 (Chrome/Edge extension first), decision 12 (notice on by default, logged confirmation, audio deleted after transcription, no training, microphone-only mode), `research_notes/Technical feasibility/interview_notetaker_device_capture.md`.

## Shape

```
extension/
  package.json, tsconfig.json, eslint.config.mjs, .prettierrc, vitest.config.ts, build.mjs
  static/            manifest.template.json, popup.html, offscreen.html, permission.html, popup.css, icons/
  src/
    contract.ts      Zod schemas, paths, limits, error codes (the server copies this file)
    config.ts        the Rolish origin (build-time), chunk length
    machine.ts       pure state machine: idle, consent, recording, paused, stopping, uploaded
    consent.ts       notice text and version, SHA-256, the gate that decides whether Start is allowed
    api.ts           typed client; refuses any URL outside the Rolish origin; validates replies
    chunk-store.ts   ChunkStore interface, in-memory and IndexedDB implementations
    uploader.ts      ordered upload, retry with backoff, idempotency keys, delete-on-confirm, resume
    recorder.ts      one MediaRecorder per track (tab = others, mic = candidate), rotated per chunk
    controller.ts    background logic with injected Chrome APIs: pairing, start, pause, stop, abort, recovery
    messages.ts      message types between popup, worker, offscreen document and banner
    service-worker.ts, offscreen.ts, popup.ts, permission.ts, banner.ts   thin entry points
  test/              fake Chrome, mock server (tests only), unit tests, manifest test
  e2e/               Playwright smoke: real Chromium loads the unpacked build
  API_CONTRACT.md, MANUAL_TEST.md, README.md
```

## Key design points

1. **Where things live.** The service worker is disposable: it keeps the session state in `chrome.storage.session` and reloads it on every wake. The recording and the uploader live in the offscreen document, which survives worker restarts. A small marker (ids and times, no audio) in `chrome.storage.local` lets a browser restart find chunks still waiting in IndexedDB and finish sending them.
2. **Two files, not a mix.** Each track is recorded by its own MediaRecorder into its own numbered series of chunks, labelled `tab` (the others) and `mic` (the candidate). Every chunk is a complete WebM/Opus file (the recorder is rotated each 30 s: the new one starts before the old one stops), so a lost chunk never ruins the rest.
3. **Tab audio keeps playing** by routing the captured stream to the speakers through an AudioContext.
4. **Uploads.** `PUT /sessions/:id/chunks/:track/:seq`, raw body, idempotency key `sessionId:track:seq`, SHA-256 of the body. Confirmed chunks are deleted from IndexedDB at once. Retries use exponential backoff with jitter. Permanent refusals (too large, invalid) drop the chunk and are reported at finish.
5. **Consent gate** is enforced three times: the popup disables Start, the controller refuses to start, and the contract schema refuses a session without a valid consent record (so the server refuses too).
6. **Indicator.** Toolbar badge plus a banner injected into the call tab only, with Pause and Stop. If the banner cannot be shown (the tab moved to another site), recording pauses itself.
7. **Sign-in.** Pairing code shown on a Rolish page, typed into the popup; the extension receives a revocable token scoped to notetaker uploads.
8. **Network.** Host permission and the extension pages' `connect-src` name only the Rolish origin, so the browser itself blocks any other destination.

## Tasks (each test-first)

| # | Task | Tests |
|---|---|---|
| 1 | Scaffold, lint, typecheck, build, manifest | manifest test: exact permissions, one host, CSP, no content scripts |
| 2 | `contract.ts` | schema tests: consent record rules, chunk headers, limits, error shape |
| 3 | `machine.ts` | every legal transition; every other state/event pair refused |
| 4 | `consent.ts` | gate: no tick and not mic-only = refused; employer override; hash is stable |
| 5 | `api.ts` and mock server | pairing, origin guard, error mapping, reply validation |
| 6 | `chunk-store.ts`, `uploader.ts` | ordering, retry, idempotency, resume after restart, delete-on-confirm, permanent failures |
| 7 | `recorder.ts` | rotation, labels, mic-only never touches tab audio, pause and stop flush |
| 8 | `controller.ts` | start refused without consent; mic-only never asks for tab capture; state survives a worker restart; banner failure pauses; abort deletes |
| 9 | Popup, permission page, banner, entry points | Playwright smoke: popup opens, Start is blocked until the gate is met; microphone-only run against the mock server if dependable |
| 10 | Docs | `API_CONTRACT.md`, `MANUAL_TEST.md`, `README.md`, `docs/plans/08a-notetaker-notes.md` |

## Not in this phase

Server endpoints, transcription, summary, tracker screens, Web Store listing, desktop apps, any capture of Zoom or Teams desktop apps or phone calls.
