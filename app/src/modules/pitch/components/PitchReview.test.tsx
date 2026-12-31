import type { ComponentProps } from 'react';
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
  isPutFirst: false,
};

const pitchOf = (over: Partial<PitchView> = {}): PitchView => ({
  id: 12,
  status: 'needs_review',
  stage: 'done',
  writer: 'rolish',
  ownPages: [],
  failure: null,
  topics: null,
  checkStatus: 'idle',
  createdAt: at,
  draftingSince: at,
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
      checkedBy: 'ai',
    },
  ],
  counts: { supported: 1, flagged: 0, notChecked: 0 },
  brokenRules: [],
  recipients: [priya],
  plan: { to: priya, cc: null, followUps: [], missing: [], needAddress: [], skipped: [] },
  contactHelp: null,
  voice: { isAvailable: true, isIncluded: false, durationSeconds: 30 },
  research: null,
  approval: { approvedAt: null, voidedAt: null, blockers: [], fingerprint: 'as-shown' },
  ...over,
});

const render = (
  pitch: PitchView,
  props: Partial<Omit<ComponentProps<typeof PitchReview>, 'pitch'>> = {},
) =>
  renderToStaticMarkup(
    <ToastProvider>
      <PitchReview pitch={pitch} fromEmail="asha@gmail.example" now={at} {...props} />
    </ToastProvider>,
  );

const approval = { approvedAt: at, voidedAt: null, blockers: [], fingerprint: 'as-shown' };
/** The one press that sends it, handed in by outreach, and the one that applies, by hiring. */
const sendAct = <button>Send to Priya Example</button>;
const applyAct = <button>Apply through Rolish</button>;
const CONTROLS = /<(form|input|select|textarea|fieldset)\b|Send to Priya|>Restore|>Remove/;

