import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TextAreaField } from './Field';
import { cutBy } from './limit';

const box = (value: string, from = value.length, to = from) => ({
  value,
  selectionStart: from,
  selectionEnd: to,
});

describe('a box with a limit', () => {
  it('knows how much of a paste does not fit', () => {
    expect(cutBy(box(''), 'x'.repeat(4000), 4000)).toBe(0);
    expect(cutBy(box(''), 'x'.repeat(5200), 4000)).toBe(1200);
    expect(cutBy(box('x'.repeat(3990)), 'y'.repeat(20), 4000)).toBe(10);
    // What is pasted over makes room, and a line break counts once.
    expect(cutBy(box('x'.repeat(4000), 0, 4000), 'y'.repeat(4000), 4000)).toBe(0);
    expect(cutBy(box(''), 'a\r\nb', 3)).toBe(0);
  });

  it('says how many are left only near the end', () => {
    const shown = (length: number) =>
      renderToStaticMarkup(
        <TextAreaField
          label="Email"
          name="body"
          maxLength={4000}
          defaultValue={'x'.repeat(length)}
        />,
      );
    expect(shown(3700)).not.toContain('left');
    expect(shown(3850)).toContain('150 left');
    expect(shown(4000)).toContain('0 left');
  });
});
