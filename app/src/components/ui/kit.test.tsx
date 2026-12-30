import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  Bars,
  Board,
  Composer,
  DataTable,
  ProgressRing,
  ProgressStrip,
  RangeBar,
  RecordRow,
  Segmented,
  shortWhen,
  Sparkline,
  TipProvider,
  TipSlot,
} from '.';

const textOf = (html: string) => html.replace(/<[^>]+>/g, '');

describe('RecordRow', () => {
  it('says what the page leaves out, and how many are new', () => {
    const html = renderToStaticMarkup(
      <RecordRow href="/a" title="Asha Sample" hiddenTitle="for Designer" count={120} />,
    );
    expect(textOf(html)).toContain('Asha Sample, for Designer');
    expect(textOf(html)).toContain('99+ unread');
    expect(html).toContain('data-unread');
  });

  it('is no link without an address', () => {
    expect(renderToStaticMarkup(<RecordRow title="Asha Sample" />)).not.toContain('<a');
  });
});

describe('DataTable', () => {
  it('names each row by its first cell and says which column it is sorted by', () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="People"
        rows={[{ name: 'Asha', count: 3 }]}
        rowKey={(row) => row.name}
        rowHref={(row) => `/people/${row.name}`}
        columns={[
          { key: 'name', header: 'Name', cell: (row) => row.name, onPhone: 'title' },
          {
            key: 'count',
            header: 'Pitches',
            isNumber: true,
            cell: (row) => row.count,
            sort: { href: '?sort=count', now: 'descending' },
          },
        ]}
      />,
    );
    expect(html).toContain('<caption');
    expect(html).toMatch(/<th scope="row"[^>]*><a[^>]*href="\/people\/Asha"/);
    expect(html).toContain('aria-sort="descending"');
  });
});

describe('charts say in words what they draw', () => {
  it('bars', () => {
    const html = renderToStaticMarkup(
      <Bars
        label="Stages"
        items={[
          { key: 'a', label: 'New', value: 1234 },
          { key: 'b', label: 'Offer', value: 0 },
        ]}
      />,
    );
    expect(textOf(html)).toBe('New1,234Offer0');
    // Nothing is drawn for nothing: two tracks and one bar.
    expect(html.match(/<rect/g)).toHaveLength(3);
  });

  it('a ring and a strip', () => {
    expect(renderToStaticMarkup(<ProgressRing label="Profile" value={3} of={5} />)).toContain(
      'aria-label="Profile: 3 of 5"',
    );
    // An empty whole is no division by zero.
    expect(renderToStaticMarkup(<ProgressRing label="Profile" value={0} of={0} />)).not.toContain(
      'NaN',
    );
    const strip = renderToStaticMarkup(<ProgressStrip label="Step 2 of 4" value={2} of={4} />);
    expect(strip).toContain('aria-label="Step 2 of 4"');
    expect(strip.match(/<rect/g)).toHaveLength(4);
    // Half way through the second of four: that part is half full.
    const half = renderToStaticMarkup(<ProgressStrip label="Step 2 of 4" value={1.5} of={4} />);
    expect(half.match(/class="[^"]*fill/g)).toHaveLength(2);
    expect(half.match(/<rect/g)).toHaveLength(5);
  });

  it.each([
    [20, 'below the range'],
    [28, 'inside the range'],
    [40, 'above the range'],
  ])('a range, and where %i falls', (value, words) => {
    const html = renderToStaticMarkup(
      <RangeBar label="Pay" low={24} high={32} marker={{ value, label: 'You asked' }} />,
    );
    expect(textOf(html)).toContain(`You asked ${value}, ${words}`);
  });

  it('a line, and nothing without points', () => {
    expect(renderToStaticMarkup(<Sparkline label="Views" points={[1, 0, 4]} />)).toContain(
      'Views: 5 in all, most in one step 4, last 4',
    );
    expect(renderToStaticMarkup(<Sparkline label="Views" points={[]} />)).toBe('');
  });

  // The page's security policy blocks style attributes that come with the page.
  it('carries no style attribute', () => {
    const html = renderToStaticMarkup(
      <>
        <Bars label="A" items={[{ key: 'a', label: 'A', value: 1 }]} />
        <ProgressRing label="A" value={1} of={2} />
        <ProgressStrip label="A" value={1} of={20} />
        <RangeBar label="A" low={1} high={2} />
        <Sparkline label="A" points={[1, 2]} />
        <Segmented label="A" current="a" options={[{ value: 'a', label: 'A', href: '/a' }]} />
      </>,
    );
    expect(html).not.toContain('style=');
  });
});

describe('Board', () => {
  it('keeps the place of an empty column', () => {
    const html = renderToStaticMarkup(
      <Board label="Stages" empty="Nobody" columns={[{ key: 'offer', title: 'Offer' }]} />,
    );
    expect(textOf(html)).toBe('Offer0Nobody');
  });
});

describe('Composer', () => {
  const box = (value: string, limit?: number) =>
    renderToStaticMarkup(
      <Composer label="Reply" value={value} limit={limit} onChange={() => {}} onSend={() => {}} />,
    );

  it('sends nothing empty', () => {
    expect(box('  \n ')).toMatch(/<button[^>]*disabled/);
    expect(box('Hello')).not.toMatch(/<button[^>]*disabled/);
  });

  it('says how much room is left only near the end', () => {
    expect(textOf(box('a'.repeat(50), 1000))).not.toContain('left');
    expect(textOf(box('a'.repeat(950), 1000))).toContain('50 left');
  });
});

describe('shortWhen', () => {
  // 00:30 on 2 January in India, still 1 January in London.
  const now = new Date('2027-01-01T19:00:00Z');
  it.each([
    ['2027-01-01T18:35:00Z', /^12:05\sam$/],
    ['2027-01-01T18:25:00Z', /^Yesterday$/],
    ['2026-12-27T10:00:00Z', /^Dec 2026$/],
  ])('%s', (at, words) => {
    expect(shortWhen(new Date(at), now)).toMatch(words);
  });
  it('gives the day within the year', () => {
    expect(shortWhen(new Date('2026-03-04T10:00:00Z'), new Date('2026-12-27T10:00:00Z'))).toBe(
      '4 Mar',
    );
  });
});

describe('a tip in the page', () => {
  const tip = { id: 'plan-goal', title: 'Set your own pace', text: 'Drag it.', short: 'Drag it' };
  const at = (id: string, open: typeof tip | null) =>
    renderToStaticMarkup(
      <TipProvider tip={open} onClose={() => {}}>
        <TipSlot id={id} />
      </TipProvider>,
    );

  it('stands only in its own place, with a button that closes it', () => {
    expect(at('plan-goal', tip)).toMatch(/Set your own pace.*Drag it\..*<button[^>]*>Got it</);
    expect(at('job-score', tip)).toBe('');
    expect(at('plan-goal', null)).toBe('');
    expect(renderToStaticMarkup(<TipSlot id="plan-goal" />)).toBe('');
  });
});
