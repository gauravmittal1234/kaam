import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ApplicationDetail } from '../applications';
import type { OwnApplication, OwnThread } from '../candidate';
import { MessagesView } from './ApplicantViews';
import { OwnThreadView } from './CandidateViews';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  usePathname: () => '/',
}));

const at = new Date('2026-12-26T06:00:00Z');
const open = {
  applicationId: 7,
  candidateName: 'Asha Sample',
  roleTitle: 'Senior Product Manager',
  emailSubject: 'An idea',
  caseStudyTitle: null,
  stage: 'new',
  stageChangedAt: at,
  receivedAt: at,
  messages: [],
  hasOlderMessages: false,
  paged: {},
} as unknown as ApplicationDetail;

describe('hiring Messages with somebody open who was never written to', () => {
  const html = renderToStaticMarkup(<MessagesView conversations={[]} open={open} />);
  it('lists that person as a new message, and does not say there are no conversations', () => {
    expect(html).not.toContain('No conversations yet');
    expect(html.match(/data-testid="conversation-row"/g)).toHaveLength(1);
    expect(html).toContain('New message');
    expect(html).toContain('href="/hiring/messages?application=7"');
  });
});

const thread: OwnThread = {
  applicationId: 7,
  pitchId: 3,
  roleTitle: 'Senior Product Manager',
  companyName: 'Tidewater Pay',
  messages: [],
  hasOlder: false,
  canReply: false,
  isOnHold: false,
};
const application = {
  applicationId: 7,
  pitchId: 3,
  stage: 'shortlisted',
  unseenStage: null,
  needsAnswer: false,
  timeline: [
    { id: 1, text: 'x', line: 'You applied to Tidewater Pay', occurredAt: at },
    { id: 2, text: 'x', line: 'Tidewater Pay shortlisted you', occurredAt: at },
  ],
} as unknown as OwnApplication;

describe('a candidate’s application nobody has written in', () => {
  it('shows what happened as quiet lines with their date, and when they can write', () => {
    const html = renderToStaticMarkup(<OwnThreadView thread={thread} application={application} />);
    expect(html.match(/data-testid="thread-event"/g)).toHaveLength(2);
    expect(html).toContain('Tidewater Pay shortlisted you');
    expect(html).toContain('dateTime="2026-12-26T06:00:00.000Z"');
    expect(html).toContain('You can write back once');
    expect(html).not.toContain('candidate-message-form');
  });
});
