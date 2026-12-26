# Phase 1: Candidate profile

Goal: a candidate signs in, gives Rolish a resume (PDF or pasted text), checks what was read from it, confirms it, sets what they want, and records a short voice intro. Nothing read by the AI is used anywhere until the candidate has confirmed it.

## Decisions fixed here

- **Gemini** is called through the Interactions API (`POST /v1beta/interactions`, header `Api-Revision: 2026-05-20`, key in `x-goog-api-key`), which is what Google's current docs describe; `store: false` on every call. Defaults: `gemini-helium` (fast) and `gemini-4-carbon` (quality), both overridable by env.
- **Draft, then confirm.** The AI's reading of a resume is kept as a validated draft on the `resume_files` row. The profile tables only ever hold what the candidate confirmed, so no other module can pick up unconfirmed data by accident.
- **Where it came from.** Every parsed item carries the resume text it was read from. A quote that cannot be found in the resume text is dropped and the item is flagged for the candidate. After confirmation each item is marked `resume` (unchanged from the draft) or `candidate` (typed or edited by the candidate).
- **Private pay.** Minimum and current pay live in `candidate_private_pay`. Its table object is not exported from the shared schema or the module index; only `modules/profile/private-pay.ts` touches it. A test pins this.
- **Uploads** go through route handlers (size checked before reading the body), other changes through server actions. Files are served only to their owner; anyone else gets 404.
- Pay is stored in whole rupees a year; the form takes lakhs.

## Tasks (each: test first, watch it fail, implement, commit)

| # | Task | Files | Tests |
|---|---|---|---|
| 1 | Config and port additions | `lib/config.ts`, `ports/llm.ts`, `ports/registry.ts`, `adapters/fakes/fake-llm.ts` | config: `gemini` adapter needs a key, model names; fake LLM answers from fixtures by task |
| 2 | Gemini adapter | `adapters/llm/gemini.ts` | `gemini.test.ts` with an injected `fetch`: request shape, key only in header, data sections delimited, schema output validated, PDF block, timeout, retries on 429/5xx with a bound, no retry on 400, logs carry sizes only; `gemini.live.test.ts` (runs only with `LIVE_LLM=1`) |
| 3 | Tables | `drizzle/20261225_19xx_*.sql`, `modules/profile/schema.ts`, `private-pay.ts` | migrate test still passes; constraint tests in `queries.test.ts` |
| 4 | Resume intake and parsing | `modules/profile/{types,prompts,resume,jobs}.ts` | PDF type/size/magic checks, text limits, daily cap, job parses to a draft, quotes checked against the text, unreadable and failed states, owner-only reads |
| 5 | Confirm, read and edit the profile | `modules/profile/{profile,queries}.ts` | confirm writes all sections, origin marks, nothing readable before confirm, edit replaces, another user's draft cannot be confirmed |
| 6 | Preferences and private pay | `modules/profile/{preferences,private-pay}.ts` | save and read, validation, minimum pay never in the shared profile, table never referenced outside the module |
| 7 | Voice intro | `modules/profile/voice.ts`, `lib/http/range.ts` | type sniffing, 20 to 60 seconds, size, replace, delete, owner-only, range parsing |
| 8 | Routes and screens | `app/(candidate)/{onboarding,profile,preferences}`, `app/api/profile/**`, `app/actions/profile.ts`, `components/shell/TopBar.tsx`, `modules/profile/components/*` | route tests for 401/404/200/206; Playwright: onboarding by pasted text, edit preferences, second user gets 404 for resume and voice intro, recorder flow with a fake microphone |
| 9 | Seed, docs | `scripts/seed-data.ts`, `docs/*` | seed test: one confirmed profile, twice without duplicates |

## Interfaces later phases rely on

From `@/modules/profile`:

- `getConfirmedProfile(userId): Promise<ConfirmedProfile | null>`: null until the candidate confirms. Never contains pay.
- `getConfirmedResumeText(userId): Promise<string | null>`: the text of the resume behind the confirmed profile.
- `getPreferences(userId): Promise<Preferences>`: target roles, locations, remote, industries, funding stages, size bands, notice period. No pay.
- `getOwnPay(userId): Promise<{ minimumPayInr: number | null; currentPayInr: number | null }>`: candidate-side services only.
- `getVoiceIntro(userId): Promise<VoiceIntroSummary | null>`.
- From `@/ports/llm`: `LlmTextRequest.task` (a short name for logs and fixtures) and `.quality` (`'fast' | 'quality'`).

## Left for later phases

Matching, roles, pitches. Transcribing audio. Sharing the voice intro or resume with anyone but the owner.
