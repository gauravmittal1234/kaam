import { JobFeedError } from '@/ports/job-feed';
import { fetchText, type FetchFeedOptions } from './http';

/**
 * What a host's robots.txt allows a client like ours, read before the host is asked for
 * anything else and kept for a day. An explicit "no", or a host that will not even show the
 * file, ends the reading: it is never got round.
 */

/** The name our rules would stand under, should a host write some for us. */
const OUR_NAME = 'rolishjobfeedsync';
const KEPT_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 512 * 1024;

interface Rule {
  isAllowed: boolean;
  path: string;
}

/** The rules for us: those under our own name, or else those for everybody. */
export function rulesFor(text: string, name = OUR_NAME): Rule[] {
  const groups: { names: string[]; rules: Rule[] }[] = [];
  let isNaming = false;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const at = line.indexOf(':');
    if (at < 0) continue;
    const key = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (key === 'user-agent') {
      // Several names in a row share the rules below them.
      if (!isNaming) groups.push({ names: [], rules: [] });
      groups.at(-1)?.names.push(value.toLowerCase());
      isNaming = true;
    } else if (key === 'allow' || key === 'disallow') {
      isNaming = false;
      if (value) groups.at(-1)?.rules.push({ isAllowed: key === 'allow', path: value });
    }
  }
  const under = (wanted: string) => groups.filter((group) => group.names.includes(wanted));
  const own = under(name);
  return (own.length > 0 ? own : under('*')).flatMap((group) => group.rules);
}

/** `*` is anything, a last `$` is the end. */
function fits(path: string, pattern: string): boolean {
  const isWhole = pattern.endsWith('$');
  const parts = (isWhole ? pattern.slice(0, -1) : pattern).split('*');
  let at = 0;
  for (const [index, part] of parts.entries()) {
    const isLast = index === parts.length - 1;
    if (index === 0) {
      if (!path.startsWith(part)) return false;
      at = part.length;
    } else if (isLast && isWhole) {
      return path.length - part.length >= at && path.endsWith(part);
    } else {
      const found = path.indexOf(part, at);
      if (found < 0) return false;
      at = found + part.length;
    }
  }
  return !isWhole || at === path.length;
}

/** The longest rule that fits decides, and "allow" wins a tie. */
export function isAllowed(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!fits(path, rule.path)) continue;
    const longer = rule.path.length - (best?.path.length ?? -1);
    if (longer > 0 || (longer === 0 && rule.isAllowed)) best = rule;
  }
  return best?.isAllowed ?? true;
}

export class Robots {
  private readonly kept = new Map<string, { at: number; rules: Rule[] }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Throws `refused` when the host does not want this address read by a client like ours. */
  async check(address: string, options: FetchFeedOptions = {}): Promise<void> {
    const url = new URL(address);
    let held = this.kept.get(url.host);
    if (!held || this.now() - held.at > KEPT_MS) {
      held = { at: this.now(), rules: await this.read(url.origin, options) };
      this.kept.set(url.host, held);
    }
    if (!isAllowed(held.rules, `${url.pathname}${url.search}`)) {
      // Nothing asks again until somebody decides so, and then the rules may have changed.
      this.kept.delete(url.host);
      throw new JobFeedError('refused', `${url.host}: robots.txt does not allow this.`, undefined, {
        isHostRule: true,
      });
    }
  }

  private async read(origin: string, options: FetchFeedOptions): Promise<Rule[]> {
    try {
      return rulesFor(
        await fetchText(`${origin}/robots.txt`, { ...options, stamp: null, maxBytes: MAX_BYTES }),
      );
    } catch (error) {
      // No such file: no rules. Anything else, and we do not know: not read this time.
      if (error instanceof JobFeedError && (error.status === 404 || error.status === 410))
        return [];
      throw error;
    }
  }
}
