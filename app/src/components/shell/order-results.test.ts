import { describe, expect, it } from 'vitest';
import { orderResults } from './find-places';

const row = (label: string, more: { isFirst?: boolean } = {}) => ({
  href: `/${label}`,
  label,
  icon: 'search' as const,
  ...more,
});
const search = row('Search jobs for it');
const order = (words: string, found: ReturnType<typeof row>[], pages: ReturnType<typeof row>[]) =>
  orderResults(words, { search, found, pages }).map(({ label }) => label);

describe('what the search in the bar shows first', () => {
  it('puts their own application and an exact name above the search for the words', () => {
    expect(
      order(
        'product manager',
        [row('Engineer · Quill', { isFirst: true }), row('Product Manager'), row('Lead')],
        [],
      ),
    ).toEqual(['Engineer · Quill', 'Product Manager', search.label, 'Lead']);
    expect(order('offers', [row('Offers lead')], [row('Offers'), row('Offers sent')])).toEqual([
      'Offers',
      search.label,
      'Offers lead',
      'Offers sent',
    ]);
  });

  it('starts with the search where nothing has that name', () => {
    expect(order('engineer', [row('Data Engineer')], [])).toEqual([search.label, 'Data Engineer']);
  });
});
