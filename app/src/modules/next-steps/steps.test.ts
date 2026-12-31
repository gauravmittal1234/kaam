import { describe, expect, it } from 'vitest';
import { countSteps } from './index';
import { isNews, isStanding, nextSteps, quietLine, titleBeside, type Facts } from './steps';

const NOW = new Date('2026-12-27T06:00:00Z');
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const JOB = { roleTitle: 'Senior PM', companyName: 'Lantern (fictional)' };

const NONE: Facts = {
  offers: [],
  interviews: [],
  conversations: [],
  applications: [],
  tracked: [],
  pitches: [],
  preps: [],
  reminders: [],
  canPrepare: true,
  isGmailLost: false,
};
// Only the fields the list reads. The rest of each shape is not its business.
const facts = (some: Record<string, unknown>) => ({ ...NONE, ...some }) as unknown as Facts;
const offer = { id: 1, ...JOB, status: 'open', answerBy: '2026-12-28', isPastDue: false };
const interview = { id: 2, ...JOB, pitchId: 9, slots: [], startsAt: null, isOnHold: false };
const pitch = { id: 9, ...JOB, status: 'needs_review' };
const tracked = { pitchId: 9, ...JOB, draftsToApprove: 0, sentAt: null, appliedAt: null };
const keys = (some: Record<string, unknown>) => nextSteps(facts(some), NOW).map((s) => s.key);

