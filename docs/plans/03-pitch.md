# Phase 3: Pitch

Goal: from a role in the candidate's matches, produce an email pitch, a one-page case study and a tailored resume in which every factual statement is tied to quoted evidence and checked by a second pass; let the candidate edit, choose recipients and approve the exact content. Nothing is sent (Phase 4).

## Decisions fixed here

- **Research** is per company and shared: `modules/research` reads the company's own site through `WebResearchPort` (home, about, careers, blog; 4 pages; 14-day reuse). Sources for a pitch are: the confirmed profile, the job post, the stored company facts, and those pages.
- **What goes to the AI**: the confirmed profile without the candidate's name, the job post, company facts and page text, each as a delimited data section. Never the raw resume file, never pay. The greeting and the sign-off are added in code.
- **Three AI calls**: `pitch.write` (quality model) drafts all three documents; `pitch.claims` lists the factual claims in every sentence with a source and a quote; `pitch.verify` (a separate pass that sees only claim and quote) says whether each quote supports its claim. Code checks that each quote literally exists in the named source before the verifier is asked.
- **Unsupported claims**: the sentence is removed and the whole text is checked again, at most twice. If anything unsupported is left, or too little text is left, the pitch fails with a retry. An AI draft never reaches "needs review" with an unsupported claim or a sentence the extractor skipped.
- **Tailored resume**: the AI returns structure only (order of jobs by profile id, reworded highlights and summary, chosen skills). Employer, title, dates and education lines are rendered from the profile in code. A code guard (`guardResumeText`) rejects any employer/title/date line, skill or number that is not in the profile, for AI output and for the candidate's edits alike. Reworded lines also go through the claims check.
- **Edits**: every save is a new version (AI or candidate, when). Sentences not present in the checked text are "not checked" until the candidate asks for a re-check, which re-runs extraction and verification on all current text. Restore makes a new version from an old one.
- **Recipients**: four types; plan by size tier (under 50, 50 to 500, over 500); first send is one To and one CC, the rest are follow-ups 4 days apart (planned only). Size comes from the stored company fact when it maps cleanly to a tier, otherwise the candidate chooses. People come from the job post, then the candidate, then `EmailFinderPort` for the address. Careers inbox only from the job post or the company's pages. Do-not-contact list and a one-new-thread-per-address-per-week cap are checked at approval.
- **Approval** stores a SHA-256 over subject, body, attachments, recipients plan, size tier and the voice-intro reference. Any later change voids it.
- **Limits**: 10 pitch generations and 30 re-checks per candidate per 24 hours.

## Tasks (test first)

| # | Task | Files | Tests |
|---|---|---|---|
| 1 | Web research port, adapters, research module | `ports/web-research.ts`, `adapters/web-research/*`, `adapters/fakes/fake-web-research.ts`, `modules/research/*`, migration `0900` | allow-list, private addresses, redirects, robots, size and time caps, reuse, page picking |
| 2 | Tables | `drizzle/20261226_0910_create_pitches.sql`, `_0911_create_do_not_contact.sql`, `modules/pitch/schema.ts` | constraint tests |
| 3 | Sentences, sources, literal quote check | `modules/pitch/{text,sources}.ts` | splitting round-trips, quote found only when literally present |
| 4 | Claims: extract, check quote in code, verify | `modules/pitch/claims.ts` | statuses, skipped sentences, untrusted text in data sections, verifier sees no draft |
| 5 | Tailored resume build and guard | `modules/pitch/resume.ts` | added employer, title, date, skill, number all refused |
| 6 | Recipient matrix, contacts in a posting, careers inbox | `modules/pitch/recipients.ts` | each tier, unknown size, never an invented name |
| 7 | Pipeline and jobs | `modules/pitch/{generate,pipeline,jobs,queries}.ts` | happy path, unsupported removed and re-verified, cannot reach review unsupported, failure and retry, daily cap |
| 8 | Edits, versions, restore, re-check | `modules/pitch/documents.ts` | not checked until re-check, history, restore |
| 9 | Recipients service, do-not-contact, weekly cap, approval hash | `modules/pitch/{people,approval}.ts` | sources and labels, DNC, cap across candidates, any edit voids approval |
| 10 | Actions, status route, screens, nav, entry points | `app/actions/pitches.ts`, `app/api/pitches/[id]/status`, `app/(candidate)/pitches/**`, `modules/pitch/components/*` | action tests incl. another user's pitch; Playwright flow at 375 and 1440 |
| 11 | Opt-in live Gemini run, docs | `modules/pitch/pipeline.live.test.ts`, `docs/*` | run once with a fictional candidate |

## Interfaces later phases rely on

`@/modules/pitch`: `startPitch`, `getPitch`, `listPitches`, `getPitchStatus`, `saveDocument`, `restoreDocumentVersion`, `requestRecheck`, `setSizeTier`, `addRecipient`, `removeRecipient`, `setVoiceIntroIncluded`, `approvePitch`, `getApprovedPitch` (verifies the hash; Phase 4 sends only what this returns), `isDoNotContact`, `addDoNotContact`, `FOLLOW_UP_GAP_DAYS`, `RECIPIENT_WEEKLY_CAP_DAYS`.

## Left for later phases

Sending, follow-up drafts, the hosted pitch page, LinkedIn note, WhatsApp link, PDF rendering of attachments, an admin screen for the do-not-contact list.
