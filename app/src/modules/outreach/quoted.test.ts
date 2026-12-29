import { describe, expect, it } from 'vitest';
import { splitQuoted } from './quoted';

const GMAIL =
  'Hi,\n\nWe will meet you next week.\n\nOn Sun, Dec 27, 2026 at 10:40 PM Asha Sample <asha@candidates.example> wrote:\n\n> Hi Ravi,\n>\n> I cut drop-off.';

describe('splitQuoted', () => {
  it('parts an answer from the email under it', () => {
    const { own, quoted } = splitQuoted(GMAIL);
    expect(own).toBe('Hi,\n\nWe will meet you next week.');
    expect(quoted).toMatch(/^On Sun, Dec 27/);
    expect(quoted).toContain('> I cut drop-off.');
  });
  it('knows the line that names the writer when it is cut in two', () => {
    const body =
      'Yes.\n\nOn Sun, 27 Dec 2026 at 22:40, Asha Sample\n<asha@candidates.example> wrote:\n> Hi';
    expect(splitQuoted(body).own).toBe('Yes.');
  });
  it('knows Outlook’s block of headers, with or without a line over it', () => {
    const block = 'From: Asha\nSent: 27 December 2026\nTo: Ravi\nSubject: Checkout\n\nHi Ravi';
    expect(splitQuoted(`Call me.\n\n${block}`).own).toBe('Call me.');
    expect(splitQuoted(`Call me.\n\n________________\n${block}`).own).toBe('Call me.');
    expect(splitQuoted(`Call me.\n\n-----Original Message-----\n${block}`).own).toBe('Call me.');
  });
  it('knows marked lines on their own', () => {
    expect(splitQuoted('Fine by me.\n\n> Can we talk?\n> Asha').own).toBe('Fine by me.');
  });
  it.each([
    [
      'an answer under the quote',
      'On Sun, Dec 27, 2026 Asha <a@b.example> wrote:\n> Hi\n\nYes, call me.',
    ],
    [
      'answers between the lines',
      'See below.\n\nOn Sun, Dec 27, 2026 Asha <a@b.example> wrote:\n> Free Monday?\nYes.\n> Asha',
    ],
    ['no quote', 'On Monday I wrote a note: see you then.\n\nFrom: here on, call me.'],
    ['nothing', ''],
  ])('keeps the whole text: %s', (_, body) => {
    expect(splitQuoted(body)).toEqual({ own: body, quoted: null });
  });
});
