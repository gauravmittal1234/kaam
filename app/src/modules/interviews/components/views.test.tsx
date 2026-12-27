import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { OwnInterview } from '../types';
import { OwnInterviewList } from './InterviewViews';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const at = (iso: string) => new Date(iso);
const interview = (overrides: Partial<OwnInterview>): OwnInterview => ({
  id: 100,
  source: 'rolish',
  status: 'booked',
  applicationId: 100,
  pitchId: 100,
  companyId: 100,
  companyName: 'Tidewater Pay (fictional)',
  roleTitle: 'Senior Product Manager',
  format: 'video',
  place: '',
  attendees: '',
  note: '',
  durationMinutes: 45,
  slots: [],
  startsAt: at('2026-12-28T05:00:00Z'),
  endsAt: at('2026-12-28T05:45:00Z'),
  changeNote: '',
  cancelledBy: null,
  hasStarted: false,
  givenUp: null,
  isOnHold: false,
  ...overrides,
});
const render = (overrides: Partial<OwnInterview>) =>
  renderToStaticMarkup(<OwnInterviewList interviews={[interview(overrides)]} withTitle />);

describe('an interview, for the candidate', () => {
  it('on hold can only be cancelled, and the words blame nobody', () => {
    for (const status of ['booked', 'proposed'] as const) {
      const html = render({
        status,
        isOnHold: true,
        slots: [{ id: 1, startsAt: at('2026-12-28T05:00:00Z'), isPast: false }],
      });
      expect(html).toContain('on hold while Rolish checks the company’s details');
      expect(html).toMatch(/Cancel/);
      expect(html).not.toMatch(/Accept |Add to calendar|Ask to move|fraud|scam|unsafe/);
    }
  });

  it('cancelled after it was booked links to the file that clears a calendar', () => {
    const html = render({ status: 'cancelled', cancelledBy: 'hiring' });
    expect(html).toContain('The hiring team cancelled this');
    expect(html.replace(/<[^>]+>/g, '')).toContain('Get the calendar cancellation');
    expect(
      render({ status: 'cancelled', cancelledBy: 'hiring', startsAt: null, endsAt: null }),
    ).not.toContain('calendar');
  });
});
