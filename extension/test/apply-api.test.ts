import { expect, it, vi } from 'vitest';
import { ApplyApi } from '../panel/apply/api';

const PATH = '/api/panel/apply/7/resume';
const pdf = () => new Response('%PDF-1.4 ours');
const broken = () =>
  new Response(
    new ReadableStream({ start: (line) => line.error(new DOMException('', 'TimeoutError')) }),
  );
const api = (...answers: (() => Response)[]) => {
  const fetchFn = vi.fn(async () => (answers.shift() ?? broken)());
  return { fetchFn, rolish: new ApplyApi('https://rolish.test', async () => 'token', fetchFn) };
};
const noAnswer = (): Response => {
  throw new DOMException('', 'TimeoutError');
};

it.each([
  ['did not come in time', noAnswer],
  ['broke off half way', broken],
])('asks for the resume once more when it %s', async (_, first) => {
  const { rolish, fetchFn } = api(first, pdf);
  expect(atob(await rolish.pdf(PATH))).toBe('%PDF-1.4 ours');
  expect(fetchFn).toHaveBeenCalledTimes(2);
});

it('gives up after the second time', async () => {
  const { rolish, fetchFn } = api(noAnswer, noAnswer, pdf);
  await expect(rolish.pdf(PATH)).rejects.toThrow();
  expect(fetchFn).toHaveBeenCalledTimes(2);
});

it('takes a no, and a file that is no PDF, as the answer', async () => {
  const no = () =>
    Response.json({ error: { code: 'not_found', message: 'Not there.' } }, { status: 404 });
  for (const answer of [no, () => new Response('<html>')]) {
    const { rolish, fetchFn } = api(answer, pdf);
    await expect(rolish.pdf(PATH)).rejects.toThrow();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  }
});
