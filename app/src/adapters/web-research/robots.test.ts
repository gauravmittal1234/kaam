import { describe, expect, it } from 'vitest';
import { isPathAllowed, parseRobots } from './robots';

const allowed = (robots: string, path: string) =>
  isPathAllowed(parseRobots(robots, 'rolishresearch'), path);

describe('robots.txt', () => {
  it('allows everything when there are no rules for us', () => {
    expect(allowed('', '/anything')).toBe(true);
    expect(allowed('User-agent: otherbot\nDisallow: /', '/about')).toBe(true);
    expect(allowed('User-agent: *\nDisallow:', '/about')).toBe(true);
    expect(allowed('<html><body>Not found</body></html>', '/about')).toBe(true);
  });

  it('honours Disallow in the * group', () => {
    const robots = 'User-agent: *\nDisallow: /private\n';
    expect(allowed(robots, '/private')).toBe(false);
    expect(allowed(robots, '/private/team')).toBe(false);
    expect(allowed(robots, '/about')).toBe(true);
    expect(allowed('User-agent: *\nDisallow: /', '/')).toBe(false);
  });

  it('lets the longest matching rule win, and Allow win a tie', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /company',
      'Allow: /company/about',
      'Disallow: /tie',
      'Allow: /tie',
    ].join('\n');
    expect(allowed(robots, '/company/team')).toBe(false);
    expect(allowed(robots, '/company/about')).toBe(true);
    expect(allowed(robots, '/tie')).toBe(true);
  });

  it('uses the group naming our own agent in place of the * group', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /',
      '',
      'User-agent: RolishResearch',
      'Disallow: /careers',
    ].join('\n');
    expect(allowed(robots, '/about')).toBe(true);
    expect(allowed(robots, '/careers')).toBe(false);
    const shutOut = 'User-agent: *\nAllow: /\n\nUser-agent: rolishresearch\nDisallow: /\n';
    expect(allowed(shutOut, '/about')).toBe(false);
  });

  it('reads groups that list several agents, comments, odd case and CRLF', () => {
    const robots =
      '# rules\r\nUSER-AGENT: otherbot\r\nuser-agent: * # everyone\r\nDISALLOW: /blog # no\r\n';
    expect(allowed(robots, '/blog/post')).toBe(false);
    expect(allowed(robots, '/about')).toBe(true);
  });

  it('starts a new group when agents follow rules', () => {
    const robots = 'User-agent: *\nDisallow: /a\nUser-agent: otherbot\nDisallow: /b\n';
    expect(allowed(robots, '/a')).toBe(false);
    expect(allowed(robots, '/b')).toBe(true);
  });

  it('understands * and $ in patterns', () => {
    const robots = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /x/*/y\nDisallow: /end$\n';
    expect(allowed(robots, '/files/report.pdf')).toBe(false);
    expect(allowed(robots, '/files/report.pdf?x=1')).toBe(true);
    expect(allowed(robots, '/x/1/y/z')).toBe(false);
    expect(allowed(robots, '/x/y')).toBe(true);
    expect(allowed(robots, '/end')).toBe(false);
    expect(allowed(robots, '/ending')).toBe(true);
  });
});
