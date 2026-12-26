# Phase 8b: Notetaker server

The server half of the interview notetaker. The contract is `extension/API_CONTRACT.md` and `extension/src/contract.ts`. Decisions 240 to 259. Branch `lane/notetaker`.

## Shape

- Module `app/src/modules/notetaker/`, candidate only (`access.ts`, `wall.test.ts`). Other code imports `index.ts`.
- Tables `notetaker_*` (migrations `20261227_0400` to `0430`), deleted for real, not hidden.
- A file is always known to the database before it exists: the chunk row is written first ("uploading"), then the file, then the row becomes "stored". A crash cannot leave audio nobody knows about.
- One AI call per chunk. Its audio is deleted as soon as its words are saved. A chunk that fails is a marked gap.

## Tasks

| #   | What                                                | Files                                                                           | Tests                                         |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | Contract copy, tables                               | `contract.ts`, migrations                                                       | `contract-copy.test.ts`                       |
| 2   | Pairing codes, tokens, limits                       | `pairing.ts`, `queries.ts`                                                      | `api.test.ts`, `wall.test.ts`                 |
| 3   | Interviews, employer rules                          | `interviews.ts`, `employer-policies.ts`                                         | `employer.test.ts`, `api.test.ts`             |
| 4   | Sessions, chunks, finish, delete                    | `sessions.ts`, `chunks.ts`, `http.ts`, `src/app/api/notetaker/v1/**`            | `api.test.ts` with the extension's own client |
| 5   | Audio in the Gemini adapter and the fake            | `adapters/llm/gemini.ts`, `fakes/*`                                             | `gemini.test.ts`                              |
| 6   | Transcription, merge, gaps                          | `transcribe.ts`, `transcript.ts`, `jobs.ts`                                     | `transcript.test.ts`, `processing.test.ts`    |
| 7   | Summary with checked quotes, thank-you draft        | `summary.ts`, `thank-you.ts`                                                    | `summary.test.ts`, `processing.test.ts`       |
| 8   | Upkeep: idle sessions, audio age, clean-up          | `upkeep.ts`, `worker/main.ts`                                                   | `upkeep.test.ts`                              |
| 9   | Screens and the tracker card                        | `components/`, `app/(candidate)/notetaker`, `app/(candidate-records)/notetaker` | `e2e/notetaker.spec.ts` at 1440 and 375       |
| 10  | The extension against the real app; one real AI run | `extension/e2e-app/`, `transcribe.live.test.ts`                                 | those two                                     |

## Limits

20 recordings a day, 400 MB of audio waiting, 40 hours of audio sent to the AI in 30 days, 10 summaries a day, per candidate. Audio on Rolish is never older than 72 hours.
