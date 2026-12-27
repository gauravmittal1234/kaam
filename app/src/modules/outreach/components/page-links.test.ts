import { expect, it } from 'vitest';
import { splitPageLinks } from './page-links';

const token = 'a'.repeat(32);

it('cuts a letter at the address of its page and keeps every other word', () => {
  expect(splitPageLinks(`See:\nhttps://app.example/p/${token}\nAsha`)).toEqual([
    { kind: 'text', text: 'See:\n' },
    { kind: 'page', href: `https://app.example/p/${token}`, host: 'app.example' },
    { kind: 'text', text: '\nAsha' },
  ]);
});

it.each(['https://app.example/jobs', 'javascript:alert(1)', 'https://app.example/p/short'])(
  'leaves %s as text',
  (body) => {
    expect(splitPageLinks(body)).toEqual([{ kind: 'text', text: body }]);
  },
);
