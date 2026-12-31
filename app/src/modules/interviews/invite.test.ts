import { describe, expect, it } from 'vitest';
import { readInvite } from './invite';
import { mondayOf, spanOfDays, TIMES } from './week';

const TODAY = '2026-12-27';

describe('reading a pasted invitation', () => {
  it('finds the day, the time, the length and the link', () => {
    expect(
      readInvite(
        'Hi Asha,\nWednesday, December 30, 2026, 4:00 pm - 4:45 pm IST\nJoin: https://meet.example.test/abc-1230.',
        TODAY,
      ),
    ).toEqual({
      startsAt: '2026-12-30T16:00',
      durationMinutes: 45,
      format: 'video',
      place: 'https://meet.example.test/abc-1230',
    });
  });

  it('reads days the way they are written in India, and the next one when no year is given', () => {
    expect(readInvite('05/01/2027 at 11:30', TODAY).startsAt).toBe('2027-01-05T11:30');
    expect(readInvite('5th Jan, 11 am, 30 mins', TODAY)).toEqual({
      startsAt: '2027-01-05T11:00',
      durationMinutes: 30,
    });
  });

  it('keeps the clock of another place, and leaves out a time whose clock it cannot tell', () => {
    expect(readInvite('5 Jan 2027, 10 am to 11 am EST', TODAY)).toEqual({
      startsAt: '2027-01-05T10:00',
      zone: 'New York (US Eastern)',
      durationMinutes: 60,
    });
    expect(readInvite('5 Jan 2027, 10 am IST', TODAY)).toEqual({ startsAt: '2027-01-05T10:00' });
    expect(readInvite('5 Jan 2027, 10 am CST', TODAY)).toEqual({});
  });

  it('reads a full day of rounds', () => {
    expect(readInvite('5 Jan 2027, 10:00 - 18:00', TODAY).durationMinutes).toBe(480);
  });

  it('takes a phone number only when there is no link', () => {
    expect(readInvite('We will call you on +91 98765 43210', TODAY)).toEqual({
      format: 'phone',
      place: '+91 98765 43210',
    });
  });

  it('says nothing about what is not there', () => {
    expect(readInvite('Looking forward to meeting you soon', TODAY)).toEqual({});
    expect(readInvite('31 Feb 2027, 4 pm', TODAY)).toEqual({});
    expect(readInvite('Tomorrow at 4 pm', TODAY).startsAt).toBeUndefined();
  });
});

describe('the week a picker shows', () => {
  it('starts on Monday and names itself across a month', () => {
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2026-12-28')).toBe('2026-12-28');
    expect(spanOfDays('2026-12-28', '2027-01-03')).toBe('28 Dec to 3 Jan');
    expect(TIMES[0]).toBe('09:00');
    expect(TIMES.at(-1)).toBe('20:30');
  });
});
