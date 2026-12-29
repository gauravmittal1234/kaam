import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Conversation, MessageView } from '../types';
import { ConversationView } from './OutreachViews';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));

const draft: MessageView = {
  id: 7,
  kind: 'reply',
  step: null,
  status: 'needs_approval',
  dueAt: null,
  recipientType: null,
  toName: 'Priya Example',
  toEmail: 'priya@tidewater.example',
  ccEmail: null,
  subject: 'Re: One idea',
  body: 'Tuesday works.',
  fingerprint: 'f'.repeat(64),
  evidence: [],
  brokenRules: [],
  isEdited: true,
  draftFailure: null,
  approvedAt: null,
  sentAt: null,
  hasBounced: false,
  failure: null,
  isInDoubt: false,
  isSettled: false,
  cancelReason: null,
  attachments: [],
};
const conversation: Conversation = {
  pitchId: 1,
  roleTitle: 'Senior Product Manager',
  companyId: 1,
  companyName: 'Tidewater Pay (fictional)',
  stage: 'replied',
  heard: null,
  entries: [],
  draft,
  needsAnswer: true,
  // Someone else wrote after the draft was saved.
  replyTo: { replyId: 9, address: 'ravi@tidewater.example', name: 'Ravi Example' },
};
const card = (value: Conversation) =>
  renderToStaticMarkup(
    <ConversationView
      conversation={value}
      mail={{ state: 'ready', address: null }}
      canUseAi={false}
    />,
  ).split('data-testid="reply-card"')[1]!;

describe('the reply card', () => {
  it.each(['needs_approval', 'approved', 'failed', 'queued', 'drafting'] as const)(
    'names the person a %s draft goes to, in the heading too',
    (status) => {
      const html = card({ ...conversation, draft: { ...draft, status } });
      expect(html).toContain('priya@tidewater.example');
      // Ravi is named only where the card says that he wrote later.
      expect(html.match(/data-testid="reply-to">[^<]*/)?.[0] ?? html.split('</p>')[0]).not.toMatch(
        /ravi/i,
      );
    },
  );

  it('says when someone else has written since', () => {
    expect(card(conversation)).toMatch(/Ravi Example[^<]*wrote after this was started/);
  });

  it('names the latest person when there is no draft yet', () => {
    const html = card({ ...conversation, draft: null });
    expect(html).toContain('To Ravi Example (ravi@tidewater.example)');
  });

  it('does not say that nobody replied, once they said they were answered elsewhere', () => {
    const none = { ...conversation, draft: null, replyTo: null, needsAnswer: false };
    const html = card({ ...none, heard: 'outside' });
    expect(html).toContain('Heard back outside Rolish');
    expect(html).not.toMatch(/Nobody has replied|as soon as someone does/);
    expect(card(none)).toContain('Nobody has replied yet');
  });
});
