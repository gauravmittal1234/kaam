import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ToldStage } from '@/modules/hiring/candidate';
import {
  CONNECTION_ENDED,
  type MailStatus,
  type MessageView,
  type TeamSide,
  type TrackerPitch,
} from '../types';
import { SendStatus, TrackerDetail } from './OutreachViews';
import { wordsOf } from '@/test/words';
import { uncheckedText } from '@/modules/pitch/types';
import { OwnWayCard, SelfSentForm } from './SelfSent';
import { StageTrack } from './StageTrack';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const READY: MailStatus = { state: 'ready', address: 'asha@gmail.example' };
const ENDED: MailStatus = { state: 'needs_reconnect', address: 'asha@gmail.example' };
const at = new Date('2026-12-26T06:00:00Z');

const message = (over: Partial<MessageView>): MessageView => ({
  id: 1,
  kind: 'first',
  step: 0,
  status: 'queued',
  dueAt: null,
  recipientType: 'hiring_manager',
  toName: 'Priya Example',
  toEmail: 'priya@tidewater.example',
  ccEmail: null,
  subject: 'Hello',
  body: 'Text',
  evidence: [],
  brokenRules: [],
  isEdited: false,
  draftFailure: null,
  approvedAt: at,
  sentAt: null,
  hasBounced: false,
  failure: null,
  isInDoubt: false,
  isSettled: false,
  cancelReason: null,
  attachments: [],
  fingerprint: 'as-shown',
  ...over,
});

const trackerPitch = (over: Partial<TrackerPitch>): TrackerPitch => ({
  pitchId: 12,
  isDirect: false,
  roleTitle: 'Engineer',
  companyId: 1,
  companyName: 'Tidewater',
  stage: 'sent',
  sentAt: at,
  appliedAt: null,
  selfSent: null,
  applied: null,
  hasPitch: true,
  roleId: 1,
  timeline: [],
  first: message({ status: 'sent', sentAt: at }),
  followUps: [message({ id: 2, kind: 'follow_up', step: 1, status: 'approved' })],
  areRepliesUnseen: false,
  replyCount: 0,
  needsAnswer: false,
  lastWriter: null,
  page: null,
  channelText: null,
  ...over,
});
const application = (over: Partial<TrackerPitch>, mail: MailStatus = READY) =>
  renderToStaticMarkup(<TrackerDetail view={trackerPitch(over)} mail={mail} />);

describe('a send in doubt on the pitch page', () => {
  const card = (mail: MailStatus) =>
    renderToStaticMarkup(
      <SendStatus pitchId={12} mail={mail} first={message({ isInDoubt: true })} sentAt={null} />,
    );

  it('offers to reconnect when Google has ended the connection: both answers need it', () => {
    const out = card(ENDED);
    expect(out).toContain('data-testid="settle"');
    expect(out).toContain('data-testid="connect-gmail"');
  });

  it('shows no connect panel while the connection works', () => {
    expect(card(READY)).not.toContain('data-testid="connect-gmail"');
  });
});

describe('after a send that failed because Google ended the connection', () => {
  const card = (mail: MailStatus) =>
    renderToStaticMarkup(
      <SendStatus
        pitchId={12}
        mail={mail}
        first={message({ status: 'failed', failure: CONNECTION_ENDED })}
        sentAt={null}
      />,
    );

  it('no longer asks to reconnect once Gmail is connected again', () => {
    expect(card(ENDED)).toContain('Google has ended the connection');
    expect(card(READY)).toContain('data-testid="connected-again"');
    expect(card(READY)).not.toContain('Google has ended the connection');
  });
});

describe('follow-ups on the tracker', () => {
  const view = (areRepliesUnseen: boolean): TrackerPitch => trackerPitch({ areRepliesUnseen });
  const html = (unseen: boolean) =>
    renderToStaticMarkup(<TrackerDetail view={view(unseen)} mail={READY} />);

  it('say why they wait, and offer no Send, while replies cannot be seen', () => {
    expect(html(true)).toContain('data-testid="replies-unseen"');
    expect(html(true)).not.toContain('data-testid="send-follow-up"');
    expect(html(false)).not.toContain('data-testid="replies-unseen"');
    expect(html(false)).toContain('data-testid="send-follow-up"');
  });
});

