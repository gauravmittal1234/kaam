import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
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
    // Phase 2 added the canned AI note for matches, Phase 3 the three pitch answers and
    // Phase 4 the follow-up draft, the reply category and the reply draft; the review of
    // phases 2 to 4 added the screen for sentences said to hold no claim. Phase 8b added
    // the notetaker's two, which only repeat what a test recording says, review 09 its check
    // of the notes, and Phase 5b the counter to an offer. The answers for
    // interview preparation are about the same made-up company, and the two for spoken answers repeat what a test
    // recording says. Nothing else may slip in.
    expect(Object.keys(onDisk)).toEqual([
      'profile.parse_resume',
      'matching.explain',
      'pitch.write',
      'pitch.claims',
      'pitch.screen',
      'pitch.verify',
      'outreach.follow_up',
      'outreach.classify_reply',
      'outreach.reply',
      'notetaker.transcribe',
      'notetaker.summary',
      'notetaker.check',
      'offers.counter_draft',
      'prep.research.business',
      'prep.research.numbers',
      'prep.research.now',
      'prep.research.people',
      'prep.brief.business',
      'prep.brief.now',
      'prep.start',
      'prep.questions.past',
      'prep.questions.job',
      'prep.ask',
      'prep.practice',
      'jobs.read_posting',
      'spoken.hear',
      'spoken.write',
      'practice.hear',
      'fit.read',
      'doors.shorten',
      'practice.review',
      'linkedin.write',
      'apply.ready',
      'apply.note',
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
    // The fake screen finds a claim nowhere: what it is asked about are the plans,
    // questions and headings of the canned draft. Figures and names never reach it.
    expect(onDisk['pitch.screen']).toEqual({ $responder: 'pitch.screen', claims: [] });
    // The fake verifier rejects nothing: what is flagged in the browser tests is flagged
    // by the literal-quote check in code.
    expect(onDisk['pitch.verify']).toEqual({ $responder: 'pitch.verify', reject: [] });
  });

  it('the outreach answers on disk are short drafts and one known reply category', () => {
    const onDisk = JSON.parse(e2e('llm.json')) as Record<string, unknown>;
    const draft = z.object({ paragraphs: z.array(z.string().min(1)).min(1).max(4) }).strict();
    expect(draft.safeParse(onDisk['outreach.follow_up']).success).toBe(true);
    expect(draft.safeParse(onDisk['outreach.reply']).success).toBe(true);
    expect(onDisk['outreach.classify_reply']).toEqual({ category: 'wants_call' });
    // Every claim in the canned follow-up is one the canned extraction has evidence for.
    const evidence = (onDisk['pitch.claims'] as { evidence: Record<string, string> }).evidence;
    const text = (onDisk['outreach.follow_up'] as { paragraphs: string[] }).paragraphs.join(' ');
    expect(Object.keys(evidence).filter((sentence) => text.includes(sentence))).toHaveLength(2);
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
