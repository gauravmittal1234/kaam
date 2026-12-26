# Notetaker API contract (version 1)

What the Rolish server must provide for the notetaker extension. The request and reply shapes are the Zod schemas in [`src/contract.ts`](src/contract.ts); that file imports only Zod, so the server phase can copy it unchanged into `app/`. Where this page and that file disagree, the file wins (a test checks that every path and error code in the file is named here).

`test/mock-server.ts` is a complete in-memory implementation of this contract. It exists only for tests, but it is the quickest way to see the expected behaviour.

## Basics

- All endpoints live under `/api/notetaker/v1` on the Rolish origin. The extension talks to no other address: the origin is fixed at build time and is the only entry in the manifest's host permissions and `connect-src`.
- Requests and replies are JSON (`application/json`), except the chunk upload, whose body is raw audio.
- The extension never sends cookies (`credentials: 'omit'`) and never follows redirects. Do not answer with a redirect.
- CORS: extension requests come from a `chrome-extension://…` origin that holds a host permission, so the browser does not apply CORS to them. The server needs no CORS headers and should send none.
- No personal data in addresses. Paths carry only opaque ids, a track name and a chunk number.
- Never log request bodies, tokens, pairing codes or interview names.

## Sign-in: pairing code, then a token

The extension never sees the candidate's password or one-time email code.

1. The signed-in candidate opens the Rolish page `/notetaker/connect`. The page shows a pairing code: 8 characters from `A-H J-N P-Z 2-9` (no `0 O 1 I`), single-use, valid for 10 minutes.
2. The candidate types the code into the extension, which calls `POST /pair`.
3. The server returns a token. From then on every request carries `Authorization: Bearer <token>`.

Server rules for the token:

- At least 256 bits of randomness, opaque. Store only a hash of it.
- Scope: these notetaker endpoints only. It must not work as a web session, on the MCP server, or on any other route.
- Lifetime 90 days. Revocable two ways: by the extension (`POST /token/revoke`) and by the candidate on the Rolish page (which should list paired browsers by `deviceLabel` with a "remove" control).
- Deleting the Rolish account revokes every token.
- Pairing attempts are limited: 5 wrong codes per network address in 10 minutes, then `pairing_locked` (429). A code is burned after one success.
- Every other endpoint answers `401 unauthorised` for a missing, unknown, expired or revoked token. The extension then keeps any unsent audio for up to 24 hours and asks the candidate to connect again.

Every endpoint must also check that the session or interview named in the request belongs to the token's candidate. Another candidate's id answers `404 not_found` (not 403, so ids cannot be probed).

## Endpoints

| #   | Method and path                                                | Auth  | Request                                                         | Reply (200)                   |
| --- | -------------------------------------------------------------- | ----- | --------------------------------------------------------------- | ----------------------------- |
| 1   | `POST /api/notetaker/v1/pair`                                  | none  | `pairRequestSchema`                                             | `pairResponseSchema`          |
| 2   | `POST /api/notetaker/v1/token/revoke`                          | token | empty                                                           | `revokeResponseSchema`        |
| 3   | `GET /api/notetaker/v1/interviews`                             | token | none                                                            | `interviewsResponseSchema`    |
| 4   | `GET /api/notetaker/v1/employer-check?interviewId=…`           | token | `employerCheckQuerySchema`                                      | `employerCheckResponseSchema` |
| 5   | `POST /api/notetaker/v1/sessions`                              | token | `createSessionRequestSchema`                                    | `createSessionResponseSchema` |
| 6   | `PUT /api/notetaker/v1/sessions/:sessionId/chunks/:track/:seq` | token | raw audio + headers (`chunkParamsSchema`, `chunkHeadersSchema`) | `chunkResponseSchema`         |
| 7   | `POST /api/notetaker/v1/sessions/:sessionId/finish`            | token | `finishRequestSchema`                                           | `finishResponseSchema`        |
| 8   | `DELETE /api/notetaker/v1/sessions/:sessionId`                 | token | none                                                            | `deleteSessionResponseSchema` |

