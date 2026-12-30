import { describe, expect, it } from 'vitest';
import { gmailLink, LONGEST_LINK, mailtoLink } from './compose-link';

const EMAIL = {
  to: 'rhea.k@lantern.example',
  cc: 'jobs+india@lantern.example',
  subject: 'Reviews & returns: 3 ideas?',
  body: 'Hi Rhea,\n\nI read your page #4 = good.\n“Asha”',
};

describe('an email opened ready to send', () => {
  it('fills in Gmail with every address and word as they are', () => {
    const url = new URL(gmailLink(EMAIL) as string);
    expect(url.origin + url.pathname).toBe('https://mail.google.com/mail/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      view: 'cm',
      fs: '1',
      to: EMAIL.to,
      cc: EMAIL.cc,
      su: EMAIL.subject,
      body: EMAIL.body.replaceAll('\n', '\r\n'),
    });
  });

  it('leaves the copy out where nobody gets one', () => {
    expect(gmailLink({ ...EMAIL, cc: null })).not.toContain('cc=');
    expect(mailtoLink({ ...EMAIL, cc: null })).not.toContain('cc=');
  });

  it('lets no address or text add a part of its own', () => {
    const url = new URL(
      gmailLink({ ...EMAIL, to: 'a@b.example&cc=other@evil.example', subject: 'x&to=y' }) as string,
    );
    expect(url.searchParams.getAll('cc')).toEqual([EMAIL.cc]);
    expect(url.searchParams.getAll('to')).toHaveLength(1);
    const mail = mailtoLink({ ...EMAIL, to: 'a@b.example?bcc=other@evil.example' }) as string;
    expect(mail.split('?')).toHaveLength(2);
  });

  it('writes spaces so that an email app shows them as spaces', () => {
    expect(mailtoLink(EMAIL)).toMatch(/^mailto:rhea\.k%40lantern\.example\?cc=/);
    expect(mailtoLink(EMAIL)).toContain('%20ideas');
    expect(mailtoLink(EMAIL)).not.toContain('+');
  });

  it('makes no link that would open cut short', () => {
    const long = { ...EMAIL, body: 'word '.repeat(1_600) };
    expect(gmailLink(long)).toBeNull();
    expect(mailtoLink(long)).toBeNull();
    const fits = gmailLink({ ...EMAIL, body: 'a'.repeat(7_000) }) as string;
    expect(fits.length).toBeLessThanOrEqual(LONGEST_LINK);
  });
});
