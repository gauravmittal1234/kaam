import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SuggestField, suggestionsFor } from './SuggestField';

const COMPANIES = [
  'Tidewater Pay (fictional)',
  'Quillstack (fictional)',
  'Kettle & Kite (fictional)',
];

it('offers those with a word that starts with what was typed, and all before anything is', () => {
  expect(suggestionsFor(COMPANIES, '')).toEqual(COMPANIES);
  expect(suggestionsFor(COMPANIES, 'pay')).toEqual([COMPANIES[0]]);
  expect(suggestionsFor(COMPANIES, 'KITE ket')).toEqual([COMPANIES[2]]);
  expect(suggestionsFor(COMPANIES, 'stack')).toEqual([]);
  expect(
    suggestionsFor(
      Array.from({ length: 20 }, (_, n) => `Company ${n}`),
      'com',
    ),
  ).toHaveLength(6);
});

it('is a named text field with a closed list, and no list of the browser', () => {
  const html = renderToStaticMarkup(
    <SuggestField
      name="at"
      label="Where"
      value=""
      onChange={() => undefined}
      suggestions={COMPANIES}
    />,
  );
  expect(html).toContain('role="combobox"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).not.toContain('datalist');
  expect(html).not.toMatch(/ style=/);
});