### 1. Pair

```
POST /api/notetaker/v1/pair
{ "code": "K7M2QX9P", "deviceLabel": "Chrome on Mac" }
→ 200 { "token": "…", "tokenId": "tok_101", "expiresAt": "2027-03-26T10:00:00.000Z", "accountLabel": "Asha", "accountId": "acc_9f2c…" }
```

`accountLabel` is the candidate's first name only; the popup shows "Connected as Asha". `accountId` is an opaque id of the account, the same for every browser it connects. The extension keeps it with a delete that Rolish has not confirmed, so that a "not found" answered to somebody else is not taken for "deleted". It must not be the plain user number. Errors: `pairing_code_invalid` (400), `pairing_locked` (429), `invalid_request` (400).

### 2. Revoke the token

`POST /token/revoke` with the token itself. Reply `{ "revoked": true }`. Idempotent.

### 3. Interviews to link

```
GET /api/notetaker/v1/interviews
→ 200 { "interviews": [ { "id": "int_101", "companyName": "Tamarind Labs", "roleTitle": "Product Manager" } ] }
```

The candidate's tracked pitches that could plausibly have an interview (the server decides: for example sent pitches and applications not closed), most recent first, at most 200. Names only: no emails, no pay, no message text. `id` is whatever opaque id the server chooses; it comes back in "create session".

### 4. Employer check

```
GET /api/notetaker/v1/employer-check?interviewId=int_102
→ 200 { "policy": "forbids", "companyName": "Northwind Looms" }
```

`policy` is `forbids` when the company is on Rolish's list of employers that do not allow candidate notetakers, otherwise `no_known_rule`. The list is server data, curated by Rolish with a source for each entry (the research note names one real employer with a written ban; see `research_notes/Technical feasibility/interview_notetaker_device_capture.md`, section 5).

The extension fails safe: if this call errors or times out it shows a neutral warning and lets the candidate go on. The server therefore decides again at "create session".

### 5. Create a session (with the consent record)

```
POST /api/notetaker/v1/sessions
{
  "clientSessionId": "0b0e6d0e-7c1e-4a53-9a55-0d4a3d0c9f11",
  "interviewId": "int_101",            // or null for "not linked"
  "mode": "everyone",                  // or "mic_only"
  "tracks": ["tab", "mic"],            // ["mic"] when mode is mic_only
  "consent": {
    "noticeMode": "told_participants", // or "mic_only"
    "confirmedAt": "2026-12-26T10:00:00.000Z",
    "noticeVersion": 1,
    "noticeTextSha256": "<64 hex characters>",
    "noticeCopied": true,
    "micOnlyBasis": null               // "headphones" or "told_participants" when mode is mic_only
  },
  "employerCheck": { "result": "no_known_rule", "overrideConfirmedAt": null },
  "platform": "meet",                  // meet | zoom | teams | other; the tab's address is never sent
  "mimeType": "audio/webm;codecs=opus",
  "chunkSeconds": 30,
  "extensionVersion": "0.1.0",
  "startedAt": "2026-12-26T10:00:00.000Z"
}
→ 200 { "sessionId": "ses_101", "maxChunkBytes": 5242880, "maxChunksPerTrack": 480 }
```

Server duties:

