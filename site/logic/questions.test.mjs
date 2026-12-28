import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { around, GENERAL, isPost, kindOf, rank } from './questions.mjs';
const bank = JSON.parse(readFileSync(new URL('./questions.json', import.meta.url), 'utf8'));

test('the bank is whole: thirteen kinds and the general ones, eight each, none twice', () => {
  assert.equal(bank.length, 14);
  const all = bank.flatMap((k) => { assert.equal(k.questions.length, 8, k.kind); return k.questions; });
  assert.equal(new Set(all.map((q) => q.q)).size, 112);
  for (const { q, why, needs, words } of all) {
    assert.match(q, /[?.]$/); assert.ok(why.length > 15); assert.equal(needs.length, 3, q); assert.ok(Array.isArray(words));
    assert.doesNotMatch([q, why, ...needs].join(' '), /[—–']|\bCV\b|they will ask/i);
  }
});
test('the numbers and first question on the page are those of the bank', () => {
  const page = readFileSync(new URL('../content/tools/interview-questions.md', import.meta.url), 'utf8');
  assert.match(page, /112 written questions/);
  const first = bank.find((k) => k.kind === GENERAL).questions[0];
  assert.ok(page.includes(first.q)); assert.ok(page.includes(first.why)); first.needs.forEach((n) => assert.ok(page.includes(n)));
  assert.deepEqual([...page.matchAll(/<option value="(\w+)"/g)].map((m) => m[1]).sort(), bank.map((k) => k.kind).sort());
});
test('the kind of work is read from a post', () => {
  const posts = { finance: 'Senior Accountant, Pune. GST returns and TDS filing. Month-end closing in Tally.', engineering: 'Backend Engineer. You will build APIs in Go and be on call.', sales: 'Business Development Executive. Cold calling and meeting targets.', support: 'Customer Support Executive, night shift. Handle tickets and chats.', hr: 'HR Recruiter. Source candidates and schedule interviews.', design: 'Product Designer. Figma, prototypes and user research.', data: 'Data Analyst. SQL, dashboards and A/B tests.', product: 'Product Manager. Own the roadmap and write PRDs.' };
  for (const [kind, post] of Object.entries(posts)) assert.equal(kindOf(post, bank), kind, post);
  assert.equal(kindOf('hello world', bank), null);
  assert.equal(kindOf('', bank), null);
});
const posts = {
  nurse: 'Staff Nurse, Pune\nGNM or B.Sc Nursing. Rotational shifts, patient care in the ICU, and support to the doctors. Good communication with families. Training given to freshers.',
  teacher: 'TGT Maths Teacher, Lucknow\nCBSE school. Lesson plans, exams, parent meetings. Meet the target results and support the sports team.',
};
test('a nurse and a teacher get questions about their own work, never about a deal', () => {
  assert.equal(kindOf(posts.nurse, bank), 'healthcare'); assert.equal(kindOf(posts.teacher, bank), 'teaching');
  for (const title of ['Nurse', 'ICU nurse for night shift', 'Pharmacist', 'Staff nurses for a hospital', 'Lab Technician', 'Medical Officer']) assert.equal(kindOf(title, bank), 'healthcare', title);
  for (const title of ['teacher', 'Assistant Professor, Economics', 'Home tutor for class 8', 'We are hiring\nPrimary school teachers']) assert.equal(kindOf(title, bank), 'teaching', title);
  for (const [post, kind] of [[posts.nurse, 'healthcare'], [posts.teacher, 'teaching']]) for (const { q } of rank(post, kind, bank)) assert.doesNotMatch(q, /deal|quota|discount|customer/i);
});
test('work we have no questions for is not guessed, though it speaks of sales and teams', () => {
  for (const post of ['Chef de Partie, Goa\nPlan the menu with the sales team, meet cost targets and lead the kitchen.', 'Driver needed in Noida\nPick up and delivery for our operations team. Two shifts.', 'Advocate, High Court\nDraft contracts, support clients and mentor interns.', 'Architect, Kochi\nDraw house plans and meet clients at the site.', 'Civil Engineer, Nagpur\nSite work, quality and vendor payments.', 'Photographer for weddings\nTravel, edit pictures and meet customers with the team.']) {
    assert.equal(kindOf(post, bank), null, post); assert.ok(isPost(post), post);
  }
});
test('what is no job post is asked for again', () => {
  for (const text of ['zzzz', 'zzzz zzzz zzzz zzzz zzzz zzzz zzzz', 'hello', 'asdf qwer zxcv uiop hjkl bnmv', '12345 67890', 'नर्स चाहिए']) { assert.equal(kindOf(text, bank), null, text); assert.equal(isPost(text), false, text); }
});
test('the general questions say nothing of a kind of work, and are never a kind that was read', () => {
  const general = bank.find((k) => k.kind === GENERAL);
  assert.deepEqual(general.titles, []); assert.ok(general.questions.every((q) => q.words.length === 0));
  assert.equal(rank('any post at all', GENERAL, bank)[0].because, null);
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