describe('a pitch still in review', () => {
  it('can be edited and sent, with one button for it', () => {
    const out = render(pitchOf(), { sendAct });
    expect(out).toMatch(CONTROLS);
    expect(out).toContain('Send to Priya Example');
    expect(out).toContain('Nothing goes until you confirm it.');
    expect(out).not.toMatch(/Approve/);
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

describe('a pitch they applied with through Rolish', () => {
  for (const status of ['needs_review', 'approved'] as const) {
    it(`is a record, with the application as the way on (${status})`, () => {
      const out = render(pitchOf({ status }), { appliedAt: at, sendSlot: 'SEND' });
      expect(out).not.toMatch(CONTROLS);
      expect(out).not.toContain('SEND');
      expect(out).not.toContain('Nothing is sent yet');
      expect(out).not.toContain('Who it goes to');
      expect(out).not.toContain('priya@tidewater.example');
      expect(out).not.toContain('Rolish adds one line');
      expect(out).toContain('Applied through Rolish');
      expect(out).toMatch(/href="\/tracker\/12"[^>]*>Open your application/);
    });
  }
});

describe('a pitch for a role that takes applications through Rolish', () => {
  const apply = { blockers: [], act: applyAct };
  it('has applying as its main button, and email as the second choice', () => {
    const out = render(pitchOf(), { apply, sendAct: <button>Email Priya Example</button> });
    expect(out).toContain('Apply through Rolish');
    expect(out).toContain('By email instead');
    // Folded away with the people, not beside the main button.
    expect(out.indexOf('Email Priya Example')).toBeLessThan(out.indexOf('apply-bar'));
    expect(out).toContain('Their hiring team, on Rolish');
    expect(out).not.toContain('People, needs you');
  });

  it('does not ask for an address, since applying needs none', () => {
    const plan = { ...pitchOf().plan!, to: null };
    const blocked = { ...pitchOf().approval, blockers: ['Add at least one person.'] };
    const out = render(pitchOf({ recipients: [], plan, approval: blocked }), { apply });
    expect(out).toContain('Apply through Rolish');
    expect(out).not.toContain('Before you can');
    expect(out).not.toContain('email-instead');
  });

  it('says what is in the way instead of leading to a page that refuses', () => {
    const out = render(pitchOf(), {
      apply: { blockers: ['Fix the resume first.'], act: applyAct },
    });
    expect(out).toContain('Before you can apply');
    expect(out).toContain('Fix the resume first.');
    expect(out).not.toContain('>Apply through Rolish</button>');
  });
});

describe('somebody who had a pitch this week', () => {
  it('is said before anything is pressed, with choosing someone else as the way on', () => {
    const out = render(pitchOf(), {
      sendAct,
      tooSoon: { from: at, text: 'You can write to them from 4 Jan.' },
    });
    expect(out).toContain('You can write to them from 4 Jan.');
    expect(out).toContain('Choose someone else');
    expect(out).not.toContain('Send to Priya');
    // The badge gives the day, in place of asking for a review.
    expect(out).toMatch(/data-testid="pitch-status"[^>]*>(<[^>]+>)*Can go from \d{1,2} \w{3}/);
    expect(out).not.toContain('Needs your review');
  });
});

describe('the three steps', () => {
  it('stand in the order they are done: Who gets it, Read, Send', () => {
    const out = render(pitchOf(), { sendAct });
    const at = ['>Who gets it<', '>Read<', 'Send to Priya'].map((words) => out.indexOf(words));
    expect(Math.min(...at)).toBeGreaterThan(-1);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
  });

  it('end on their own page when there is no address, with nothing to send', () => {
    const plan = { ...pitchOf().plan!, to: null };
    const out = render(pitchOf({ recipients: [], plan }), {
      sendAct,
      applyOnPage: <button>Apply on their page with this pitch</button>,
    });
    expect(out).toContain('No address found yet');
    expect(out).toContain('Apply on their page with this pitch');
    expect(out).not.toContain('Send to Priya');
  });

  it('keep who gets it on one line, with what changes it folded away', () => {
    const out = render(pitchOf(), { sendAct });
    expect(out).toMatch(/data-testid="mail-to"[\s\S]*Priya Example[\s\S]*priya@tidewater.example/);
    expect(out).toMatch(/aria-expanded="false" aria-controls="recipient-choices"/);
    expect(out).toMatch(/id="recipient-choices"[^>]* hidden=""/);
    // With nobody to write to there is nothing to fold.
    const plan = { ...pitchOf().plan!, to: null };
    const nobody = render(pitchOf({ recipients: [], plan }));
    expect(nobody).not.toMatch(/id="recipient-choices"[^>]* hidden=""/);
  });

  it('say what follows for exactly these people', () => {
    expect(render(pitchOf())).toMatch(
      /If nobody answers, a follow-up is drafted for Priya[^<]* about \d[^<]* only if you approve it\./,
    );
  });
});

describe('the email way of a role that takes applications on Rolish', () => {
  const help: PitchView['contactHelp'] = {
    reason: 'nobody_named',
    options: [{ kind: 'apply_link', url: 'https://jobs.example/12' }],
  } as unknown as PitchView['contactHelp'];

  it('never sends them off to the company’s own page', () => {
    expect(render(pitchOf({ contactHelp: help }))).toContain('Open the application page');
    expect(
      render(pitchOf({ contactHelp: help }), { apply: { blockers: [], act: applyAct } }),
    ).not.toContain('Open the application page');
  });

  it('says a weekly limit there, and does not mark People as theirs to do', () => {
    const out = render(pitchOf(), {
      apply: { blockers: [], act: applyAct },
      sendAct,
      tooSoon: { from: at, text: 'You can write to them from 4 Jan.' },
    });
    expect(out).toContain('You can write to them from 4 Jan.');
    expect(out).toContain('Apply through Rolish');
    expect(out).not.toContain('Send to Priya');
    expect(out).not.toContain('needs you');
  });
});

describe('a pitch with a part missing', () => {
  it('still shows the parts that did load, with nothing to send', () => {
    const email = pitchOf().documents!.email;
    const out = render(pitchOf({ documents: null, partDocuments: [email] }), { sendAct });
    expect(out).toContain('data-testid="pitch-unreadable"');
    expect(out).toContain('data-testid="part-document"');
    expect(out).toContain(email.body);
    expect(out).not.toContain('Send to Priya');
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

  it('is read-only: no forms, no editing, no sending', () => {
    const out = render(sent, { sendAct });
    expect(out).not.toMatch(CONTROLS);
    expect(out).not.toMatch(/Edit<span/);
    // What was sent is still all there.
    expect(out).toContain('One idea for your checkout');
    expect(out).toContain('priya@tidewater.example');
  });

  it('says Sent with the date, not Approved, and links to its application', () => {
    const out = render(sent);
    expect(out).toMatch(/data-testid="pitch-status">Sent 27 Dec( 2026)?</);
    expect(out).not.toContain('>Approved<');
    expect(out).toContain('href="/tracker/12"');
  });
});

describe('a pitch whose email is on its way', () => {
  it('cannot be changed while it is being sent', () => {
    const out = render(pitchOf({ status: 'approved', approval }), { isSending: true, sendAct });
    expect(out).not.toMatch(CONTROLS);
  });
});
