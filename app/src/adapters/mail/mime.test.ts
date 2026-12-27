import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildMimeMessage, deterministicMessageId, htmlOf } from './mime';

const MESSAGE_ID = '<rolish-0123456789abcdef0123456789abcdef@mail.rolish.in>';

const BASE = {
  to: ['priya@tidewater.example'],
  cc: [] as string[],
  subject: 'Backend engineer at Tidewater',
  bodyText: 'Hello Priya,\r\n\r\nI would like to apply.\r\n\r\nAsha',
  messageId: MESSAGE_ID,
};

function splitMessage(mime: string) {
  const at = mime.indexOf('\r\n\r\n');
  return { head: mime.slice(0, at), body: mime.slice(at + 4) };
}

/** Header lines with folded continuations joined back up. */
function headerLines(head: string): string[] {
  return head.replace(/\r\n[ \t]+/g, ' ').split('\r\n');
}

function header(head: string, name: string): string | undefined {
  const line = headerLines(head).find((l) => l.toLowerCase().startsWith(`${name.toLowerCase()}:`));
  return line?.slice(name.length + 1).trim();
}

function decodeBase64(text: string): Buffer {
  return Buffer.from(text.replace(/\r\n/g, ''), 'base64');
}

function decodeWords(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?UTF-8\?B\?([A-Za-z0-9+/=]*)\?=/g, (_all, b64: string) =>
      Buffer.from(b64, 'base64').toString('utf8'),
    );
}

/** The parts of a multipart body, each split into head and body. */
function parts(mime: string) {
  const { head, body } = splitMessage(mime);
  const boundary = /boundary="([^"]+)"/.exec(header(head, 'Content-Type') ?? '')?.[1];
  if (!boundary) throw new Error('no boundary');
  const pieces = body.split(`--${boundary}`);
  expect(pieces.at(-1)).toBe('--\r\n');
  return pieces.slice(1, -1).map((piece) => {
    expect(piece.startsWith('\r\n')).toBe(true);
    expect(piece.endsWith('\r\n')).toBe(true);
    return splitMessage(piece.slice(2, -2));
  });
}

/** The two forms of the body, wherever it sits in the message. */
function bodies(mime: string) {
  const outer = header(splitMessage(mime).head, 'Content-Type') ?? '';
  const first = parts(mime)[0];
  const holder = outer.startsWith('multipart/mixed')
    ? `${first?.head}\r\n\r\n${first?.body}\r\n`
    : mime;
  const [plain, html, ...rest] = parts(holder);
  expect(rest).toEqual([]);
  expect(header(plain?.head ?? '', 'Content-Type')).toBe('text/plain; charset=utf-8');
  expect(header(html?.head ?? '', 'Content-Type')).toBe('text/html; charset=utf-8');
  const read = (part: typeof plain) => decodeBase64(part?.body ?? '').toString('utf8');
  return { text: read(plain), html: read(html) };
}

describe('htmlOf', () => {
  it('keeps every word and empty line, and leaves the width to the reader', () => {
    expect(htmlOf('Hi Priya,\n\nOne long paragraph.\r\nAsha')).toBe(
      '<div dir="auto"><div>Hi Priya,</div>\r\n<div><br></div>\r\n<div>One long paragraph.</div>\r\n<div>Asha</div></div>',
    );
  });

  it('never lets the text become markup', () => {
    expect(htmlOf('<img src="https://x.example/a.png"> & <b>')).not.toMatch(/<(img|b)\b/);
    expect(htmlOf('a < b & "c"')).toContain('a &lt; b &amp; &quot;c&quot;');
  });

  it('links a web address to exactly what it shows, without the full stop after it', () => {
    expect(htmlOf('See https://app.rolish.in/p/abc?x=1&y=2.')).toContain(
      'See <a href="https://app.rolish.in/p/abc?x=1&amp;y=2">https://app.rolish.in/p/abc?x=1&amp;y=2</a>.',
    );
    expect(htmlOf('javascript:alert(1)')).not.toContain('<a');
  });
});

