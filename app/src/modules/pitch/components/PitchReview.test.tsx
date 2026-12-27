import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import type { DocumentView, PitchView, RecipientView } from '../types';
import { PitchReview } from './PitchReview';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));
vi.mock('@/app/actions/pitches', () => ({}));

const at = new Date('2026-12-27T08:16:00Z');

const documentOf = (over: Partial<DocumentView>): DocumentView => ({
  kind: 'email',
  title: 'One idea for your checkout',
  titleState: 'plain',
  titleClaimNumbers: [],
  body: 'Hello,\n\nI cut drop-off from 31% to 22%.',
  versionNo: 2,
  author: 'candidate',
  blocks: [
    [{ text: 'Hello,', state: 'plain', claimNumbers: [] }],
    [{ text: 'I cut drop-off from 31% to 22%.', state: 'supported', claimNumbers: [1] }],
  ],
  notCheckedCount: 0,
  versions: [
    { versionNo: 2, author: 'candidate', createdAt: at, restoredFromVersion: null },
    { versionNo: 1, author: 'ai', createdAt: at, restoredFromVersion: null },
  ],
  ...over,
});

const priya: RecipientView = {
  id: 5,
  type: 'hiring_manager',
  fullName: 'Priya Example',
  email: 'priya@tidewater.example',
  nameSource: 'candidate',
  emailSource: 'candidate',
  emailConfidence: null,
  isEmailVerified: false,
  foundReason: null,
  emailProvenance: null,
  foundSourceUrl: null,
};

const pitchOf = (over: Partial<PitchView> = {}): PitchView => ({
  id: 12,
  status: 'needs_review',
  stage: 'done',
  failure: null,
  checkStatus: 'idle',
  createdAt: at,
  sentAt: null,
  selfSent: null,
  role: { id: 7, title: 'Senior Product Manager', isOpen: true },
  company: {
    id: 3,
    name: 'Tidewater Pay',
    sizeBand: null,
    websiteDomain: 'tidewater.example',
    isOnHold: false,
  },
  sizeTier: 'mid',
  sizeTierSource: 'candidate',
  documents: {
    email: documentOf({}),
    caseStudy: documentOf({ kind: 'case_study', title: 'A first 90 days' }),
    resume: documentOf({ kind: 'resume', title: null }),
  },
  claims: [
    {
      number: 1,
      doc: 'email',
      sentence: 'I cut drop-off from 31% to 22%.',
      claim: 'The candidate cut drop-off from 31% to 22%.',
      status: 'supported',
      sourceKind: 'profile',
      sourceLabel: 'Your confirmed profile',
      sourceUrl: null,
      sourceFetchedAt: null,
      quote: 'Cut drop-off from 31% to 22%',
    },
  ],
  counts: { supported: 1, flagged: 0, notChecked: 0 },
  recipients: [priya],
  plan: { to: priya, cc: null, followUps: [], missing: [], needAddress: [], skipped: [] },
  contactHelp: null,
  voice: { isAvailable: true, isIncluded: false, durationSeconds: 30 },
  research: null,
  approval: { approvedAt: null, voidedAt: null, blockers: [] },
  ...over,
});

const render = (pitch: PitchView, props: { isSending?: boolean } = {}) =>
  renderToStaticMarkup(
    <ToastProvider>
      <PitchReview pitch={pitch} fromEmail="asha@gmail.example" now={at} {...props} />
    </ToastProvider>,
  );

const approval = { approvedAt: at, voidedAt: null, blockers: [] };
const CONTROLS = /<(form|input|select|textarea|fieldset)\b|Approve this pitch|>Restore|>Remove/;

describe('a pitch still in review', () => {
  it('can be edited and approved', () => {
    const out = render(pitchOf());
    expect(out).toMatch(CONTROLS);
    expect(out).toContain('Approve this pitch');
    expect(out).toContain('Needs your review');
  });

  it('says what to do when nobody was found to write to', () => {
    const plan = { ...pitchOf().plan!, to: null };
    const contactHelp = {
      reason: 'nobody_found' as const,
      options: [
        { kind: 'careers_inbox' as const, email: 'careers@tidewater.example' },
        { kind: 'apply_link' as const, url: 'https://jobs.tidewater.example/7' },
        { kind: 'type_address' as const },
        { kind: 'copy_text' as const, subject: 'One idea', body: 'Hello' },
      ],
    };
    const out = render(pitchOf({ recipients: [], plan, contactHelp }));
    expect(out).toContain('data-testid="nobody-found"');
    expect(out).toContain('Their name');
    expect(out).toContain('careers@tidewater.example');
    expect(out).toContain('href="https://jobs.tidewater.example/7"');
    expect(out).toContain('Copy the email');
  });
});

describe('a pitch that has been sent', () => {
  const sent = pitchOf({ status: 'approved', sentAt: at, approval });

  it('is read-only: no forms, no editing, no approval', () => {
    const out = render(sent);
    expect(out).not.toMatch(CONTROLS);
    expect(out).not.toMatch(/Edit<span/);
    // What was sent is still all there.
    expect(out).toContain('One idea for your checkout');
    expect(out).toContain('priya@tidewater.example');
  });

  it('says Sent with the date, not Approved, and links to its application', () => {
    const out = render(sent);
    expect(out).toMatch(/data-testid="pitch-status">Sent 27 Dec 2026</);
    expect(out).not.toContain('>Approved<');
    expect(out).toContain('href="/tracker/12"');
  });
});

describe('a pitch whose email is on its way', () => {
  it('cannot be changed while it is being sent', () => {
    const out = render(pitchOf({ status: 'approved', approval }), { isSending: true });
    expect(out).not.toMatch(CONTROLS);
  });
});
