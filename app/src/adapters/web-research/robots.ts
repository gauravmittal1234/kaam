/**
 * robots.txt, read the way RFC 9309 describes: the group naming our own agent applies if
 * there is one, otherwise the "*" group; the longest matching rule wins, and Allow wins a
 * tie. The file is text from outside: it is only ever parsed into rules, never executed.
 */

export interface RobotsRule {
  allow: boolean;
  /** The path pattern as written: may hold "*" and end in "$". */
  pattern: string;
}

/** Lines beyond this are ignored: a rules file has no reason to be longer. */
const MAX_LINES = 5000;
const MAX_RULES = 1000;

/** The rules that apply to `agentToken` (for example "rolishresearch"). */
export function parseRobots(text: string, agentToken: string): RobotsRule[] {
  const token = agentToken.toLowerCase();
  const own: RobotsRule[] = [];
  const everyone: RobotsRule[] = [];
  let hasOwnGroup = false;
  // Which lists the current group's rules go to.
  let targets: RobotsRule[][] = [];
  let readingAgents = false;

  for (const rawLine of text.split(/\r\n|\r|\n/).slice(0, MAX_LINES)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!readingAgents) targets = [];
      readingAgents = true;
      const agent = value.toLowerCase();
      if (agent === '*') targets.push(everyone);
      else if (agent === token) {
        hasOwnGroup = true;
        targets.push(own);
      }
      continue;
    }
    if (field !== 'allow' && field !== 'disallow') continue;
    readingAgents = false;
    // "Disallow:" with nothing after it forbids nothing.
    if (value === '') continue;
    for (const target of targets) {
      if (target.length < MAX_RULES) target.push({ allow: field === 'allow', pattern: value });
    }
  }
  return hasOwnGroup ? own : everyone;
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  let at = 0;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] as string;
    if (index === 0) {
      if (!path.startsWith(part)) return false;
      at = part.length;
      continue;
    }
    const isLast = index === parts.length - 1;
    if (isLast && anchored) {
      return path.length - part.length >= at && path.endsWith(part);
    }
    const found = path.indexOf(part, at);
    if (found === -1) return false;
    at = found + part.length;
  }
  return anchored ? at === path.length : true;
}

/** May `path` (path plus any query string) be read under these rules? */
export function isPathAllowed(rules: RobotsRule[], path: string): boolean {
  let best: RobotsRule | undefined;
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