describe('deterministicMessageId', () => {
  it('is the same for the same key and built from its SHA-256', () => {
    const hex = createHash('sha256').update('pitch-41-v2').digest('hex').slice(0, 32);
    expect(deterministicMessageId('pitch-41-v2')).toBe(`<rolish-${hex}@mail.rolish.in>`);
    expect(deterministicMessageId('pitch-41-v2')).toBe(deterministicMessageId('pitch-41-v2'));
    expect(deterministicMessageId('pitch-41-v3')).not.toBe(deterministicMessageId('pitch-41-v2'));
  });
});

describe('buildMimeMessage', () => {
  it('writes the text in two forms with the expected headers', () => {
    const mime = buildMimeMessage({ ...BASE, cc: ['careers@tidewater.example'] });
    const { head } = splitMessage(mime);
    expect(header(head, 'To')).toBe('priya@tidewater.example');
    expect(header(head, 'Cc')).toBe('careers@tidewater.example');
    expect(header(head, 'Subject')).toBe('Backend engineer at Tidewater');
    expect(header(head, 'Message-ID')).toBe(MESSAGE_ID);
    expect(header(head, 'MIME-Version')).toBe('1.0');
    expect(header(head, 'Content-Type')).toMatch(/^multipart\/alternative; boundary="[^"]+"$/);
    expect(bodies(mime).text).toBe(BASE.bodyText);
    expect(header(head, 'In-Reply-To')).toBeUndefined();
    expect(header(head, 'References')).toBeUndefined();
  });

  it('leaves Cc out when there is nobody to copy', () => {
    const { head } = splitMessage(buildMimeMessage(BASE));
    expect(header(head, 'Cc')).toBeUndefined();
  });

  it('lists every recipient', () => {
    const to = ['priya@tidewater.example', 'recruiting@tidewater.example', 'jo@example.org'];
    const { head } = splitMessage(buildMimeMessage({ ...BASE, to }));
    expect(header(head, 'To')?.split(/,\s*/)).toEqual(to);
  });

  it('never writes a From header, with or without a name', () => {
    for (const fromName of [undefined, null, 'Asha Demo', 'आशा']) {
      const { head } = splitMessage(buildMimeMessage({ ...BASE, fromName }));
      expect(header(head, 'From')).toBeUndefined();
      expect(header(head, 'Sender')).toBeUndefined();
      expect(header(head, 'Reply-To')).toBeUndefined();
    }
  });

  it('has no image, style, script or URL of its own making in either form', () => {
    const attachments = [
      { filename: 'cv.pdf', contentType: 'application/pdf', content: new Uint8Array([1, 2, 3]) },
    ];
    for (const mime of [buildMimeMessage(BASE), buildMimeMessage({ ...BASE, attachments })]) {
      const { text, html } = bodies(mime);
      expect(`${mime}${text}${html}`).not.toMatch(/<img|<style|<script|<link|style=|http/i);
    }
  });

  it('uses CRLF everywhere and wraps base64 at 76 characters', () => {
    const mime = buildMimeMessage({
      ...BASE,
      bodyText: 'A fairly long line of text. '.repeat(40),
      attachments: [
        { filename: 'cv.pdf', contentType: 'application/pdf', content: new Uint8Array(500) },
      ],
    });
    expect(mime.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    for (const line of mime.split('\r\n')) expect(line.length).toBeLessThanOrEqual(76);
    expect(mime.split('\r\n').some((line) => line.length === 76)).toBe(true);
  });

  it('round-trips the body through base64, non-ASCII included', () => {
    const bodyText = 'नमस्ते Priya,\r\n\r\nExpected pay: ₹24,00,000 a year. Café? Yes — 你好 🙂\r\n';
    expect(bodies(buildMimeMessage({ ...BASE, bodyText })).text).toBe(bodyText);
  });

  it('turns bare line feeds in the body into CRLF', () => {
    const { text: body } = bodies(
      buildMimeMessage({ ...BASE, bodyText: 'one\ntwo\r\nthree\rfour' }),
    );
    expect(body).toBe('one\r\ntwo\r\nthree\r\nfour');
  });

  it('writes a non-ASCII subject as UTF-8 encoded-words', () => {
    const subject =
      'नमस्ते — ₹24 लाख role at Tidewater, and a rather long tail to force a second word';
    const { head } = splitMessage(buildMimeMessage({ ...BASE, subject }));
    const raw = header(head, 'Subject') ?? '';
    expect(raw).toMatch(/^(=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\s*)+$/);
    expect(head).toMatch(/^[\x20-\x7e\r\n]*$/);
    for (const word of raw.split(/\s+/)) expect(word.length).toBeLessThanOrEqual(75);
    expect(raw.split(/\s+/).length).toBeGreaterThan(1);
    expect(decodeWords(raw)).toBe(subject);
  });

  it('says a text attachment is UTF-8, so "₹" and other scripts are not garbled in a preview', () => {
    const mime = buildMimeMessage({
      ...BASE,
      attachments: [
        { filename: 'resume.txt', contentType: 'text/plain', content: Buffer.from('₹24 लाख') },
        { filename: 'case-study.md', contentType: 'text/markdown', content: Buffer.from('# ₹') },
        { filename: 'cv.pdf', contentType: 'application/pdf', content: new Uint8Array(4) },
      ],
    });
    const [, resume, study, pdf] = parts(mime);
    expect(header(resume?.head ?? '', 'Content-Type')).toBe(
      'text/plain; charset=utf-8; name="resume.txt"',
    );
    expect(header(study?.head ?? '', 'Content-Type')).toBe(
      'text/markdown; charset=utf-8; name="case-study.md"',
    );
    expect(header(pdf?.head ?? '', 'Content-Type')).toBe('application/pdf; name="cv.pdf"');
  });

  it('carries an attachment with its filename and bytes', () => {
    const content = new Uint8Array(300).map((_v, i) => (i * 7) % 256);
    const mime = buildMimeMessage({
      ...BASE,
      bodyText: 'CV attached. ₹',
      attachments: [{ filename: 'Asha Demo CV.pdf', contentType: 'application/pdf', content }],
    });
    const { head } = splitMessage(mime);
    expect(header(head, 'Content-Type')).toMatch(/^multipart\/mixed; boundary="[^"]+"$/);
    const [, file, ...rest] = parts(mime);
    expect(rest).toEqual([]);
    expect(bodies(mime).text).toBe('CV attached. ₹');
    expect(header(file?.head ?? '', 'Content-Type')).toBe(
      'application/pdf; name="Asha Demo CV.pdf"',
    );
    expect(header(file?.head ?? '', 'Content-Disposition')).toBe(
      'attachment; filename="Asha Demo CV.pdf"',
    );
    expect(header(file?.head ?? '', 'Content-Transfer-Encoding')).toBe('base64');
    expect(new Uint8Array(decodeBase64(file?.body ?? ''))).toEqual(content);
  });

  it('uses the same boundary for the same message id', () => {
    const attachments = [
      { filename: 'a.txt', contentType: 'text/plain', content: new Uint8Array([104, 105]) },
    ];
    expect(buildMimeMessage({ ...BASE, attachments })).toBe(
      buildMimeMessage({ ...BASE, attachments }),
    );
  });

  it('quotes and escapes attachment filenames', () => {
    const mime = buildMimeMessage({
      ...BASE,
      attachments: [
        {
          filename: 'my "best"; cv\\final.pdf',
          contentType: 'application/pdf',
          content: new Uint8Array([1]),
        },
        { filename: 'जीवनवृत्त.pdf', contentType: 'application/pdf', content: new Uint8Array([2]) },
      ],
    });
    const [, quoted, unicode] = parts(mime);
    expect(header(quoted?.head ?? '', 'Content-Disposition')).toBe(
      'attachment; filename="my \\"best\\"; cv\\\\final.pdf"',
    );
    expect(unicode?.head).toMatch(/^[\x20-\x7e\r\n]*$/);
    const star = /filename\*=UTF-8''([^;\s]+)/.exec(
      header(unicode?.head ?? '', 'Content-Disposition') ?? '',
    )?.[1];
    expect(decodeURIComponent(star ?? '')).toBe('जीवनवृत्त.pdf');
  });

  it('adds In-Reply-To and References on a reply', () => {
    const inReplyTo = '<CAF=abc123@mail.tidewater.example>';
    const { head } = splitMessage(buildMimeMessage({ ...BASE, inReplyTo }));
    expect(header(head, 'In-Reply-To')).toBe(inReplyTo);
    expect(header(head, 'References')).toBe(inReplyTo);
  });

  it.each([
    ['subject with LF', { subject: 'Hello\nBcc: eve@example.org' }],
    ['subject with CR', { subject: 'Hello\rBcc: eve@example.org' }],
    ['subject with CRLF', { subject: 'Hello\r\nBcc: eve@example.org' }],
    ['to with CRLF', { to: ['priya@tidewater.example\r\nBcc: eve@example.org'] }],
    ['cc with LF', { cc: ['priya@tidewater.example\nBcc: eve@example.org'] }],
    ['messageId with CRLF', { messageId: '<a@b.example>\r\nBcc: eve@example.org' }],
    ['inReplyTo with CRLF', { inReplyTo: '<a@b.example>\r\nBcc: eve@example.org' }],
    ['fromName with CRLF', { fromName: 'Asha\r\nBcc: eve@example.org' }],
    [
      'filename with CRLF',
      {
        attachments: [
          {
            filename: 'cv.pdf\r\nContent-Type: text/html',
            contentType: 'application/pdf',
            content: new Uint8Array([1]),
          },
        ],
      },
    ],
    [
      'filename with LF',
      {
        attachments: [
          { filename: 'cv\n.pdf', contentType: 'application/pdf', content: new Uint8Array([1]) },
        ],
      },
    ],
    [
      'content type with CRLF',
      {
        attachments: [
          {
            filename: 'cv.pdf',
            contentType: 'application/pdf\r\nX-Evil: 1',
            content: new Uint8Array([1]),
          },
        ],
      },
    ],
  ])('refuses %s', (_name, change) => {
    expect(() => buildMimeMessage({ ...BASE, ...change })).toThrow(Error);
  });

  it.each([
    'not-an-address',
    'priya@',
    '@tidewater.example',
    'priya@tidewater',
    'priya @tidewater.example',
    'Priya <priya@tidewater.example>',
    'priya@tidewater.example, eve@example.org',
    'priya@tide_water.example',
    'priyá@tidewater.example',
    '',
  ])('refuses the address %j', (address) => {
    expect(() => buildMimeMessage({ ...BASE, to: [address] })).toThrow(Error);
    expect(() => buildMimeMessage({ ...BASE, cc: [address] })).toThrow(Error);
  });

  it('refuses a message with nobody to send to', () => {
    expect(() => buildMimeMessage({ ...BASE, to: [] })).toThrow(Error);
  });

  it('refuses a message id or reply id that is not one <id>', () => {
    expect(() => buildMimeMessage({ ...BASE, messageId: 'no-brackets@example.org' })).toThrow();
    expect(() => buildMimeMessage({ ...BASE, messageId: '<a@b.example> <c@d.example>' })).toThrow();
    expect(() => buildMimeMessage({ ...BASE, inReplyTo: 'no-brackets@example.org' })).toThrow();
  });

  it('refuses an HTML attachment', () => {
    const attachments = [
      { filename: 'page.html', contentType: 'Text/HTML', content: new Uint8Array([60]) },
    ];
    expect(() => buildMimeMessage({ ...BASE, attachments })).toThrow(Error);
  });

  it('does not put what it refused into the error', () => {
    try {
      buildMimeMessage({ ...BASE, to: ['secret.person@example.org\r\nBcc: x@example.org'] });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('secret.person');
    }
  });
});
