import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { around, kindOf, rank } from './questions.mjs';
const bank = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));

test('the bank is whole: eleven kinds, eight each, none twice', () => {
  assert.equal(bank.length, 11);
  const all = bank.flatMap((k) => { assert.equal(k.questions.length, 8, k.kind); return k.questions; });
  assert.equal(new Set(all.map((q) => q.q)).size, 88);
  for (const { q, why, needs, words } of all) {
    assert.match(q, /[?.]$/); assert.ok(why.length > 15); assert.equal(needs.length, 3, q); assert.ok(Array.isArray(words));
    assert.doesNotMatch([q, why, ...needs].join(' '), /[—–']|\bCV\b|they will ask/i);
  }
});
test('the numbers and first question on the page are those of the bank', () => {
  const page = readFileSync(new URL('../content/tools/interview-questions.md', import.meta.url), 'utf8');
  assert.match(page, /88 written questions/);
  const first = bank.find((k) => k.kind === 'sales').questions[0];
  assert.ok(page.includes(first.q)); assert.ok(page.includes(first.why)); first.needs.forEach((n) => assert.ok(page.includes(n)));
  assert.deepEqual([...page.matchAll(/<option value="(\w+)"/g)].map((m) => m[1]).sort(), bank.map((k) => k.kind).sort());
});
test('the kind of work is read from a post', () => {
  const posts = { finance: 'Senior Accountant, Pune. GST returns and TDS filing. Month-end closing in Tally.', engineering: 'Backend Engineer. You will build APIs in Go and be on call.', sales: 'Business Development Executive. Cold calling and meeting targets.', support: 'Customer Support Executive, night shift. Handle tickets and chats.', hr: 'HR Recruiter. Source candidates and schedule interviews.', design: 'Product Designer. Figma, prototypes and user research.', data: 'Data Analyst. SQL, dashboards and A/B tests.', product: 'Product Manager. Own the roadmap and write PRDs.' };
  for (const [kind, post] of Object.entries(posts)) assert.equal(kindOf(post, bank), kind, post);
  assert.equal(kindOf('hello world', bank), null);
  assert.equal(kindOf('', bank), null);
});
test('a question that goes with the post comes first and shows its words', () => {
  const [first, ...rest] = rank('Business Development Executive\nCold calling every day', 'sales', bank);
  assert.match(`${first.because.before}${first.because.word}${first.because.after}`, /cold calling/i);
  assert.equal(rest.length, 7);
  assert.equal(rank('', 'sales', bank)[0].q, bank.find((k) => k.kind === 'sales').questions[0].q);
  assert.equal(rank('', 'sales', bank)[0].because, null);
});
test('words are matched whole, and marks in them do no harm', () => {
  assert.equal(around('We go to market', 'market*').word, 'market');
  assert.equal(around('supermarket work', 'market'), null);
  assert.equal(around('C++ (and more) $&', 'c++').word, 'C++');
});
