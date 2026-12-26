import { describe, expect, it } from 'vitest';
import { clientAddressFrom } from './client-address';

describe('clientAddressFrom', () => {
  it('ignores the header entirely when no proxy is trusted', () => {
    expect(clientAddressFrom('203.0.113.9', 0)).toBeNull();
    expect(clientAddressFrom(null, 0)).toBeNull();
  });

  it('takes the entry the trusted proxy added, not one the caller wrote', () => {
    // The caller sent "1.2.3.4"; our one proxy appended the address it really saw.
    expect(clientAddressFrom('1.2.3.4, 203.0.113.9', 1)).toBe('203.0.113.9');
    expect(clientAddressFrom('203.0.113.9', 1)).toBe('203.0.113.9');
  });

  it('counts back one entry per trusted proxy', () => {
    expect(clientAddressFrom('1.2.3.4, 203.0.113.9, 10.0.0.2', 2)).toBe('203.0.113.9');
    expect(clientAddressFrom('1.2.3.4, 203.0.113.9, 10.0.0.2, 10.0.0.3', 3)).toBe('203.0.113.9');
  });

  it('gives no address when the header is missing, too short or not an address', () => {
    expect(clientAddressFrom(null, 1)).toBeNull();
    expect(clientAddressFrom('', 1)).toBeNull();
    expect(clientAddressFrom('203.0.113.9', 2)).toBeNull();
    expect(clientAddressFrom('unknown', 1)).toBeNull();
    expect(clientAddressFrom('1.2.3.4, <script>', 1)).toBeNull();
  });

  it('drops a port and the brackets around an IPv6 address', () => {
    expect(clientAddressFrom('203.0.113.9:51234', 1)).toBe('203.0.113.9');
    expect(clientAddressFrom('[2001:db8::1]:443', 1)).toBe('2001:db8:0:0::/64');
  });

  it('treats one IPv6 /64 as one caller, since a single customer holds all of it', () => {
    const a = clientAddressFrom('2001:db8:aa:bb:1:2:3:4', 1);
    expect(a).toBe('2001:db8:aa:bb::/64');
    expect(clientAddressFrom('2001:0DB8:00aa:00bb:ffff:ffff:ffff:ffff', 1)).toBe(a);
    expect(clientAddressFrom('2001:db8:aa:bc::1', 1)).not.toBe(a);
    expect(clientAddressFrom('::1', 1)).toBe('0:0:0:0::/64');
  });

  it('reads an IPv4 address written in IPv6 form as IPv4', () => {
    expect(clientAddressFrom('::ffff:203.0.113.9', 1)).toBe('203.0.113.9');
  });
});
