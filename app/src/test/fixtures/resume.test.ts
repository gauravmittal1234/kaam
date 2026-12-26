import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { toResumeDraft } from '@/modules/profile/draft';
import { aiResumeSchema } from '@/modules/profile/types';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from './resume';

const e2e = (name: string) => readFileSync(path.join(process.cwd(), 'e2e/fixtures', name), 'utf8');

/** The browser tests use copies of these fixtures on disk; keep them the same. */
describe('browser-test fixtures', () => {
  it('the fake AI answer on disk is the shared fictional reading', () => {
    const onDisk = JSON.parse(e2e('llm.json')) as Record<string, unknown>;
    expect(Object.keys(onDisk)).toEqual(['profile.parse_resume']);
    expect(onDisk['profile.parse_resume']).toEqual(FICTIONAL_AI_RESUME);
    expect(aiResumeSchema.safeParse(onDisk['profile.parse_resume']).success).toBe(true);
  });

  it('the resume text on disk is the shared fictional resume, and every quote is found in it', () => {
    expect(e2e('resume.txt').trim()).toBe(FICTIONAL_RESUME_TEXT);
    const draft = toResumeDraft(FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT)!;
    expect(draft.experience.every((entry) => entry.source)).toBe(true);
    expect(draft.skills.every((skill) => skill.source)).toBe(true);
  });
});
