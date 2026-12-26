import { isIP } from 'node:net';

/**
 * Working out who is calling, for rate limits only.
 *
 * `X-Forwarded-For` is a list: whatever the caller sent, then one entry added by each
 * proxy the request passed through. Only the entries added by our own proxies can be
 * believed, so the caller is the entry `trustedHops` from the right. With no trusted
 * proxy (the default, and local development) nothing in the header can be believed and
 * the answer is null: the caller is unknown and no per-address limit applies. Callers
 * are never lumped into one shared bucket.
 *
 * The result is a bucket, not always a single address: an IPv6 caller is reduced to its
 * /64, because one customer normally holds a whole /64.
 */
export function clientAddressFrom(forwardedFor: string | null, trustedHops: number): string | null {
  if (!forwardedFor || trustedHops < 1) return null;
  const entries = forwardedFor.split(',').map((entry) => entry.trim());
  const entry = entries[entries.length - trustedHops];
  if (!entry) return null;
  return bucketFor(stripPort(entry));
}

function stripPort(entry: string): string {
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(entry);
  if (bracketed) return bracketed[1] as string;
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(entry);
  return v4WithPort ? (v4WithPort[1] as string) : entry;
}

function bucketFor(address: string): string | null {
  const version = isIP(address);
  if (version === 4) return address;
  if (version !== 6) return null;
  const lower = address.toLowerCase().split('%')[0] as string;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  if (mapped) return mapped[1] as string;
  const [head = '', tail] = lower.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  // An embedded IPv4 tail stands for two groups.
  const tailLength = tailGroups.length + (tailGroups.at(-1)?.includes('.') ? 1 : 0);
  const groups =
    tail === undefined
      ? headGroups
      : [
          ...headGroups,
          ...Array<string>(Math.max(0, 8 - headGroups.length - tailLength)).fill('0'),
          ...tailGroups,
        ];
  const prefix = groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ''));
  return `${prefix.join(':')}::/64`;
}
