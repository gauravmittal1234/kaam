import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';

/**
 * How often one address may ask for a public page. Kept in memory: it is there to blunt a
 * script that walks through addresses, and forgetting on a restart does no harm.
 */
export class RequestLimiter {
  private readonly seen = new Map<string, { from: number; count: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs = 60_000,
    private readonly maxKeys = 10_000,
  ) {}

  /** False when `key` has asked too often. A caller that cannot be told apart is let through. */
  allows(key: string | null, now = Date.now()): boolean {
    if (key === null) return true;
    const entry = this.seen.get(key);
    if (entry && now - entry.from < this.windowMs) {
      entry.count += 1;
      return entry.count <= this.max;
    }
    if (this.seen.size >= this.maxKeys) this.forget(now);
    this.seen.set(key, { from: now, count: 1 });
    return true;
  }

  private forget(now: number): void {
    for (const [key, entry] of this.seen) {
      if (now - entry.from >= this.windowMs) this.seen.delete(key);
    }
    if (this.seen.size >= this.maxKeys) this.seen.clear();
  }
}

export const callerOf = (request: Request): string | null =>
  clientAddressFrom(request.headers.get('x-forwarded-for'), getConfig().trustedProxyHops);
