import { describe, expect, it } from 'vitest';
import { nextMove } from '../next-move';
import { actionHref } from './applicants-place';

describe('where the main button beside the list of applicants leads', () => {
  it('opens the form with the times, whether it is the first time or another one', () => {
    for (const interview of ['none', 'times_asked'] as const) {
      const { action } = nextMove({
        stage: 'interview',
        interview,
        offer: 'none',
        isUnanswered: false,
      });
      expect(action).toMatchObject({ label: expect.stringMatching(/^Offer (other )?times$/) });
      expect(actionHref(7, (action as { href: string }).href)).toBe(
        '/hiring/applications/7#offer-times',
      );
    }
  });
  it('leads to the conversation, and to the offer on the application', () => {
    expect(actionHref(7, '#messages')).toBe('/hiring/messages?application=7');
    expect(actionHref(7, '#offer')).toBe('/hiring/applications/7#offer');
  });
});
