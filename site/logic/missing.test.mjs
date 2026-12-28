import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blankProblem, isBlank, lineOf, linesOf, MOST_QUESTIONS, putLine, readResume } from './missing.mjs';

const job = (...lines) => `WORK EXPERIENCE\nExecutive, Sample Co, 2021 to 2023\n${lines.map((l) => `• ${l}`).join('\n')}`;
const finished = (line) => readResume(job(line)).questions.flatMap((q) => q.options.map((o) => lineOf(o.parts, {}, '___')));

test('the table on the page is what the tool says', () => {
  const page = readFileSync(new URL('../content/tools/resume-checker.md', import.meta.url), 'utf8');
  const rows = [...page.matchAll(/^\| (.+?) \| (.+?) \| (.+?) \|$/gm)].map((m) => m.slice(1)).filter(([a]) => !/^(Your line|---)/.test(a));
  assert.equal(rows.length, 7);
  for (const [line, , line2] of rows) assert.ok(finished(line).includes(line2), `${line}: ${finished(line).join(' / ')}`);
});
test('no option ever carries a number of our own', () => {
  for (const line of ['Led the support team', 'Handled customer queries', 'Reduced delivery time', 'Increased sales', 'Trained new joiners', 'Managed various projects', 'Prepared monthly MIS reports']) {
    const questions = readResume(job(line)).questions;
    assert.equal(questions.length, 1, line);
    for (const o of questions[0].options) assert.doesNotMatch(lineOf(o.parts, {}, ''), /\d/);
  }
});
test('a line with a number is left alone, and so is text that is no resume', () => {
  assert.equal(readResume(job('Led a support team of 14 people', 'Handled 40 customer queries a day')).questions.length, 0);
  for (const text of ['hello world', '     ', '!!! ??? ###', 'x'.repeat(29000)]) assert.equal(readResume(text).questions.length, 0);
});
test('at most five questions, however long the resume', () => {
  assert.ok(readResume(job(...Array.from({ length: 40 }, (_, i) => `Handled customer queries for the ${'abcdefgh'[i % 8]} team`))).questions.length <= MOST_QUESTIONS);
});
test('the sample resumes on the site need no question', () => {
  for (const cv of Object.values(JSON.parse(readFileSync(new URL('./resumes.json', import.meta.url), 'utf8')))) {
    const text = [cv.name, cv.contact, ...cv.sections.flatMap((s) => [s.title, ...(s.items ?? []).flatMap((i) => [[i.what, i.when].filter(Boolean).join(', '), i.where, ...(i.lines ?? []).map((l) => `• ${l}`)]), s.text])].filter(Boolean).join('\n');
    assert.deepEqual(readResume(text).questions.map((q) => q.quote), [], cv.name);
  }
});
test('contact lines and headings are not lines of work; a wrapped line is one line', () => {
  const text = 'Asha Rao\nasha@example.com\n\nWORK EXPERIENCE\nLead, Sample Co, 2021 to 2023\n• Led the support team for the\n  Pune centre\n\nEDUCATION\nB.Com, Pune';
  const lines = linesOf(text).filter((l) => l.part === 'work').map((l) => l.text);
  assert.ok(lines.some((l) => l === 'Led the support team for the Pune centre'), lines.join(' | '));
  assert.ok(!lines.some((l) => /B\.Com/.test(l)));
  assert.deepEqual(readResume(text).questions.map((q) => q.quote), ['Led the support team for the Pune centre']);
});
test('private details are pointed out', () => {
  assert.ok(readResume(`${job('Led the support team')}\nDate of birth: 4 May 1995`).secrets.length > 0);
});
test('a gap takes only a number, and says so kindly', () => {
  const { parts } = readResume(job('Led the support team')).questions[0].options[0], gap = parts.find(isBlank);
  assert.equal(blankProblem(parts, {}).isEmpty, true);
  assert.equal(blankProblem(parts, { [gap.id]: 'many' }).isEmpty, false);
  assert.equal(blankProblem(parts, { [gap.id]: '14' }), null);
  assert.equal(lineOf(parts, { [gap.id]: '14' }), 'Led the support team of 14 people');
  assert.equal(lineOf(parts, { [gap.id]: '1' }), 'Led the support team of 1 person');
});
test('a finished line goes where the old one stood', () => {
  const text = 'Led a team\nLed a team\n';
  assert.equal(putLine(text, 'Led a team', 'Led 4 people', 11), 'Led a team\nLed 4 people\n');
  assert.equal(putLine(text, 'Led a team', '$& and $1', 0), '$& and $1\nLed a team\n');
  assert.equal(putLine(text, 'Not here', 'x'), null);
});
