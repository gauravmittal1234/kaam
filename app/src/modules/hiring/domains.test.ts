import { describe, expect, it } from 'vitest';
import {
  DISPOSABLE_MAIL_DOMAINS,
  FREE_MAIL_DOMAINS,
  domainBelongsTo,
  domainOfEmail,
  isPersonalOrDisposable,
  registrableDomain,
} from './domains';

describe('work email domains', () => {
  it('reads the domain of an address in lower case', () => {
    expect(domainOfEmail('Meera@Mail.Harbourline.Example')).toBe('mail.harbourline.example');
    expect(domainOfEmail('not-an-address')).toBeNull();
    expect(domainOfEmail('a@b')).toBeNull();
  });

  it.each(['gmail.com', 'outlook.com', 'yahoo.co.in', 'proton.me', 'icloud.com', 'rediffmail.com'])(
    'never accepts the personal mail domain %s',
    (domain) => {
      expect(FREE_MAIL_DOMAINS.has(domain)).toBe(true);
      expect(isPersonalOrDisposable(domain)).toBe(true);
      // A sub-domain of a personal mail provider is no better.
      expect(isPersonalOrDisposable(`mail.${domain}`)).toBe(true);
    },
  );

  it('never accepts a disposable mail domain', () => {
    expect(DISPOSABLE_MAIL_DOMAINS.has('mailinator.com')).toBe(true);
    expect(isPersonalOrDisposable('mailinator.com')).toBe(true);
    expect(isPersonalOrDisposable('harbourline.example')).toBe(false);
  });

  it('finds the registrable domain, including under two-part endings', () => {
    expect(registrableDomain('harbourline.example')).toBe('harbourline.example');
    expect(registrableDomain('mail.eu.harbourline.example')).toBe('harbourline.example');
    expect(registrableDomain('team.harbourline.co.in')).toBe('harbourline.co.in');
    expect(registrableDomain('harbourline.co.in')).toBe('harbourline.co.in');
    // An ending on its own is nobody's domain.
    expect(registrableDomain('co.in')).toBeNull();
    expect(registrableDomain('example')).toBeNull();
  });

  it('accepts the exact domain and its sub-domains, and nothing that only looks like it', () => {
    const company = 'harbourline.example';
    expect(domainBelongsTo('harbourline.example', company)).toBe(true);
    expect(domainBelongsTo('mail.harbourline.example', company)).toBe(true);
    expect(domainBelongsTo('a.b.harbourline.example', company)).toBe(true);
    expect(domainBelongsTo('notharbourline.example', company)).toBe(false);
    expect(domainBelongsTo('harbourline.example.evil.example', company)).toBe(false);
    expect(domainBelongsTo('harbourline-example.com', company)).toBe(false);
    expect(domainBelongsTo('harbour1ine.example', company)).toBe(false);
    expect(domainBelongsTo('example', company)).toBe(false);
    // A parent of the company's domain is not the company.
    expect(domainBelongsTo('harbourline.example', 'mail.harbourline.example')).toBe(false);
  });
});