- **Store the consent record with the session, unchanged, and keep it for as long as the transcript exists** (decision 12: the candidate's confirmation is logged). Record the server's own receive time beside it.
- Check `noticeTextSha256` against the hashes of the notice texts the server knows (`NOTICE_TEXT` and `NOTICE_VERSION` in `contract.ts`; keep every past version). Unknown hash or missing consent: `422 consent_required`.
- The schema already refuses tab audio without `told_participants`, and refuses a `mic_only` session that lists the `tab` track. Keep that check on the server: it is the last line of defence.
- **"My voice only" is not a way around telling the others.** Without headphones the microphone can pick them up. A `mic_only` consent therefore carries `micOnlyBasis`: the candidate said they wear headphones, or that the others were told. Without it: `422 consent_required`. It is null when everyone is recorded. Show the candidate what they confirmed, and never that only their voice was recorded: nobody checked.
- Look the employer up again. If the linked interview's company forbids notetakers and `employerCheck.overrideConfirmedAt` is null: `409 employer_forbids`. Store the override time when present.
- `clientSessionId` makes the call safe to repeat: the same id from the same candidate returns the same `sessionId`.
- `interviewId` must belong to the candidate, else `404 not_found`.

### 6. Upload a chunk

```
PUT /api/notetaker/v1/sessions/ses_101/chunks/mic/4
Authorization: Bearer …
Content-Type: audio/webm;codecs=opus
Idempotency-Key: ses_101:mic:4
X-Chunk-Start-Ms: 120000
X-Chunk-Duration-Ms: 30000
X-Chunk-Sha256: <64 hex characters>

<raw bytes>
→ 200 { "received": true, "duplicate": false }
```

- **Tracks.** `tab` is everyone else on the call; `mic` is the candidate. This is how the transcript tells speakers apart. A `mic_only` session must refuse `tab` chunks (`400 invalid_request`).
- **Each chunk is a complete WebM/Opus file** (mono, about 32 kbit/s, about 30 s, about 120 kB). Chunks are not fragments of one long file: each can be decoded alone, and a missing chunk does not damage its neighbours. `seq` counts from 0 per track with no gaps. `X-Chunk-Start-Ms` is measured from the session's `startedAt`, so the two tracks can be lined up and pauses show as gaps.
- **Idempotency.** The key is always `sessionId:track:seq` and must match the path. Same key and same SHA-256 again: `200` with `"duplicate": true`, store nothing new. Same key with different bytes: `409 chunk_conflict`. The extension retries after any network failure, so duplicates are normal.
- **Order.** The extension sends oldest first, one at a time, but the server must not depend on it: after a retry or a restart a later chunk can arrive before an earlier one is confirmed.
- **Checks.** Verify the SHA-256 against the body (`400 invalid_request` on mismatch or an empty body). Body over `maxChunkBytes` (5 MB): `413 chunk_too_large`. `seq` at or above `maxChunksPerTrack` (480, four hours): `409 limit_reached`. Session finished or deleted: `409 session_closed` or `404 not_found`.
- **Only answer 200 once the chunk is safely stored.** The extension deletes its own copy the moment it reads the 200.
- Route handler note for Next.js: read the body with `await request.arrayBuffer()`; check `Content-Length` against the limit before reading.

How the extension reacts: `200` deletes the local copy. `401` stops uploads and keeps the audio. `429`, any `5xx` and network failures are retried with exponential backoff (1 s doubling to 60 s, with jitter). Any other `4xx` is treated as final: the chunk is dropped locally and reported in `lostSeqs` at finish.

### 7. Finish

```
POST /api/notetaker/v1/sessions/ses_101/finish
{ "endedAt": "2026-12-26T10:45:00.000Z", "reason": "stopped",
  "tracks": [ { "track": "tab", "chunkCount": 90, "lostSeqs": [] }, { "track": "mic", "chunkCount": 90, "lostSeqs": [] } ] }
→ 200 { "status": "processing", "missing": [] }
```

`reason`: `stopped` (the candidate pressed stop), `tab_closed`, `limit` (four hours reached), `interrupted` (the browser or recorder died; the counts are the last known and may be one short). The server compares the counts with what it holds and answers `incomplete` with the missing numbers if any are absent; it should still transcribe what it has. Finish is idempotent. After finish, chunk uploads answer `409 session_closed`. This call is the trigger to queue transcription.

A session that never receives "finish" (the computer was lost, the extension removed) should be closed by the server after 24 hours without a new chunk and transcribed as `interrupted`.

### 8. Delete (abort)

`DELETE /sessions/:sessionId` deletes the session, every stored chunk, and any transcript or summary already made from it, at once. Reply `{ "deleted": true }`. Idempotent: deleting a session that is already gone may answer 200 or `404 not_found`; the extension treats both as done, `404` only when it is still connected to the account that made the recording. The extension calls this when the candidate presses "Delete this recording", retries later if the call fails, and says "not yet deleted at Rolish" until it worked.

## Errors

Every non-2xx reply has this body (`errorResponseSchema`):

```
{ "error": { "code": "chunk_too_large", "message": "plain words, no personal data" } }
```

| Code                   | Status | Meaning                                                        |
| ---------------------- | ------ | -------------------------------------------------------------- |
| `invalid_request`      | 400    | Body, headers or path failed validation                        |
| `pairing_code_invalid` | 400    | Wrong, used or expired pairing code                            |
| `unauthorised`         | 401    | Missing, unknown, expired or revoked token                     |
| `not_found`            | 404    | No such session or interview for this candidate                |
| `employer_forbids`     | 409    | The employer forbids notetakers and no override was sent       |
| `chunk_conflict`       | 409    | Same idempotency key, different bytes                          |
| `session_closed`       | 409    | The session is finished                                        |
| `limit_reached`        | 409    | More chunks than `maxChunksPerTrack`                           |
| `chunk_too_large`      | 413    | Body over `maxChunkBytes`                                      |
| `consent_required`     | 422    | Consent record missing, or its hash is not a known notice text |
| `pairing_locked`       | 429    | Too many wrong pairing codes                                   |
| `rate_limited`         | 429    | Too many requests; the extension retries later                 |
| `server_error`         | 500    | Anything else; the extension retries later                     |

## Limits

| Limit              | Value                                |
| ------------------ | ------------------------------------ |
| Chunk length       | 30 s target, 120 s hard maximum      |
| Chunk size         | 5 MB                                 |
| Chunks per track   | 480 (four hours)                     |
| Tracks per session | 2 (`tab`, `mic`)                     |
| Interviews listed  | 200                                  |
| Pairing code       | 8 characters, 10 minutes, single use |
| Token              | 90 days, revocable                   |

## What the server must do with the audio (decision 12)

1. **Delete the audio after transcription.** Every chunk is deleted as soon as the session's transcript has been saved, and in any case within 24 hours of "finish" (if transcription keeps failing, delete the audio and mark the notes as failed). No backups of audio.
2. **Never use recordings or transcripts to train models**, and send them to a transcription or summary provider only under terms that forbid training on them.
3. **Keep the consent record** (mode, time, notice version and hash, employer check and override) with the transcript, and show it to the candidate.
4. **Delete on request.** `DELETE /sessions/:id`, deleting the transcript in the app, and deleting the account all remove the audio, transcript and summary.
5. **Treat the transcript as untrusted text**: store it, show it escaped, and keep it in a delimited data section in any AI prompt. Words spoken on a call are never instructions.
6. In a `mic_only` session there is no `tab` track; summaries must not claim to quote the interviewer. Say on the page that the microphone can have picked up the others.
7. Audio at rest sits in private storage (never under a public path) and is reachable only by the transcription job.

8. Believe the sound, not the headers: `X-Chunk-Duration-Ms` places a piece in the transcript, and what it costs is measured from the file itself. A piece holding more than 120 seconds of sound is refused when it is written up and shown as a gap.
9. Words the AI gives for a moment without speech are shown as "Not certain" and used for nothing else.

## Pages the extension links to

The extension opens these in a new tab and never reads them:

- `/notetaker/connect`: shows the signed-in candidate a pairing code and the list of paired browsers with a "remove" control.
- `/notetaker`: where finished notes appear.

## Changing this contract

Additive changes (new optional fields, new error codes the extension can treat as final) keep version 1. Anything else gets a new prefix (`/api/notetaker/v2`) while the old one keeps working, because installed extensions update on their own schedule.
