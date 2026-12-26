import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { responderFor } from '@/adapters/fakes/pitch-responders';
import { aiNoteSchema } from '@/modules/matching/explain';
import { pitchDraftSchema } from '@/modules/pitch/generate';
import { toResumeDraft } from '@/modules/profile/draft';
import { aiResumeSchema } from '@/modules/profile/types';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from './resume';

const e2e = (name: string) => readFileSync(path.join(process.cwd(), 'e2e/fixtures', name), 'utf8');

/** The browser tests use copies of these fixtures on disk; keep them the same. */
describe('browser-test fixtures', () => {
  it('the fake AI answer on disk is the shared fictional reading', () => {
    const onDisk = JSON.parse(e2e('llm.json')) as Record<string, unknown>;
    // Phase 2 added the canned AI note for matches and Phase 3 the three pitch answers;
    // nothing else may slip in.
    expect(Object.keys(onDisk)).toEqual([
      'profile.parse_resume',
      'matching.explain',
      'pitch.write',
      'pitch.claims',
      'pitch.verify',
    ]);
    expect(aiNoteSchema.safeParse(onDisk['matching.explain']).success).toBe(true);
    expect((onDisk['matching.explain'] as { adjustment: number }).adjustment).toBe(0);
    expect(onDisk['profile.parse_resume']).toEqual(FICTIONAL_AI_RESUME);
    expect(aiResumeSchema.safeParse(onDisk['profile.parse_resume']).success).toBe(true);
  });

  it('the pitch answers on disk are a valid draft and two known responders', () => {
    const onDisk = JSON.parse(e2e('llm.json')) as Record<string, unknown>;
    expect(pitchDraftSchema.safeParse(onDisk['pitch.write']).success).toBe(true);
    expect(() => responderFor(onDisk['pitch.claims'])).not.toThrow();
    expect(() => responderFor(onDisk['pitch.verify'])).not.toThrow();
    // The fake verifier rejects nothing: what is flagged in the browser tests is flagged
    // by the literal-quote check in code.
    expect(onDisk['pitch.verify']).toEqual({ $responder: 'pitch.verify', reject: [] });
  });

  it('the made-up company website on disk only uses addresses reserved for examples', () => {
    const pages = JSON.parse(e2e('web.json')) as Record<string, { emails?: string[] }>;
    for (const [url, page] of Object.entries(pages)) {
      expect(new URL(url).hostname).toMatch(/\.example$/);
      for (const email of page.emails ?? []) expect(email).toMatch(/\.example$/);
    }
  });

  it('the resume text on disk is the shared fictional resume, and every quote is found in it', () => {
    expect(e2e('resume.txt').trim()).toBe(FICTIONAL_RESUME_TEXT);
    const draft = toResumeDraft(FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT)!;
    expect(draft.experience.every((entry) => entry.source)).toBe(true);
    expect(draft.skills.every((skill) => skill.source)).toBe(true);
  });
});
