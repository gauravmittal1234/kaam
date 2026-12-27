import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_ENDED, type MailStatus, type MessageView, type TrackerPitch } from '../types';
import { SendCard, TrackerDetail } from './OutreachViews';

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

describe('a send in doubt on the pitch page', () => {
  const card = (mail: MailStatus) =>
    renderToStaticMarkup(
      <SendCard
        pitchId={12}
        mail={mail}
        isDevMailbox={false}
        first={message({ isInDoubt: true })}
        sentAt={null}
        hasVoiceIntro={false}
      />,
    );

  it('offers to reconnect when Google has ended the connection: both answers need it', () => {
    const out = card(ENDED);
    expect(out).toContain('data-testid="settle"');
    expect(out).toContain('data-testid="connect-gmail"');
    expect(out).toContain('id="send"');
  });

  it('shows no connect panel while the connection works', () => {
    expect(card(READY)).not.toContain('data-testid="connect-gmail"');
  });
});

describe('after a send that failed because Google ended the connection', () => {
  const card = (mail: MailStatus) =>
    renderToStaticMarkup(
      <SendCard
        pitchId={12}
        mail={mail}
        isDevMailbox={false}
        first={message({ status: 'failed', failure: CONNECTION_ENDED })}
        sentAt={null}
        hasVoiceIntro={false}
      />,
    );

  it('no longer asks to reconnect once Gmail is connected again', () => {
    expect(card(ENDED)).toContain('Google has ended the connection');
    expect(card(READY)).toContain('data-testid="connected-again"');
    expect(card(READY)).not.toContain('Google has ended the connection');
  });
});

describe('the send card for a company on hold', () => {
  const card = (sentAt: Date | null) =>
    renderToStaticMarkup(
      <SendCard
        pitchId={12}
        mail={READY}
        isDevMailbox={false}
        first={null}
        sentAt={sentAt}
        hasVoiceIntro={false}
        holdText="Pitches to this company are on hold."
      />,
    );

  it('says so in place of the Send button, and leaves a sent pitch as it was', () => {
    expect(card(null)).toContain('data-testid="pitch-on-hold"');
    expect(card(null)).not.toContain('data-testid="send-pitch"');
    expect(card(at)).not.toContain('data-testid="pitch-on-hold"');
  });
});

describe('follow-ups on the tracker', () => {
  const view = (areRepliesUnseen: boolean): TrackerPitch => ({
    pitchId: 12,
    roleTitle: 'Engineer',
    companyId: 1,
    companyName: 'Tidewater',
    stage: 'sent',
    sentAt: at,
    appliedAt: null,
    timeline: [],
    first: message({ status: 'sent', sentAt: at }),
    followUps: [message({ id: 2, kind: 'follow_up', step: 1, status: 'approved' })],
    areRepliesUnseen,
    replyCount: 0,
    page: null,
    channelText: null,
  });
  const html = (unseen: boolean) =>
    renderToStaticMarkup(<TrackerDetail view={view(unseen)} mail={READY} />);

  it('say why they wait, and offer no Send, while replies cannot be seen', () => {
    expect(html(true)).toContain('data-testid="replies-unseen"');
    expect(html(true)).not.toContain('data-testid="send-follow-up"');
    expect(html(false)).not.toContain('data-testid="replies-unseen"');
    expect(html(false)).toContain('data-testid="send-follow-up"');
  });
});
