import { describe, expect, it } from 'vitest';
import { CHECK_CHARS, linksIn, redact } from './redact';

describe('what leaves the browser', () => {
  it.each([
    ['priya.sharma@tidewater.example', 'xxx@tidewater.example'],
    ['Mail Priya.Sharma+jobs@tidewater.example, today', 'Mail xxx@tidewater.example, today'],
    ['mailto:priya%40tidewater.example', 'mailto:xxx@tidewater.example'],
    ['priya (at) tidewater (dot) example', 'xxx@tidewater.example'],
    ['priya [at] gmail.com', 'xxx@gmail.com'],
    ['priya @ gmail.com', 'xxx@gmail.com'],
    ['प्रिया@gmail.com', 'xxx@gmail.com'],
    ['priya＠gmail.com', 'xxx@gmail.com'],
    ['"priya s"@gmail.com', 'xxx@gmail.com'],
    ["o'neil@gmail.com", 'xxx@gmail.com'],
    ['Pay to priya@okaxis now', 'Pay to xxx@okaxis now'],
    ['a@gmail.com,b@gmail.com', 'xxx@gmail.com,xxx@gmail.com'],
    ['priya@tidewater.example/jobs', 'xxx@tidewater.example/jobs'],
  ])('only the domain of %s', (typed, sent) => expect(redact(typed)).toBe(sent));

  it.each([
    'Call 9876543210',
    'Call +91 98765 43210',
    'Call +91-98765-43210',
    'Call (0)98765 43210',
    'Call 098765.43210',
    'Call ९८७६५ ४३२१०',
    'Aadhaar 1234 5678 9012',
    'Rs 500 to 9876543210',
    'Rs. 500 9876543210',
    '₹9876543210',
  ])('no phone: %s', (typed) => {
    const sent = redact(typed);
    expect(sent).toContain('xxxxx xxxxx');
    expect(sent.match(/\p{Nd}/gu)?.length ?? 0).toBeLessThanOrEqual(3);
  });

  it.each([
    'Registration fee ₹2,000 before 28-12-2026.',
    'Salary Rs 15000 - 20000 a month',
    '₹1,20,00,000 a year',
    'Join at 5 @ the office',
  ])('leaves the rest as it is: %s', (typed) => expect(redact(typed)).toBe(typed));

  it.each([
    ['https://www.linkedin.com/in/priya-sharma-123?x=1', 'https://www.linkedin.com/'],
    ['www.naukri.com/job-priya-9876543210', 'www.naukri.com/'],
    ['https://wa.me/919876543210?text=hi', 'https://wa.me/xxxxx'],
    ['t.me/priya_hr', 't.me/xxxxx'],
    ['https://priya:pw@tidewater.example/a', 'https://tidewater.example/'],
    [
      'https://boards.greenhouse.io/tidewater/jobs/4012345678?gh_src=priya&email=priya%40x.example#app',
      'https://boards.greenhouse.io/tidewater/jobs/4012345678',
    ],
    [
      'https://boards.greenhouse.io/embed/job_app?for=tidewater&token=4012345678',
      'https://boards.greenhouse.io/embed/job_app?for=tidewater&token=4012345678',
    ],
    [
      'https://tidewater.example/careers/priya?gh_jid=4012345678&name=priya',
      'https://tidewater.example/?gh_jid=4012345678',
    ],
  ])('no more of a link than the check needs: %s', (typed, sent) => {
    expect(redact(typed)).toBe(sent);
    expect(redact(`See ${typed}, thanks`)).toBe(`See ${sent}, thanks`);
  });

  it('changes nothing more the second time, and stays quick on a wall of text', () => {
    const once = redact(
      'Hi, write to priya@gmail.com or WhatsApp +91 98765 43210, wa.me/919876543210 https://x.example/a',
    );
    expect(redact(once)).toBe(once);
    const from = Date.now();
    for (const wall of ['a', 'a-', 'a.', '1 ', '@', 'a@', '(at)', ' ', 'http://'])
      expect(redact(wall.repeat(60_000)).length).toBeLessThanOrEqual(CHECK_CHARS);
    expect(Date.now() - from).toBeLessThan(3000);
  });

  it('finds links without the full stop after them', () => {
    expect(linksIn('See https://a.example/x. Or (www.b.example), or c.example/y!')).toEqual([
      'https://a.example/x',
      'www.b.example',
      'c.example/y',
    ]);
  });
});
