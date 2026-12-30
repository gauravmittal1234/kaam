import { describe, expect, it } from 'vitest';
import { connectReturnTo, isNextPlans } from './return-to';

describe('where sign-in goes back to', () => {
  it('is the page that connects an app, with its own query and nothing else', () => {
    const own = '/oauth/authorize?client_id=a&state=b%26c';
    expect(connectReturnTo(own)).toBe(own);
  });

  it('is never another site or another page', () => {
    for (const value of [
      null,
      '',
      '/home',
      '/oauth/authorize',
      '//evil.example/oauth/authorize?x=1',
      'https://evil.example/oauth/authorize?x=1',
      '/\\evil.example/oauth/authorize?x=1',
      '/oauth/authorize/../../home?x=1',
      '/oauth/authorize?x=1\r\nSet-Cookie: a=b',
      '/oauth/authorize?x=1#frag',
      `/oauth/authorize?${'x'.repeat(9000)}`,
    ]) {
      expect(connectReturnTo(value), String(value)).toBeNull();
    }
  });
});

describe('going on to the plans', () => {
  it('is asked for by one word, and nothing else', () => {
    expect(isNextPlans('plans')).toBe(true);
    for (const value of [
      null,
      undefined,
      '',
      'Plans',
      'plans/',
      '/plans',
      'https://evil.example',
      ['plans'],
      'plans?x=1',
    ]) {
      expect(isNextPlans(value), String(value)).toBe(false);
    }
  });
});
