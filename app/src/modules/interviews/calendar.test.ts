import { describe, expect, it } from 'vitest';
import { writeCalendarFile } from './calendar';

const event = {
  uid: 'interview-104@rolish',
  sequence: 2,
  startsAt: new Date('2026-12-28T05:00:00Z'),
  endsAt: new Date('2026-12-28T05:45:00Z'),
  title: 'Interview: Senior Product Manager, Checkout; round 1',
  description: 'With Priya Example\nBring: nothing\\none',
  location: 'https://meet.example.test/abc',
  isCancelled: false,
  writtenAt: new Date('2026-12-26T06:00:00Z'),
};
/** Undo line folding, as a calendar does. */
const lines = (file: string) => file.replace(/\r\n[ \t]/g, '').split('\r\n');

describe('the calendar file', () => {
  it('gives the clock time in India, with the zone spelled out', () => {
    const read = lines(writeCalendarFile(event));
    expect(read).toContain('DTSTART;TZID=Asia/Kolkata:20261228T103000');
    expect(read).toContain('DTEND;TZID=Asia/Kolkata:20261228T111500');
    expect(read.slice(read.indexOf('BEGIN:VTIMEZONE'), read.indexOf('END:VTIMEZONE') + 1)).toEqual([
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Kolkata',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0530',
      'TZOFFSETTO:+0530',
      'TZNAME:IST',
      'END:STANDARD',
      'END:VTIMEZONE',
    ]);
    expect(read).toContain('DTSTAMP:20261226T060000Z');
    expect(read).toContain('UID:interview-104@rolish');
    expect(read).toContain('SEQUENCE:2');
    expect(read).toContain('STATUS:CONFIRMED');
    expect(read[0]).toBe('BEGIN:VCALENDAR');
    expect(read.at(-2)).toBe('END:VCALENDAR');
    expect(read.at(-1)).toBe('');
  });

  it('escapes text so that nobody can add lines of their own', () => {
    const read = lines(
      writeCalendarFile({ ...event, location: 'Room 4\r\nATTENDEE:mailto:x@example.test' }),
    );
    expect(read).toContain('SUMMARY:Interview: Senior Product Manager\\, Checkout\\; round 1');
    expect(read).toContain('DESCRIPTION:With Priya Example\\nBring: nothing\\\\none');
    expect(read).toContain('LOCATION:Room 4\\nATTENDEE:mailto:x@example.test');
    expect(read.some((line) => line.startsWith('ATTENDEE'))).toBe(false);
  });

  it('folds long lines at 75 bytes without cutting a character in two', () => {
    const title = 'नमस्ते '.repeat(30).trim();
    const file = writeCalendarFile({ ...event, title });
    for (const line of file.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(lines(file)).toContain(`SUMMARY:${title}`);
  });

  it('says when the interview was cancelled', () => {
    expect(lines(writeCalendarFile({ ...event, isCancelled: true }))).toEqual(
      expect.arrayContaining(['METHOD:CANCEL', 'STATUS:CANCELLED']),
    );
  });
});
