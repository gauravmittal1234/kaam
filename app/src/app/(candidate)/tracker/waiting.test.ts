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
    step('news-6', 6),
  ];
  const rows = [1, 2, 3, 4, 5, 6].map((id) => waitingOn(steps, id));
  expect(rows.map((row) => row.needsYou)).toEqual([true, true, true, true, false, true]);
  expect(rows.filter((row) => row.needsYou)).toHaveLength(countSteps(steps).applications);
});

it('puts one that waits for an answer under "Needs you", and puts the step of the application before it', () => {
  const steps = [step('message-1', 1, 'messages'), step('interview-1', 1)];
  expect(waitingOn(steps, 1).step?.key).toBe('interview-1');
  expect(waitingOn(steps.slice(0, 1), 1)).toMatchObject({
    step: { key: 'message-1' },
    needsYou: true,
  });
});

it('leaves what was promised in an interview to Home: no application waits for it', () => {
  const steps = [step('promise-1', 1, 'account')];
  expect(waitingOn(steps, 1)).toMatchObject({ step: { key: 'promise-1' }, needsYou: false });
  expect(countSteps(steps).applications).toBe(0);
});
