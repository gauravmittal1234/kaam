import { describe, expect, it } from 'vitest';
import { LiveJobFeed } from './live';
import { isAllowed, Robots, rulesFor } from './robots';

const allows = (text: string, path: string) => isAllowed(rulesFor(text), path);

describe('robots.txt', () => {
  it('goes by the rules for everybody, unless some stand under our name', () => {
    const text = `# hello
User-agent: OtherBot
Disallow:

User-Agent: *
Disallow: /private/   # not here
Disallow: /*.pdf$
Allow: /private/jobs`;
    expect(allows(text, '/jobs')).toBe(true);
    expect(allows(text, '/private/x')).toBe(false);
    expect(allows(text, '/private/jobs/1')).toBe(true);
    expect(allows(text, '/a/b.pdf')).toBe(false);
    expect(allows(text, '/a/b.pdf?x=1')).toBe(true);
    const ours = `${text}\nUser-agent: Someone\nUser-agent: RolishJobFeedSync\nDisallow: /`;
    expect(allows(ours, '/jobs')).toBe(false);
  });

  it('reads one name allowed and all others kept out', () => {
    expect(allows('User-agent: OneBot\nAllow: /\n\nUser-agent: *\nDisallow: /', '/v1/x')).toBe(
      false,
    );
    expect(allows('', '/x')).toBe(true);
    expect(allows('User-agent: *\nDisallow:', '/x')).toBe(true);
  });

  it('is asked once a day for each host', async () => {
    let now = 0;
    let asked = 0;
    const robots = new Robots(() => now);
    const fetch = async () => {
      asked += 1;
      return new Response('User-agent: *\nDisallow: /no');
    };
    await robots.check('https://a.example/yes', { fetch });
    await expect(robots.check('https://a.example/no', { fetch })).rejects.toMatchObject({
      kind: 'refused',
    });
    expect(asked).toBe(1);
    now = 25 * 3_600_000;
    await robots.check('https://a.example/yes', { fetch });
    expect(asked).toBe(2);
  });
});

/** A host that answers `robots` and then `page`. */
function host(robots: () => Response, page: () => Response) {
  const asked: string[] = [];
  let now = 1;
  const feed = new LiveJobFeed({
    sources: ['successfactors'],
    now: () => now,
    sleep: async () => undefined,
    fetch: async (address) => {
      asked.push(String(address));
      return String(address).endsWith('/robots.txt') ? robots() : page();
    },
  });
  const read = () =>
    feed.listRoles({ provider: 'successfactors', boardToken: 'careers.firm.example' });
  return { asked, read, later: (ms: number) => (now += ms) };
}
const answer =
  (status: number, body = '') =>
  () =>
    new Response(body, { status });
const EMPTY = '<rss><channel></channel></rss>';

describe('a host that does not want us', () => {
  it('is asked for nothing but its rules when they say no', async () => {
    const { asked, read } = host(answer(200, 'User-agent: *\nDisallow: /'), answer(200, EMPTY));
    await expect(read()).rejects.toMatchObject({ kind: 'refused' });
    expect(asked).toEqual(['https://careers.firm.example/robots.txt']);
  });

  it('is asked for its rules anew when a person has it tried again', async () => {
    let rules = 'User-agent: *\nDisallow: /';
    const { read } = host(() => answer(200, rules)(), answer(200, EMPTY));
    await expect(read()).rejects.toMatchObject({ kind: 'refused' });
    rules = 'User-agent: *\nAllow: /';
    expect((await read()).roles).toEqual([]);
  });

  it('is left alone when it will not show its rules, or shows a page for people', async () => {
    for (const status of [401, 403]) {
      const { asked, read } = host(answer(status), answer(200, EMPTY));
      await expect(read()).rejects.toMatchObject({ kind: 'refused', status });
      expect(asked).toHaveLength(1);
    }
    const shut = host(answer(404), answer(403));
    await expect(shut.read()).rejects.toMatchObject({ kind: 'refused' });
    const wall = host(answer(404), answer(200, '<!DOCTYPE html><html>Solve this CAPTCHA</html>'));
    await expect(wall.read()).rejects.toMatchObject({ kind: 'refused' });
  });

  it('has said no, not "later", when "slow down" comes with a check for people', async () => {
    const check = (headers: Record<string, string>, body: string, status = 429) =>
      new Response(body, { status, headers });
    const html = { 'content-type': 'text/html; charset=utf-8' };
    const page =
      '<html><body>Security Check. Enable JavaScript and cookies to continue</body></html>';
    for (const wall of [
      () => check(html, page),
      () => check(html, page, 503),
      () => check({ 'cf-mitigated': 'challenge' }, ''),
    ]) {
      const list = host(answer(404), wall);
      await expect(list.read()).rejects.toMatchObject({ kind: 'refused' });
      expect(list.asked).toHaveLength(2);
      const rules = host(wall, answer(200, EMPTY));
      await expect(rules.read()).rejects.toMatchObject({ kind: 'refused' });
      expect(rules.asked).toHaveLength(1);
    }
    // Shown in place of the rules, it is not a file without rules.
    const instead = host(() => check(html, page, 200), answer(200, EMPTY));
    await expect(instead.read()).rejects.toMatchObject({ kind: 'refused' });
    const plain = host(answer(404), () => check(html, '<html>Too many requests</html>'));
    await expect(plain.read()).rejects.toMatchObject({ kind: 'busy' });
  });

  it('is not asked again for an hour after "slow down", and never at once', async () => {
    const { asked, read, later } = host(answer(404), answer(429));
    await expect(read()).rejects.toMatchObject({ kind: 'busy' });
    expect(asked).toHaveLength(2);
    await expect(read()).rejects.toMatchObject({ kind: 'busy' });
    expect(asked).toHaveLength(2);
    later(61 * 60_000);
    await expect(read()).rejects.toMatchObject({ kind: 'busy' });
    expect(asked).toHaveLength(3);
  });

  it('is only down for now when its rules cannot be had', async () => {
    await expect(host(answer(500), answer(200, EMPTY)).read()).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });

  it('reads a host without rules', async () => {
    expect((await host(answer(404), answer(200, EMPTY)).read()).roles).toEqual([]);
  });
});
