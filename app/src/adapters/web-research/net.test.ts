import { describe, expect, it } from 'vitest';
import { checkUrl, isAllowedHost, isPublicAddress, resolvePublicAddress } from './net';

describe('isPublicAddress', () => {
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '100.127.255.254',
    '127.0.0.1',
    '127.8.8.8',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '224.0.0.1',
    '239.255.255.250',
    '255.255.255.255',
    '240.0.0.1',
    '::',
    '::1',
    'fc00::1',
    'fd12:3456:789a::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.5',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '64:ff9b::7f00:1',
    '2002:7f00:1::1',
    'not-an-address',
    '',
    '1.2.3',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    '8.8.8.8',
    '100.63.255.255',
    '100.128.0.1',
    '172.15.0.1',
    '172.32.0.1',
    '93.184.216.34',
    '2606:4700:4700::1111',
    '::ffff:8.8.8.8',
    '::ffff:808:808',
  ])('accepts %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('checkUrl', () => {
  const kind = (url: string, domain = 'lantern.example') => {
    try {
      checkUrl(url, domain);
    } catch (error) {
      return (error as { kind?: string }).kind;
    }
    return 'ok';
  };

  it('accepts the domain, www and other subdomains over https', () => {
    expect(kind('https://lantern.example/')).toBe('ok');
    expect(kind('https://www.lantern.example/about')).toBe('ok');
    expect(kind('https://blog.eng.lantern.example/a?b=1')).toBe('ok');
    expect(kind('https://LANTERN.example/', 'Lantern.Example')).toBe('ok');
    // The default port written out is still the default port.
    expect(kind('https://lantern.example:443/')).toBe('ok');
  });

  it.each([
    ['http', 'http://lantern.example/'],
    ['another scheme', 'ftp://lantern.example/'],
    ['a user name', 'https://someone@lantern.example/'],
    ['a password', 'https://a:b@lantern.example/'],
    ['another port', 'https://lantern.example:8443/'],
    ['another site', 'https://other.example/'],
    ['a look-alike suffix', 'https://evil-lantern.example/'],
    ['the domain as a prefix', 'https://lantern.example.evil.example/'],
    ['a trailing dot', 'https://lantern.example./'],
    ['an IPv4 literal', 'https://93.184.216.34/'],
    ['an IPv6 literal', 'https://[2606:4700:4700::1111]/'],
    ['a decimal IPv4 literal', 'https://2130706433/'],
    ['nonsense', 'not a url'],
  ])('refuses %s', (_name, url) => {
    expect(kind(url)).toBe('not_allowed');
  });

  it('refuses an allowed domain that is not a plain domain', () => {
    expect(kind('https://127.0.0.1/', '127.0.0.1')).toBe('not_allowed');
    expect(kind('https://localhost/', 'localhost')).toBe('not_allowed');
    expect(kind('https://example/', 'example')).toBe('not_allowed');
    expect(kind('https://lantern.example/', 'lantern.example/x')).toBe('not_allowed');
    expect(kind('https://lantern.example/', '')).toBe('not_allowed');
  });

  it('matches hosts by whole labels', () => {
    expect(isAllowedHost('a.lantern.example', 'lantern.example')).toBe(true);
    expect(isAllowedHost('alantern.example', 'lantern.example')).toBe(false);
  });
});

describe('resolvePublicAddress', () => {
  it('returns the first address when every address is public', async () => {
    const got = await resolvePublicAddress('lantern.example', async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);
    expect(got).toEqual({ address: '93.184.216.34', family: 4 });
  });

  it('refuses the host if any one address is private', async () => {
    await expect(
      resolvePublicAddress('lantern.example', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.8', family: 4 },
      ]),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
  });

  it('refuses an address whose family does not match', async () => {
    await expect(
      resolvePublicAddress('lantern.example', async () => [{ address: '8.8.8.8', family: 6 }]),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
  });

  it('reports a name that does not resolve as unreachable', async () => {
    await expect(resolvePublicAddress('lantern.example', async () => [])).rejects.toMatchObject({
      kind: 'unreachable',
    });
    await expect(
      resolvePublicAddress('lantern.example', async () => {
        throw new Error('ENOTFOUND');
      }),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });
});