describe('nextSteps', () => {
  it('asks to answer an invitation, and goes quiet once it is answered', () => {
    const asked = { invitationId: 5, ...JOB, status: 'waiting', needsAnswer: true };
    const [step] = nextSteps(facts({ invitations: [asked] }), NOW);
    expect(step).toMatchObject({
      key: 'invitation-5',
      title: 'Lantern (fictional) invites you to talk',
      about: 'Senior PM · Lantern (fictional)',
      href: '/messages/invitations/5',
    });
    expect(keys({ invitations: [{ ...asked, status: 'declined', needsAnswer: false }] })).toEqual(
      [],
    );
  });

  it('says that a pitch waits for their own AI, and that a follow-up of theirs is due', () => {
    const waiting = { ...pitch, status: 'drafting', writer: 'own_ai', stage: 'waiting' };
    expect(nextSteps(facts({ pitches: [waiting] }), NOW)).toMatchObject([
      { key: 'own-ai-9', title: 'Ready for your AI to write', href: '/pitches/9' },
    ]);
    const due = { ...tracked, nextFollowUpAt: inDays(-1) };
    expect(keys({ tracked: [due] })).toEqual([]);
    expect(keys({ tracked: [due], isForOwnAi: true })).toEqual(['follow-up-due-9']);
    expect(keys({ tracked: [{ ...due, nextFollowUpAt: inDays(1) }], isForOwnAi: true })).toEqual(
      [],
    );
  });

  it('leads to the recorder from ten minutes before until a quarter of an hour in', () => {
    const at = (minutes: number, some = {}) =>
      nextSteps(
        facts({
          canRecord: true,
          interviews: [
            {
              ...interview,
              status: 'booked',
              startsAt: new Date(NOW.getTime() + minutes * 60_000),
              endsAt: new Date(NOW.getTime() + (minutes + 45) * 60_000),
            },
          ],
          ...some,
        }),
        NOW,
      )[0];
    expect(at(10)).toMatchObject({
      title: 'Lantern (fictional) in 10 minutes',
      isUrgent: true,
      href: '/notetaker/record?interview=2',
    });
    expect(at(1)?.title).toBe('Lantern (fictional) in 1 minute');
    expect(at(-15)?.title).toBe('Your interview with Lantern (fictional) has begun');
    expect(at(-16)).toBeUndefined();
    expect(at(11)?.href).not.toContain('/notetaker/record');
    expect(at(5, { canRecord: false })?.href).not.toContain('/notetaker');
  });

  it('never asks to send what cannot go today', () => {
    const route = { kind: 'inbox', isOpen: true, to: null, opensOn: null, applyUrl: null };
    const titleWith = (some: Record<string, unknown>) =>
      nextSteps(
        facts({
          pitches: [{ ...pitch, roleId: 4 }],
          routes: new Map([[4, { ...route, ...some }]]),
        }),
        NOW,
      )[0]?.title;
    expect(titleWith({})).toBe('Review your pitch');
    expect(titleWith({ isOpen: false, opensOn: new Date('2027-01-05T06:00:00Z') })).toBe(
      'Your pitch can go from 5 Jan',
    );
    expect(
      nextSteps(
        facts({
          pitches: [{ ...pitch, roleId: 4 }],
          routes: new Map([[4, { ...route, opensOn: new Date('2027-01-05T06:00:00Z') }]]),
        }),
        NOW,
      )[0]?.state,
    ).toBe('Can go from 5 Jan');
    expect(titleWith({ kind: 'none', isOpen: false, applyUrl: 'https://jobs.example/4' })).toBe(
      'Your pitch is ready to apply with on their page',
    );
  });

  it('says how far off an interview is, not only its date', () => {
    const at = (days: number) =>
      nextSteps(
        facts({ interviews: [{ ...interview, status: 'booked', startsAt: inDays(days) }] }),
        NOW,
      )[0]?.when;
    expect(at(10)).toMatch(/, in 10 days$/);
    expect(at(1)).toMatch(/, tomorrow$/);
  });

  it('is empty when nothing waits', () => {
    expect(nextSteps(NONE, NOW)).toEqual([]);
  });

  it('puts an offer first, then interviews, then people who wrote, then drafts', () => {
    expect(
      keys({
        pitches: [pitch],
        tracked: [{ ...tracked, pitchId: 7, draftsToApprove: 2, sentAt: NOW }],
        conversations: [{ pitchId: 7, ...JOB, unreadCount: 1 }],
        applications: [{ applicationId: 5, ...JOB, unreadMessages: 3 }],
        interviews: [
          { ...interview, id: 3, status: 'booked', startsAt: inDays(3) },
          { ...interview, status: 'proposed', slots: [{ startsAt: inDays(2), isPast: false }] },
        ],
        offers: [offer],
      }),
    ).toEqual([
      'offer-1',
      'times-2',
      'interview-3',
      'message-5',
      'reply-7',
      'follow-up-7',
      'review-9',
    ]);
  });

  it('goes by the day among offers and interviews, whichever they are', () => {
    const booked = { ...interview, status: 'booked', startsAt: inDays(2) };
    const later = { ...offer, id: 4, answerBy: '2026-12-31' };
    const undated = { ...offer, id: 5, answerBy: null };
    expect(keys({ offers: [offer, later, undated], interviews: [booked] })).toEqual([
      'offer-5',
      'offer-1',
      'interview-2',
      'offer-4',
    ]);
  });

  it('puts a lost Gmail connection before everything, counted on no section', () => {
    const steps = nextSteps(facts({ isGmailLost: true, offers: [offer] }), NOW);
    expect(steps.map((step) => step.key)).toEqual(['reconnect-gmail', 'offer-1']);
    expect(steps[0]).toMatchObject({ title: 'Reconnect Gmail', pitchId: null, isUrgent: true });
    expect(countSteps(steps)).toEqual({ applications: 1, messages: 0 });
  });

  it('names the person on a saved job they asked to be reminded of', () => {
    const person = {
      ...{ id: 4, roleId: 12, relation: 'hiring_manager' as const, name: 'Meera Iyer' },
      ...{ title: null, profileUrl: null, email: null, note: 'Send the case study' },
      ...{
        remindOn: '2026-12-30',
        isDone: false,
        roleTitle: 'Data Analyst',
        companyName: 'Swiggy',
      },
    };
    const [step] = nextSteps(facts({ people: [person] }), NOW);
    expect(step).toMatchObject({
      title: 'Get back to Meera Iyer',
      about: 'Data Analyst · Swiggy',
      when: 'Send the case study',
      href: '/matches/12#known-people',
    });
  });

  it('shows a reminder whose day has come, with its note, until the application is over', () => {
    const reminder = { pitchId: 9, note: 'Ask about the team', isDue: true };
    const [step] = nextSteps(facts({ reminders: [reminder], tracked: [tracked] }), NOW);
    expect(step).toMatchObject({
      key: 'reminder-9',
      title: 'You asked to be reminded',
      when: 'Ask about the team',
      pitchId: 9,
    });
    const over = [{ ...tracked, stage: 'closed' }];
    expect(keys({ reminders: [reminder], tracked: over })).toEqual([]);
    expect(keys({ reminders: [reminder] })).toEqual([]);
  });

  it('counts an application once, however many steps it has', () => {
    const steps = nextSteps(
      facts({
        offers: [{ ...offer, pitchId: 9 }],
        interviews: [{ ...interview, status: 'booked', startsAt: inDays(3) }],
      }),
      NOW,
    );
    expect(steps).toHaveLength(2);
    expect(countSteps(steps)).toEqual({ applications: 1, messages: 0 });
  });

  it('counts one that waits for an answer on Applications and on Messages', () => {
    const steps = nextSteps(
      facts({
        conversations: [{ pitchId: 7, ...JOB, unreadCount: 0, needsAnswer: true }],
        applications: [{ applicationId: 5, pitchId: 9, ...JOB, unreadMessages: 1 }],
        pitches: [pitch],
        invitations: [{ invitationId: 5, ...JOB, status: 'waiting', needsAnswer: true }],
      }),
      NOW,
    );
    // Two applications: 9 has a draft to read as well. The invitation is on none.
    expect(countSteps(steps)).toEqual({ applications: 2, messages: 3 });
  });

  it('says which application each step belongs to', () => {
    const steps = nextSteps(
      facts({
        offers: [{ ...offer, pitchId: 11 }],
        interviews: [{ ...interview, status: 'booked', startsAt: inDays(3) }],
        applications: [{ applicationId: 5, pitchId: 12, ...JOB, unreadMessages: 1 }],
        conversations: [{ pitchId: 7, ...JOB, unreadCount: 1 }],
        pitches: [{ ...pitch, id: 13 }],
      }),
      NOW,
    );
    expect(steps.map((step) => step.pitchId)).toEqual([11, 9, 12, 7, 13]);
  });

  it('keeps a reply that was read until it is answered', () => {
    const read = { pitchId: 7, ...JOB, unreadCount: 0, needsAnswer: true };
    expect(nextSteps(facts({ conversations: [read] }), NOW)).toMatchObject([
      {
        key: 'answer-7',
        title: `Answer ${JOB.companyName}`,
        action: 'Answer',
        section: 'messages',
      },
    ]);
    expect(keys({ conversations: [{ ...read, unreadCount: 1 }] })).toEqual(['reply-7']);
    expect(keys({ conversations: [{ ...read, needsAnswer: false }] })).toEqual([]);
  });

  it('keeps a hiring message that was read until it is answered', () => {
    const read = { applicationId: 5, pitchId: 7, ...JOB, unreadMessages: 0, needsAnswer: true };
    expect(nextSteps(facts({ applications: [read] }), NOW)).toMatchObject([
      { key: 'answer-hiring-5', action: 'Answer', section: 'messages', href: '/messages/hiring/5' },
    ]);
    expect(keys({ applications: [{ ...read, unreadMessages: 1 }] })).toEqual(['message-5']);
    expect(keys({ applications: [{ ...read, needsAnswer: false }] })).toEqual([]);
  });

  describe('news from a hiring team', () => {
    const moved = (stage: string, some = {}) => ({
      applicationId: 5,
      pitchId: 9,
      ...JOB,
      unreadMessages: 0,
      isOnHold: false,
      stage,
      unseenStage: { eventId: 40, stage },
      ...some,
    });

    it('leads with a shortlist that has not been seen, on Home and on the badge', () => {
      const steps = nextSteps(
        facts({ applications: [moved('shortlisted')], pitches: [pitch] }),
        NOW,
      );
      expect(steps[0]).toMatchObject({
        key: 'news-5',
        section: 'applications',
        pitchId: 9,
        title: 'You are shortlisted',
        action: 'Prepare',
        href: '/tracker/9#prep',
      });
      expect(isNews(steps[0]!)).toBe(true);
      expect(countSteps(nextSteps(facts({ applications: [moved('shortlisted')] }), NOW))).toEqual({
        applications: 1,
        messages: 0,
      });
    });

    it('keeps a shortlist that was seen until its stage changes, and counts it on no badge', () => {
      const seen = { unseenStage: null };
      const steps = nextSteps(facts({ applications: [moved('shortlisted', seen)] }), NOW);
      expect(steps).toMatchObject([
        { key: 'shortlist-5', pitchId: 9, title: 'You are shortlisted', action: 'Prepare' },
      ]);
      expect(isStanding(steps[0]!)).toBe(true);
      expect(isNews(steps[0]!)).toBe(false);
      expect(countSteps(steps)).toEqual({ applications: 0, messages: 0 });
      for (const stage of ['interview', 'offer', 'hired', 'not_moving_forward']) {
        expect(keys({ applications: [moved(stage, seen)] })).toEqual([]);
      }
    });

    it('says nothing of a shortlist while the company is on hold, or once times are offered', () => {
      const seen = { unseenStage: null };
      expect(keys({ applications: [moved('shortlisted', { isOnHold: true })] })).toEqual([]);
      expect(keys({ applications: [moved('shortlisted', { ...seen, isOnHold: true })] })).toEqual(
        [],
      );
      const booked = { ...interview, status: 'booked', startsAt: inDays(3) };
      expect(keys({ applications: [moved('shortlisted', seen)], interviews: [booked] })).toEqual([
        'interview-2',
      ]);
    });

    it('puts a shortlist that was seen after what is dated and before drafts', () => {
      const booked = { ...interview, pitchId: 7, status: 'booked', startsAt: inDays(3) };
      expect(
        keys({
          applications: [moved('shortlisted', { unseenStage: null })],
          interviews: [booked],
          pitches: [{ ...pitch, id: 11 }],
        }),
      ).toEqual(['interview-2', 'shortlist-5', 'review-11']);
    });

    it('offers no preparing where it is switched off', () => {
      const [step] = nextSteps(
        facts({ applications: [moved('shortlisted')], canPrepare: false }),
        NOW,
      );
      expect(step).toMatchObject({ action: 'See your application', href: '/tracker/9' });
    });

    it('never announces that a team is not moving forward', () => {
      expect(keys({ applications: [moved('not_moving_forward')] })).toEqual([]);
    });

    it('says a stage once: not when the interview or the offer itself is there', () => {
      const booked = { ...interview, status: 'booked', startsAt: inDays(3) };
      expect(keys({ applications: [moved('interview')] })).toEqual(['news-5']);
      expect(keys({ applications: [moved('interview')], interviews: [booked] })).toEqual([
        'interview-2',
      ]);
      expect(keys({ applications: [moved('offer')] })).toEqual(['news-5']);
      expect(keys({ applications: [moved('offer')], offers: [{ ...offer, pitchId: 9 }] })).toEqual([
        'offer-1',
      ]);
      expect(keys({ applications: [moved('hired')] })).toEqual(['news-5']);
    });

    it('comes after an offer to answer and a time to choose', () => {
      const times = {
        ...interview,
        pitchId: 7,
        status: 'proposed',
        slots: [{ startsAt: inDays(2), isPast: false }],
      };
      expect(
        keys({ applications: [moved('shortlisted')], offers: [offer], interviews: [times] }),
      ).toEqual(['offer-1', 'times-2', 'news-5']);
    });
  });

  it('leaves out what the candidate can do nothing about', () => {
    expect(
      keys({
        offers: [
          { ...offer, isPastDue: true },
          { ...offer, isOnHold: true },
          { ...offer, status: 'accepted' },
        ],
        interviews: [
          { ...interview, status: 'proposed', slots: [{ startsAt: inDays(-1), isPast: true }] },
          { ...interview, status: 'change_asked' },
          { ...interview, status: 'booked', startsAt: inDays(30) },
        ],
        pitches: [{ ...pitch, status: 'drafting' }],
      }),
    ).toEqual([]);
  });

  it('asks how an interview went once it is over, until they say so or the next one is planned', () => {
    const over = {
      ...interview,
      status: 'booked',
      startsAt: inDays(-1),
      endsAt: inDays(-1),
      hasStarted: true,
      outcome: null,
    };
    const [step] = nextSteps(facts({ interviews: [over] }), NOW);
    expect(step).toMatchObject({ key: 'went-2', asksAbout: 2, isUrgent: false });
    expect(keys({ interviews: [{ ...over, outcome: 'waiting' }] })).toEqual([]);
    const next = { ...interview, id: 3, status: 'booked', startsAt: inDays(3), endsAt: inDays(3) };
    expect(keys({ interviews: [over, next] })).toEqual(['interview-3']);
  });

  it('does not ask for a pitch again once it was sent or applied with', () => {
    const approved = { ...pitch, status: 'approved' };
    expect(keys({ pitches: [approved], tracked: [tracked] })).toEqual(['send-9']);
    expect(keys({ pitches: [approved], tracked: [{ ...tracked, sentAt: NOW }] })).toEqual([]);
    expect(keys({ pitches: [approved], tracked: [{ ...tracked, appliedAt: NOW }] })).toEqual([]);
    const selfSent = { on: '2026-12-27', via: 'linkedin', stage: 'sent' };
    expect(keys({ pitches: [approved], tracked: [{ ...tracked, selfSent }] })).toEqual([]);
  });

  it('opens the preparation that exists, offers one that does not, and is silent when it is off', () => {
    const booked = { ...interview, status: 'booked', startsAt: inDays(3) };
    const first = (some: Record<string, unknown>) =>
      nextSteps(facts({ interviews: [booked], ...some }), NOW)[0];
    expect(first({})).toMatchObject({ action: 'Prepare', href: '/prep/new?interview=2' });
    expect(first({ preps: [{ id: 4, startsAt: booked.startsAt }] })).toMatchObject({
      action: 'Open your preparation',
      href: '/prep/4',
    });
    expect(first({ canPrepare: false })).toMatchObject({
      title: 'Interview with Lantern (fictional)',
      href: '/tracker/9',
    });
  });

  it('marks as urgent only what is due within two days', () => {
    const urgent = (some: Record<string, unknown>) => nextSteps(facts(some), NOW)[0]?.isUrgent;
    expect(urgent({ offers: [offer] })).toBe(true);
    expect(urgent({ offers: [{ ...offer, answerBy: '2027-01-15' }] })).toBe(false);
    expect(urgent({ offers: [{ ...offer, answerBy: null }] })).toBe(false);
  });
});

describe('saying the company once', () => {
  it('leaves the company out of the quiet line when the title has it', () => {
    const about = 'Senior PM · Lantern';
    expect(quietLine({ title: 'Answer the offer from Lantern', about })).toBe('Senior PM');
    expect(quietLine({ title: 'Review your pitch', about })).toBe(about);
    // A line that is only the company stays: an empty line would say nothing.
    expect(quietLine({ title: 'Lantern sent you a message', about: 'Lantern' })).toBe('Lantern');
  });

  it('shortens a title that stands beside the company', () => {
    expect(titleBeside('Answer the offer from Lantern', 'Lantern')).toBe('Answer the offer');
    expect(titleBeside('Prepare for your interview with Lantern', 'Lantern')).toBe(
      'Prepare for your interview',
    );
    expect(titleBeside('Lantern sent you a message', 'Lantern')).toBe('Lantern sent you a message');
  });
});
