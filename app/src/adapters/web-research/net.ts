import { BlockList, isIP } from 'node:net';
import { WebResearchError } from '@/ports/web-research';

/**
 * Which addresses the research reader may contact: a company's own public site, over
 * https, and never anything on a private network. Both checks are made again for every
 * redirect, and the connection is then pinned to the address that passed.
 */

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

/** Looks a host name up. Injected in tests; the default asks the system resolver. */
export type HostResolver = (host: string) => Promise<ResolvedAddress[]>;

const BLOCKED = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], // unspecified, "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 96], // unspecified, loopback, IPv4-compatible
  ['64:ff9b::', 96], // NAT64: an IPv4 address in disguise
  ['64:ff9b:1::', 48], // local NAT64
  ['100::', 64], // discard
  ['2001::', 23], // protocol assignments, Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4: an IPv4 address in disguise
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10], // site-local (old)
  ['ff00::', 8], // multicast
] as const) {
  BLOCKED.addSubnet(network, prefix, 'ipv6');
}

const MAPPED_DOTTED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const MAPPED_HEX = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;

/** True only for an address on the public internet. Anything unparseable is refused. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !BLOCKED.check(address, 'ipv4');
  if (family !== 6) return false;
  // An IPv4 address written as IPv6 is judged as the IPv4 address it is.
  const dotted = MAPPED_DOTTED.exec(address);
  if (dotted) return isPublicAddress(dotted[1] as string);
  const hex = MAPPED_HEX.exec(address);
  if (hex) {
    const high = Number.parseInt(hex[1] as string, 16);
    const low = Number.parseInt(hex[2] as string, 16);
    return isPublicAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return !BLOCKED.check(address, 'ipv6');
}

const DOMAIN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;

const refuse = (message: string) => new WebResearchError('not_allowed', message);

/** The stored company domain, lower-cased. Refuses anything that is not a plain domain. */
export function normaliseAllowedDomain(allowedDomain: string): string {
  const domain = allowedDomain.trim().toLowerCase();
  if (!DOMAIN.test(domain) || isIP(domain) !== 0) {
    throw refuse('The company has no usable website domain.');
  }
  return domain;
}

/** True when `host` is the company's domain or a subdomain of it ("www." included). */
export function isAllowedHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * Parse a page address and check it may be read: https, no user name or password, the
 * default port, a host name (not a number) that is the company's site.
 */
export function checkUrl(url: string | URL, allowedDomain: string): URL {
  const domain = normaliseAllowedDomain(allowedDomain);
  let parsed: URL;
  try {
    parsed = new URL(String(url));
  } catch {
    throw refuse('That is not a web address.');
  }
  if (parsed.protocol !== 'https:') throw refuse('Only https pages are read.');
  if (parsed.username !== '' || parsed.password !== '') {
    throw refuse('Addresses with a user name or password are not read.');
  }
  if (parsed.port !== '') throw refuse('Only the default https port is read.');
  const host = parsed.hostname;
  if (host.startsWith('[') || isIP(host) !== 0) throw refuse('Numeric addresses are not read.');
  if (!isAllowedHost(host, domain)) throw refuse("That page is not on the company's own site.");
  return parsed;
}

/**
 * Resolve a host and return the one address to connect to. If any address the name
 * resolves to is not public, the host is refused outright.
 */
export async function resolvePublicAddress(
  host: string,
  resolver: HostResolver,
): Promise<ResolvedAddress> {
  let addresses: ResolvedAddress[];
  try {
    addresses = await resolver(host);
  } catch (error) {
    if (error instanceof WebResearchError) throw error;
    throw new WebResearchError('unreachable', 'The site could not be found.');
  }
  const first = addresses[0];
  if (!first) throw new WebResearchError('unreachable', 'The site could not be found.');
  for (const { address, family } of addresses) {
    if ((family !== 4 && family !== 6) || isIP(address) !== family || !isPublicAddress(address)) {
      throw refuse('The site resolves to an address that is not public.');
    }
  }
  return first;
}
