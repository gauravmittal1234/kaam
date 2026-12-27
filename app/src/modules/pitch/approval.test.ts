import { describe, expect, it } from 'vitest';
import { approvalHash, type ApprovalContent } from './approval';

const base: ApprovalContent = {
  subject: 'An idea for checkout',
  body: 'Hello,\n\nOne.\n\nAsha Sample',
  attachments: [
    { kind: 'case_study', title: 'Idea', body: 'Text of the case study.' },
    { kind: 'resume', title: null, body: 'Asha Sample\nSkills\nSQL' },
  ],
  resumeContact: [{ kind: 'email', text: 'asha@example.test', href: null }],
  voiceIntroId: null,
  sizeTier: 'mid',
  to: { type: 'hiring_manager', fullName: 'Priya Example', email: 'priya@tidewater.example' },
  cc: { type: 'recruiter', fullName: 'Dev Placeholder', email: 'dev@tidewater.example' },
  followUps: [
    { type: 'careers_inbox', fullName: null, email: 'careers@tidewater.example', afterDays: 4 },
  ],
};
const change = (patch: Partial<ApprovalContent>) => approvalHash({ ...base, ...patch });

describe('approvalHash', () => {
  it('is the same for the same content', () => {
    expect(approvalHash(structuredClone(base))).toBe(approvalHash(base));
    expect(approvalHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each<[string, Partial<ApprovalContent>]>([
    ['the subject', { subject: 'An idea for checkout!' }],
    ['one character of the body', { body: 'Hello,\n\nOne\n\nAsha Sample' }],
    [
      'the case study',
      { attachments: [{ ...base.attachments[0]!, body: 'Other text.' }, base.attachments[1]!] },
    ],
    [
      'the case study title',
      { attachments: [{ ...base.attachments[0]!, title: 'Idea 2' }, base.attachments[1]!] },
    ],
    [
      'the resume',
      { attachments: [base.attachments[0]!, { ...base.attachments[1]!, body: 'Asha Sample' }] },
    ],
    ['an attachment taken away', { attachments: [base.attachments[0]!] }],
    ['how to reach them', { resumeContact: [{ kind: 'phone', text: '+91 98', href: null }] }],
    ['the contact line taken away', { resumeContact: [] }],
    ['the voice intro', { voiceIntroId: 101 }],
    ['the main recipient’s address', { to: { ...base.to, email: 'p@tidewater.example' } }],
    ['the main recipient’s name', { to: { ...base.to, fullName: 'Priya E' } }],
    ['the copy removed', { cc: null }],
    ['a follow-up removed', { followUps: [] }],
    ['a follow-up day', { followUps: [{ ...base.followUps[0]!, afterDays: 8 }] }],
    ['the company size', { sizeTier: 'large' }],
  ])('changes when %s changes', (_label, patch) => {
    expect(change(patch)).not.toBe(approvalHash(base));
  });
});
