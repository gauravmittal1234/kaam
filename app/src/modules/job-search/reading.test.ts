import { describe, expect, it } from 'vitest';
import { filtersOn, fromQuery, NO_FILTERS, readFilters, searchOf, toQuery } from './filters';
import { readPosting, yearsAsked } from './read-posting';

describe('the years a posting asks for', () => {
  it.each([
    ['5+ years of experience in product', 5],
    ['Experience: 3 to 6 yrs', 3],
    ['3-5 years of hands-on work', 3],
    ['You have experience of at least 8 years', 8],
    ['We are 10 years old', null],
    ['Founded 12 years ago by people with experience', null],
    ['The company has grown for 9 years', null],
    ['100 years of experience between us', null],
    ['', null],
  ])('%s', (text, years) => expect(yearsAsked(text)).toBe(years));

  it('does not take the age of the company for the line under it', () => {
    expect(yearsAsked('Building for 15 years\n4 years of experience')).toBe(4);
  });

  it('counts one skill with two spellings once', () => {
    const { skills } = readPosting(
      'Analyst',
      'Financial modeling and financial modelling in Excel',
    );
    expect(skills.filter((skill) => /modell?ing/.test(skill))).toHaveLength(1);
    expect(skills).toContain('Excel');
  });
});

describe('filters in the address', () => {
  it('come back as they were written', () => {
    const filters = {
      ...NO_FILTERS,
      q: 'product & growth',
      city: ['Pune', 'Bengaluru'],
      kind: ['product'],
      isRemote: true,
      isPayStated: true,
      posted: 7,
      sort: 'newest' as const,
      page: 3,
      saved: 12,
    };
    expect(fromQuery(toQuery(filters))).toEqual(filters);
    expect(toQuery(NO_FILTERS)).toBe('');
  });

  it('leave out what nobody could have chosen', () => {
    expect(
      readFilters({
        kind: ['product', 'wizardry'],
        level: '9',
        page: '-4',
        posted: '6',
        sort: 'worst',
        company: ['1; DROP TABLE roles', '7'],
        saved: 'x',
        city: 'x'.repeat(500),
      }),
    ).toEqual({ ...NO_FILTERS, kind: ['product'], company: ['7'] });
  });

  it('a search is what it finds, not its order, page or name', () => {
    expect(searchOf(fromQuery('?q=design&sort=pay&page=4&saved=9'))).toBe('?q=design');
  });

  it('each can be taken off alone', () => {
    const filters = fromQuery('?q=design&city=Pune&city=Goa&pay=stated');
    const on = filtersOn(filters, { company: (id) => id, level: (level) => level });
    expect(on).toHaveLength(4);
    const goa = on.find((chip) => chip.label === 'Goa')!;
    expect(toQuery(filters, goa.without)).toBe('?q=design&pay=stated&city=Pune');
  });
});
