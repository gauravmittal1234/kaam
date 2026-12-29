import { describe, expect, it } from 'vitest';
import type { QuestionInput } from '@/modules/hiring/question-rules';
import type { ConfirmedProfile } from '@/modules/profile';
import { PITCH_PROFILE } from '@/test/pitch';
import { suggestAnswer } from './suggest-answer';

const OFFICE: QuestionInput = {
  kind: 'yes_no',
  prompt: 'Can you work from our Bengaluru office three days a week?',
  options: [],
  isRequired: true,
};
const DAYS: QuestionInput = {
  kind: 'number',
  prompt: 'What is your notice period, in days?',
  options: [],
  isRequired: true,
};

describe('an answer from their own profile', () => {
  it('is offered only where the profile says it, with where it is from, and never as a no', () => {
    const facts = {
      profile: PITCH_PROFILE as unknown as ConfirmedProfile,
      preferences: { noticePeriodDays: 60, locations: [] },
    };
    const ask = (question: QuestionInput, change = {}) =>
      suggestAnswer({ id: 1, ...question }, 'Senior Product Manager', { ...facts, ...change });
    expect(ask(DAYS)).toEqual({ answer: '60', from: 'the notice on your preferences' });
    expect(ask(DAYS, { preferences: { ...facts.preferences, noticePeriodDays: null } })).toBeNull();
    const skill = PITCH_PROFILE.skills[0]?.name ?? '';
    expect(ask({ ...OFFICE, prompt: `Have you worked with ${skill}?` })).toMatchObject({
      answer: 'yes',
    });
    expect(ask({ ...OFFICE, prompt: 'Have you worked with Kubernetes?' })).toBeNull();
    expect(ask(OFFICE)).toBeNull();
  });
});