describe('what happens next on an application', () => {
  it('promises to tell them of a reply only while Rolish can see one', () => {
    expect(application({ followUps: [] })).toContain('We tell you when');
    for (const [over, mail] of [
      [{ followUps: [] }, ENDED],
      [{}, ENDED],
      [{ replyCount: 1, lastWriter: 'you' }, ENDED],
      [{ followUps: [] }, { state: 'not_connected' }],
      [{ areRepliesUnseen: true }, READY],
    ] as [Partial<TrackerPitch>, MailStatus][]) {
      const html = application(over, mail);
      expect(html).not.toContain('We tell you when');
      expect(html).toContain('Check your own inbox');
    }
    expect(application({}, ENDED)).toContain('href="/preferences#mailbox"');
  });

  it('says who wrote last, and lets them say that no answer is needed', () => {
    const waiting = application({ replyCount: 1, lastWriter: 'them', needsAnswer: true });
    expect(waiting).toContain('Tidewater wrote back');
    expect(waiting).toContain('data-testid="dismiss-answer"');
    const answered = application({ replyCount: 1, lastWriter: 'you' });
    expect(answered).toContain('You answered Tidewater');
    expect(answered).not.toContain('wrote back');
    expect(answered).not.toContain('data-testid="dismiss-answer"');
  });

  it('says plainly that they sent it themself, with every stage theirs to set', () => {
    const own = {
      sentAt: null,
      first: null,
      followUps: [],
      selfSent: { on: '2026-12-27', via: 'linkedin', stage: 'sent' },
    } as Partial<TrackerPitch>;
    const html = application(own);
    expect(html).toContain('You sent this yourself');
    expect(wordsOf(html, 'wide')).toContain('Rolish did not send it');
    // Shorter on a phone, and it still says what Rolish cannot do.
    expect(wordsOf(html, 'phone')).toContain('Rolish cannot see replies.');
    expect(html).toContain('aria-label="Move to Heard back"');
    expect(html).toContain('I have not sent it');
    expect(html).not.toContain('Review your pitch');
    expect(application({ ...own, stage: 'interview' })).not.toContain('I have not sent it');
    // On a pitch Rolish sent too: a call or a message on WhatsApp is not seen here.
    expect(application({})).toContain('aria-label="Move to Heard back"');
  });
});

