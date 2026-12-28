import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import type { DocumentView, PitchView, RecipientView } from '../types';
import { PitchReview, type KnownThere } from './PitchReview';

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
  role: { id: 7, title: 'Senior Product Manager', isOpen: true, isPrivate: false, isDirect: false },
  company: {
    id: 3,
    name: 'Tidewater Pay',
    sizeBand: null,
    websiteDomain: 'tidewater.example',
    isOnHold: false,
  },
  sizeTier: 'mid',
  sizeTierSource: 'candidate',
  resumeContact: ['asha@example.test'],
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
  brokenRules: [],
  recipients: [priya],
  plan: { to: priya, cc: null, followUps: [], missing: [], needAddress: [], skipped: [] },
  contactHelp: null,
  voice: { isAvailable: true, isIncluded: false, durationSeconds: 30 },
  research: null,
  approval: { approvedAt: null, voidedAt: null, blockers: [] },
  ...over,
});

const render = (pitch: PitchView, props: { isSending?: boolean; known?: KnownThere } = {}) =>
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
    expect(out).toContain('Add someone');
    expect(out).toContain('careers@tidewater.example');
    expect(out).toContain('href="https://jobs.tidewater.example/7"');
    expect(out).toContain('Copy the email');
  });
});

describe('a pitch with a part missing', () => {
  it('still shows the parts that did load, with nothing to approve', () => {
    const email = pitchOf().documents!.email;
    const out = render(pitchOf({ documents: null, partDocuments: [email] }));
    expect(out).toContain('data-testid="pitch-unreadable"');
    expect(out).toContain('data-testid="part-document"');
    expect(out).toContain(email.body);
    expect(out).not.toContain('Approve this pitch');
  });
});

describe('the numbers beside a sentence', () => {
  it('are kept apart: claims 1 and 2 do not read as 12', () => {
    const blocks: DocumentView['blocks'] = [
      [{ text: 'I cut drop-off.', state: 'supported', claimNumbers: [1, 2] }],
    ];
    const documents = { ...pitchOf().documents!, email: documentOf({ blocks }) };
    const words = render(pitchOf({ documents })).replace(/<[^>]+>/g, '');
    expect(words).toContain('I cut drop-off.1, 2');
  });
});

describe('somebody the candidate knows at the company', () => {
  const plan = { ...pitchOf().plan!, to: null };
  const contactHelp = { reason: 'finder_off' as const, options: [] };
  const person = (id: number) => ({ id, name: `Friend ${id}`, position: 'Engineer' });
  const known = { total: 5, people: [1, 2, 3, 4].map(person) };

  it('comes before the instructions when there is no address', () => {
    const out = render(pitchOf({ recipients: [], plan, contactHelp }), { known });
    expect(out).toContain('You know 5 people at');
    expect(out).toContain('And 2 more.');
    expect(out).toContain('href="#known-people"');
    expect(out.indexOf('known-there')).toBeLessThan(out.indexOf('nobody-found'));
  });

  it('is left out when there is an address, or nobody is known', () => {
    expect(render(pitchOf(), { known })).not.toContain('known-there');
    const nobody = { total: 0, people: [] };
    const out = render(pitchOf({ recipients: [], plan, contactHelp }), { known: nobody });
    expect(out).not.toContain('known-there');
    expect(out).toContain('nobody-found');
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
