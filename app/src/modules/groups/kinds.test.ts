import { describe, expect, it } from 'vitest';
import { isWaiting, kindOf } from './kinds';

const post = (body: string | null, more = {}) => ({
  body,
  sharedRole: null,
  isHidden: false,
  isYours: false,
  commentCount: 0,
  ...more,
});

describe('what a post is', () => {
  it.each([
    ['How many rounds was it?', 'question'],
    ['Anyone free tonight? I can read yours too.', 'question'],
    ['See https://jobs.example.org/roles?id=7 today', 'words'],
    ['Two sent today.', 'words'],
  ])('%s', (body, kind) => expect(kindOf(post(body))).toBe(kind));

  it('a shared job is a job, whatever is written with it', () =>
    expect(kindOf(post('Anyone?', { sharedRole: { roleId: 1 } as never }))).toBe('job'));

  it('says nothing about the words of somebody you blocked', () =>
    expect(kindOf(post('Really?', { isHidden: true }))).toBe('words'));
});

describe('a question waits', () => {
  it('until somebody answers, and never for the one who asked', () => {
    expect(isWaiting(post('Who knows?'))).toBe(true);
    expect(isWaiting(post('Who knows?', { commentCount: 1 }))).toBe(false);
    expect(isWaiting(post('Who knows?', { isYours: true }))).toBe(false);
  });
});
