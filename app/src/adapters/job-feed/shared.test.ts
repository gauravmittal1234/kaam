import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cleanLocations, collect, pay, shortText, title } from './shared';

describe('pay', () => {
  it('drops a figure that is zero once rounded to whole units (seen live: a board posting 0.45)', () => {
    // Both bounds vanish: there is no pay range to speak of.
    expect(pay({ min: 0.3, max: 0.45, currency: 'USD', interval: 'year' })).toBeNull();
    // One bound survives.
    expect(pay({ min: 0.2, max: 90_000, currency: 'USD', interval: 'year' })).toEqual({
      min: null,
      max: 90_000,
      currency: 'USD',
      interval: 'year',
    });
  });

  it('never returns a bound below 1', () => {
    for (const value of [0, -5, 0.49, Number.NaN, Number.POSITIVE_INFINITY, 3e9]) {
      expect(pay({ min: value, max: null, currency: 'INR', interval: 'year' })).toBeNull();
    }
  });
});

describe('short fields', () => {
  it('takes control characters out, so one NUL in a title cannot fail a whole board', () => {
    expect(title.parse('Senior\u0000 Engineer\u0007\u009f')).toBe('Senior Engineer');
    expect(shortText(40).parse('Data\u0000\u001b[31m & AI')).toBe('Data [31m & AI');
    expect(shortText(40).parse('\u0000')).toBeNull();
    expect(cleanLocations(['Pune\u0000', 'pune', '\u0001'])).toEqual(['Pune']);
    expect(title.safeParse('\u0000\u0001').success).toBe(false);
  });
});

describe('collect', () => {
  const schema = z.object({ id: z.union([z.string(), z.number()]), title: z.string().min(1) });
  const role = (item: z.infer<typeof schema>) =>
    ({ externalId: String(item.id), title: item.title }) as never;

  it('passes on the ids of postings it could not read, when there is an id to read', () => {
    const result = collect(
      [
        { id: 1, title: 'Kept' },
        { id: 2 },
        { id: 'abc', title: '' },
        { title: 'No id' },
        { id: { nested: true }, title: 'Odd id' },
        { id: 'x'.repeat(500) },
        'not an object',
        null,
      ],
      schema,
      role,
    );
    expect(result.roles).toHaveLength(1);
    expect(result.skipped).toBe(7);
    expect(result.skippedIds).toEqual(['2', 'abc']);
  });
});
