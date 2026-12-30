import { expect, it } from 'vitest';
import { countSteps, type NextStep } from '@/modules/next-steps';
import { waitingOn } from './waiting';

const step = (key: string, pitchId: number, section: NextStep['section'] = 'applications') =>
  ({ key, pitchId, section, title: key, about: '' }) as NextStep;

it('puts as many applications under "Needs you" as the badge on the section says', () => {
  const steps = [
    step('message-1', 1, 'messages'),
    step('review-2', 2),
    step('message-3', 3, 'messages'),
    step('interview-3', 3),
    step('prep-3', 3),
    step('send-4', 4),
  ];
  const rows = [1, 2, 3, 4, 5].map((id) => waitingOn(steps, id));
  expect(rows.map((row) => row.needsYou)).toEqual([false, true, true, true, false]);
  expect(rows.filter((row) => row.needsYou)).toHaveLength(countSteps(steps).applications);
});

it('still says that a message waits, and puts the step of the application before it', () => {
  const steps = [step('message-1', 1, 'messages'), step('interview-1', 1)];
  expect(waitingOn(steps, 1).step?.key).toBe('interview-1');
  expect(waitingOn(steps.slice(0, 1), 1)).toMatchObject({
    step: { key: 'message-1' },
    needsYou: false,
  });
});