describe('what a hiring team on Rolish did with it', () => {
  const team = (stage: ToldStage | null, over: Partial<TeamSide> = {}): TeamSide => ({
    applicationId: 5,
    stage,
    reached: null,
    shortlistedAt: null,
    hasWritten: false,
    ...over,
  });
  const applied = (over: Partial<TrackerPitch>) =>
    application({
      sentAt: null,
      appliedAt: at,
      first: null,
      page: null,
      channelText: null,
      ...over,
    });

  it('says “Shortlisted” in the steps and as the next move, never “Waiting”', () => {
    const out = applied({
      stage: 'replied',
      team: team('shortlisted', { reached: 'replied', shortlistedAt: at }),
    });
    expect(out).toMatch(/data-testid="tracker-stage"[^>]*>Shortlisted/);
    expect(out).toContain('You are shortlisted');
    expect(out).not.toMatch(/Waiting for a reply|>Heard back/);
  });

  it('says each later stage in the team’s own word', () => {
    expect(applied({ stage: 'interview', team: team('interview') })).toContain(
      'You moved to the interview stage',
    );
    expect(applied({ stage: 'offer', team: team('offer') })).toContain(
      'You moved to the offer stage',
    );
    expect(applied({ stage: 'offer', team: team('hired') })).toMatch(/tracker-stage"[^>]*>Hired/);
  });

  it('says a no kindly, once, with nothing to set', () => {
    const out = application({
      stage: 'not_a_fit',
      sentAt: at,
      team: team('not_moving_forward', { reached: 'not_a_fit' }),
    });
    expect(out).toContain('The hiring team is not moving forward');
    expect(out).toContain('Thank you for the work you put into this one.');
    expect(out).not.toMatch(/Not a fit|Move to|It ended/);
  });

  it('does not offer a step the team has already passed', () => {
    const out = application({
      stage: 'offer',
      sentAt: at,
      team: team('offer', { reached: 'offer' }),
    });
    expect(out).not.toMatch(/Move (back )?to Interview/);
    expect(application({ stage: 'offer', sentAt: at })).toContain('Move back to Interview');
  });
});

describe('a pitch that has not gone', () => {
  const card = (over: object) =>
    renderToStaticMarkup(
      <OwnWayCard pitchId={12} canMark today="2026-12-27" notChecked={0} flagged={0} {...over} />,
    );

  it('can be marked as sent another way, today or before, with unchecked text named', () => {
    // The form is in a dialog, which is not drawn until it is opened.
    expect(card({})).toContain('I sent it myself');
    const form = (notChecked: number, flagged: number) =>
      renderToStaticMarkup(
        <SelfSentForm
          id="own"
          today="2026-12-27"
          unchecked={uncheckedText(notChecked, flagged)}
          error={null}
          onSubmit={() => undefined}
        />,
      );
    expect(form(0, 0)).toContain('max="2026-12-27"');
    expect(form(0, 0)).toContain('cannot see replies');
    expect(form(0, 0)).not.toContain('data-testid="self-sent-unchecked"');
    expect(form(2, 1)).toContain('This pitch has 2 sentences not checked and 1 claim not backed.');
  });

  it('can be discarded even when there is nothing written to send', () => {
    expect(card({ canMark: false })).not.toContain('I sent it myself');
    expect(card({ canMark: false })).toContain('Discard this pitch');
  });
});

describe('the track on a row', () => {
  const track = (stage: 'sent' | 'interview' | 'closed' | 'drafted', replyCount = 0) =>
    renderToStaticMarkup(<StageTrack stage={stage} replyCount={replyCount} />);

  it('names the current step in words, and marks one step only', () => {
    expect(track('interview')).toContain('Now: </span>Interview');
    expect(track('interview').match(/aria-current="step"/g)).toHaveLength(1);
    expect(track('drafted')).not.toContain('aria-current');
    // Ended: only what is known to have happened.
    expect(track('closed').match(/\(done\)/g)).toHaveLength(1);
    expect(track('closed', 1).match(/\(done\)/g)).toHaveLength(2);
  });
});

describe('an application that went to a shared inbox', () => {
  const inbox = message({ status: 'sent', sentAt: at, toName: null, toEmail: 'careers@t.example' });
  const page = (over: Partial<TrackerPitch>) =>
    renderToStaticMarkup(
      <TrackerDetail
        view={trackerPitch({ channelText: 'Hi', followUps: [], ...over })}
        mail={READY}
        ways={<button>Remind me in a week</button>}
      />,
    );

  it('does not ask to write to an unknown “them”: the main step is one they can take', () => {
    const out = page({ first: inbox });
    expect(out).toContain('Remind me in a week');
    expect(out).not.toContain('Write on LinkedIn<');
    // Still there as a quiet choice, which says who to look for.
    expect(wordsOf(out, 'wide')).toContain('Find the recruiter on LinkedIn');
    expect(out).toContain('Get the message');
  });

  it('says in one line where it went: a hiring team on Rolish is no inbox', () => {
    const shared = page({ first: inbox, sentAt: at });
    expect(wordsOf(shared, 'wide')).toMatch(/Sent to a shared inbox on \d+ \w+\./);
    // Who has it stands on the row under it: a phone says the day alone.
    expect(wordsOf(shared, 'phone')).toMatch(/Sent \d+ \w+\./);
    const team = { stage: 'new', hasWritten: false } as unknown as TrackerPitch['team'];
    const out = page({ first: null, sentAt: at, team });
    expect(wordsOf(out, 'wide')).toMatch(/Sent to the hiring team on Rolish on \d+ \w+\./);
    expect(out).not.toContain('shared inbox');
  });

  it('offers the message by name where somebody is known', () => {
    const out = page({});
    expect(out).toContain('write to Priya Example on LinkedIn');
    expect(out).toContain('Write on LinkedIn<');
    expect(out).not.toContain('Remind me in a week');
  });
});

describe('once somebody has answered', () => {
  const page = (over: Partial<TrackerPitch>, stage?: TrackerPitch['stage']) =>
    renderToStaticMarkup(
      <TrackerDetail
        view={trackerPitch({ channelText: 'Hi', followUps: [], ...over })}
        mail={READY}
        stage={stage}
      >
        <li>Your interview</li>
      </TrackerDetail>,
    );

  it.each([
    ['a reply', page({ stage: 'replied', replyCount: 1, lastWriter: 'them' })],
    ['a stage set by hand', page({ stage: 'replied' })],
    ['an interview kept with it', page({}, 'interview')],
    ['an offer', page({ stage: 'offer' })],
  ])('there is no advice to write on LinkedIn: %s', (_, out) => {
    expect(out).not.toContain('LinkedIn');
  });

  it('what is on now stands apart from the timeline, which is what has happened', () => {
    const [now, history] = page({}).split('data-testid="timeline"');
    expect(now).toContain('data-testid="now-and-next"');
    expect(now).toContain('Your interview');
    expect(history).not.toContain('Your interview');
  });
});
