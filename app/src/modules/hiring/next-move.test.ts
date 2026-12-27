import { describe, expect, it } from 'vitest';
import { nextMove, type ApplicationState } from './next-move';

const state = (change: Partial<ApplicationState> = {}): ApplicationState => ({
  stage: 'new',
  isUnanswered: false,
  interview: 'none',
  offer: 'none',
  ...change,
});

describe('the one thing to do next', () => {
  it.each<[string, Partial<ApplicationState>, string | undefined]>([
    ['a new application', {}, 'Shortlist'],
    ['a shortlisted one', { stage: 'shortlisted' }, 'Plan an interview'],
    ['times on offer', { stage: 'interview', interview: 'offered' }, undefined],
    ['an interview to come', { stage: 'interview', interview: 'booked' }, undefined],
    ['an interview that is over', { stage: 'interview', interview: 'past' }, 'Go to the offer'],
    ['an offer they have', { stage: 'offer', offer: 'open' }, undefined],
    ['an accepted offer', { stage: 'offer', offer: 'accepted' }, 'Mark as hired'],
    ['a declined offer', { stage: 'offer', offer: 'declined' }, 'Go to the offer'],
    ['a message to answer', { isUnanswered: true }, 'Reply'],
  ])('%s', (_name, change, label) => {
    expect(nextMove(state(change)).action?.label).toBe(label);
  });

  it('puts other times and an accepted offer before a message', () => {
    expect(
      nextMove(state({ stage: 'interview', interview: 'times_asked', isUnanswered: true })).action,
    ).toMatchObject({ href: '#interviews' });
    expect(
      nextMove(state({ stage: 'offer', offer: 'accepted', isUnanswered: true })).action,
    ).toMatchObject({ stage: 'hired' });
  });

  it('asks nothing once the application is closed', () => {
    for (const stage of ['hired', 'not_moving_forward'] as const) {
      const move = nextMove(state({ stage, isUnanswered: true, offer: 'accepted' }));
      expect(move.isYours).toBe(false);
      expect(move.action).toBeUndefined();
    }
  });
});
