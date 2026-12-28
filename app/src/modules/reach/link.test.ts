import { describe, expect, it } from 'vitest';
import { onlyLinkIn, readLink } from './link';

const ID = '5ac21346-8e0c-4494-8e7a-3eb92ff77902';

describe('readLink', () => {
  it.each([
    ['https://boards.greenhouse.io/tidewater/jobs/4012345', 'greenhouse', 'tidewater', '4012345'],
    [
      'https://job-boards.greenhouse.io/tidewater/jobs/4012345?gh_src=x',
      'greenhouse',
      'tidewater',
      '4012345',
    ],
    [
      'https://boards.greenhouse.io/embed/job_app?for=tidewater&token=4012345',
      'greenhouse',
      'tidewater',
      '4012345',
    ],
    ['https://boards.greenhouse.io/tidewater', 'greenhouse', 'tidewater', null],
    [`https://jobs.lever.co/tidewater/${ID}/apply`, 'lever', 'tidewater', ID],
    [`jobs.lever.co/tidewater/${ID}`, 'lever', 'tidewater', ID],
    [`https://jobs.ashbyhq.com/Tidewater/${ID}/application`, 'ashby', 'Tidewater', ID],
  ])('knows the board behind %s', (link, provider, token, jobId) => {
    expect(readLink(link)).toMatchObject({ kind: 'board', provider, token, jobId });
  });

  it.each([
    ['https://www.linkedin.com/jobs/view/123', 'LinkedIn'],
    ['https://lnkd.in/abc', 'LinkedIn'],
    ['https://www.naukri.com/job-listings-pm-123', 'Naukri'],
    ['https://in.indeed.com/viewjob?jk=1', 'Indeed'],
  ])('does not try %s', (link, site) => {
    expect(readLink(link)).toMatchObject({ kind: 'refused', site });
  });

  it.each(['https://chat.whatsapp.com/abc', 'https://wa.me/9198', 'https://t.me/jobs'])(
    'takes %s for a chat, not a posting',
    (link) => expect(readLink(link)).toMatchObject({ kind: 'chat' }),
  );

  it.each([
    'http://10.0.0.5/jobs',
    'https://127.0.0.1/',
    'https://2130706433/',
    'http://localhost:3000/x',
    'https://[::1]/',
    'https://printer.local/job',
    'https://server.internal/job',
    'https://intranet/job',
    'https://user:pass@example.com/',
    'https://known.example:8443/job',
    'ftp://tidewater.example/job',
    'javascript:alert(1)',
    'not a link',
  ])('refuses %s', (link) => expect(readLink(link)).toEqual({ kind: 'invalid' }));

  it('reads any other public page on its own site only, over https', () => {
    expect(readLink('http://careers.tidewater.example/pm#apply')).toEqual({
      kind: 'page',
      url: 'https://careers.tidewater.example/pm',
      domain: 'tidewater.example',
      greenhouseJobId: null,
    });
    expect(readLink('https://tidewater.example/careers?gh_jid=4012345')).toMatchObject({
      kind: 'page',
      greenhouseJobId: '4012345',
    });
  });
});

describe('onlyLinkIn', () => {
  it('finds a link sent alone or with a few words', () => {
    expect(onlyLinkIn(' https://a.example/job ')).toBe('https://a.example/job');
    expect(onlyLinkIn('Check out this job: https://a.example/job.')).toBe('https://a.example/job');
    expect(onlyLinkIn('www.a.example/job')).toBe('www.a.example/job');
  });
  it('leaves a whole posting alone', () => {
    expect(
      onlyLinkIn(`We are hiring a designer. ${'Own the work. '.repeat(20)} https://a.example`),
    ).toBeNull();
    expect(onlyLinkIn('Product designer at Tidewater')).toBeNull();
  });
});
