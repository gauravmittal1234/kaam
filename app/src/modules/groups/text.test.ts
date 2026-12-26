import { describe, expect, it } from 'vitest';
import { cleanText, defaultDisplayName, findSensitivePatterns, linkify } from './text';

describe('linkify', () => {
  it('turns only https addresses into links and leaves the rest as text', () => {
    expect(linkify('See https://jobs.example.org/role?id=7, it is good.')).toEqual([
      { kind: 'text', value: 'See ' },
      { kind: 'link', value: 'https://jobs.example.org/role?id=7' },
      { kind: 'text', value: ', it is good.' },
    ]);
  });

  it('never links http, other schemes, credentials or things that are not addresses', () => {
    for (const text of [
      'http://example.org/a',
      'javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'ftp://example.org',
      'https://user:pw@example.org/',
      'https://localhost/admin',
      'https://',
      '<a href="https://example.org">x</a>'.replace('https://example.org', 'HTTP://EXAMPLE.ORG'),
      'www.example.org',
    ]) {
      expect(
        linkify(text).filter((part) => part.kind === 'link'),
        text,
      ).toEqual([]);
    }
  });

  it('keeps every character of the text, in order, whatever it holds', () => {
    const text =
      '<img src=x onerror=alert(1)> https://example.org/a<b>"c" and (https://example.org/x).';
    const parts = linkify(text);
    expect(parts.map((part) => part.value).join('')).toBe(text);
    expect(parts.filter((part) => part.kind === 'link').map((part) => part.value)).toEqual([
      'https://example.org/a',
      'https://example.org/x',
    ]);
  });
});

describe('findSensitivePatterns', () => {
  it('notices things that look like phone numbers, emails, Aadhaar and PAN numbers', () => {
    expect(findSensitivePatterns('Call the recruiter on +91 98765 43210')).toEqual(['phone']);
    expect(findSensitivePatterns('call 9876543210 now')).toEqual(['phone']);
    expect(findSensitivePatterns('write to hr.person@example.org')).toEqual(['email']);
    expect(findSensitivePatterns('Aadhaar 2345 6789 0123')).toContain('aadhaar');
    expect(findSensitivePatterns('PAN is ABCDE1234F')).toEqual(['pan']);
    expect(findSensitivePatterns('mail a@example.org, PAN abcde1234f, 98765-43210')).toEqual([
      'phone',
      'email',
      'pan',
    ]);
  });

  it('stays quiet on ordinary posts', () => {
    for (const text of [
      'They offered 42 LPA for a senior PM role in 2026.',
      'Interview had 3 rounds, 45 minutes each. Team of 1200.',
      'Role id 123456 on the job board: https://jobs.example.org/roles/1234567',
      '',
    ]) {
      expect(findSensitivePatterns(text), text).toEqual([]);
    }
  });
});

describe('cleanText', () => {
  it('keeps line breaks, drops control characters and trims', () => {
    expect(cleanText('  one\u0000\u0007\r\n\r\n\r\n\r\ntwo\u202e  ', 100)).toBe('one\n\ntwo');
  });
  it('is null when nothing is left or it is too long', () => {
    expect(cleanText(' \n ', 100)).toBeNull();
    expect(cleanText('x'.repeat(101), 100)).toBeNull();
    expect(cleanText(42, 100)).toBeNull();
  });
});

describe('defaultDisplayName', () => {
  it('is the first name and last initial, never an email', () => {
    expect(defaultDisplayName('Asha Sample')).toBe('Asha S.');
    expect(defaultDisplayName('  asha  ')).toBe('asha');
    expect(defaultDisplayName('Asha Devi Sample')).toBe('Asha S.');
    expect(defaultDisplayName(null)).toBe('Candidate');
    expect(defaultDisplayName('asha@example.org')).toBe('Candidate');
  });
});
