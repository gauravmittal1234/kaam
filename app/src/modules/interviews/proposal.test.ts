import { describe, expect, it } from 'vitest';
import { proposedTime } from './proposal';

/** Tuesday 29 December 2026, 4:33 pm in India. */
const at = new Date('2026-12-29T11:03:00Z');
const read = (text: string, now = at) => proposedTime(text, { receivedAt: at, now });

describe('a time proposed in a reply', () => {
  it('is read with its length and how they meet', () => {
    expect(
      read(
        'Hi Nila, thanks. Are you free on Tuesday 5 January at 11 am for a 30 minute video call? What is your notice period and current pay? Meera',
      ),
    ).toEqual({ startsAt: '2027-01-05T11:00', durationMinutes: 30, format: 'video' });
  });

  it.each([
    ['Could we speak on Tue, 5th Jan, 11:30 a.m.?', '2027-01-05T11:30'],
    ['Interview: 05/01/2027, 14:00 IST', '2027-01-05T14:00'],
    ['Can we meet January 5, 4:00 pm - 4:45 pm?', '2027-01-05T16:00'],
    ['Interview with Meera\nDate: 5 January\nTime: 11 am', '2027-01-05T11:00'],
  ])('is read from %s', (text, startsAt) => {
    expect(read(text)?.startsAt).toBe(startsAt);
  });

  it('takes the link that is in it', () => {
    expect(
      read('Call on 5 January at 11 am. Join: https://meet.example.test/abc-1230'),
    ).toMatchObject({ format: 'video', place: 'https://meet.example.test/abc-1230' });
  });

  it.each([
    'Are you free on Tuesday?',
    'Are you free on 5 January?',
    'Can we talk tomorrow at 11 am?',
    // More than one day or time to choose from.
    'Are you free on 5 or 6 January at 11 am?',
    'Are you free on 5 January or 6 January at 11 am?',
    'Can we talk on 5 January at 11 am or 2 pm?',
    'Can we talk on 5 January at 11 or 11:30 am?',
    'Can we talk on 5 January between 11 am and 2 pm?',
    'Can we talk on 5 January, 11 to 11:30 am?',
    'Can we talk on 5 January after 3 pm?',
    'Can we talk on 5 January, 3 pm onwards?',
    'Can we talk on 5 January around 3 pm?',
    // The day of the week says another day.
    'Can we talk on Monday 5 January at 11 am?',
    'I cannot meet on 5 January at 11 am.',
    'The call on 5 January at 11 am is cancelled.',
    'Can we move our call from 5 January at 11 am?',
    'Please send the task by 5 January, 11 am, and then we talk.',
    'Send the task on 5 January. We could talk at 11 am.',
    'Can we talk on 5 January at 11 am PST?',
    'Can we talk on 5 January at 11 am London time?',
    // Been and gone, or nobody proposed it now.
    'Thanks for the call on 20 December at 11 am.',
    'The office opens on 5 January at 11 am.',
    'Thanks.\n\nOn 5 January at 11 am Nila wrote:\n> Could we talk?',
    '> Could we talk on 5 January at 11 am?\nNo, sorry.',
  ])('is left alone where it is not sure: %s', (text) => {
    expect(read(text)).toBeNull();
  });

  it('is not offered once it has passed', () => {
    const text = 'Can we talk on 5 January at 11 am?';
    expect(read(text, new Date('2027-01-05T05:29:00Z'))).not.toBeNull();
    expect(read(text, new Date('2027-01-05T05:31:00Z'))).toBeNull();
  });
});
