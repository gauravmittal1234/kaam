import { describe, expect, it } from 'vitest';
import { hostOfLink, isPlainHttpsLink } from './web-link';

describe('links given to us by other people', () => {
  it.each(['https://harbourline.example/jobs/1?x=1#apply', 'https://jobs.harbourline.example'])(
    'accepts %s',
    (link) => expect(isPlainHttpsLink(link)).toBe(true),
  );

  it.each([
    'http://harbourline.example/jobs',
    // Reads as the known company's site and opens another.
    'https://harbourline.example@evil.example/x',
    'https://harbourline.example:secret@evil.example/x',
    'https://@evil.example/',
    'https://localhost/x',
    'https://harbourline.example/a b',
    'https://harbourline.example\\@evil.example/',
    'javascript:alert(1)',
    'https://',
  ])('refuses %s', (link) => expect(isPlainHttpsLink(link)).toBe(false));

  it('names the host a link really opens', () => {
    expect(hostOfLink('https://Jobs.Harbourline.example/x')).toBe('jobs.harbourline.example');
    expect(hostOfLink('nonsense')).toBeNull();
  });
});
