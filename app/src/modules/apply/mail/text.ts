/**
 * An email's HTML as lines of text, each link beside its words: "Product Manager <https://…>".
 * It works on the characters alone. Nothing is drawn, so no picture is asked for and no script
 * runs. Safe in client components: the browser uses it for what is pasted.
 */

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: ', ',
  middot: '·',
  bull: '•',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  rupee: '₹',
  hellip: '…',
};
const letter = (code: number) =>
  code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code)
    : '';
const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (all, hex, number, name) =>
    hex
      ? letter(parseInt(hex, 16))
      : number
        ? letter(Number(number))
        : (NAMED[String(name).toLowerCase()] ?? all),
  );

/** Signs that take no room, which emails use to fill the preview line. */
const UNSEEN =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const BLOCK =
  /^<\/?(?:p|div|br|hr|tr|td|th|table|tbody|ul|ol|li|h[1-6]|section|article|header|footer|center|blockquote)\b/i;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
export const MAIL_CHARS = 200_000;

export const cleanLine = (text: string) =>
  text
    .replace(UNSEEN, '')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

export function htmlToMailText(html: string): string {
  const body = html
    .slice(0, MAIL_CHARS * 5)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(script|style|head|title|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
  const lines: string[] = [];
  let line = '';
  let href: string | null = null;
  const end = () => {
    lines.push(cleanLine(line));
    line = '';
  };
  /** The link goes with the first words inside it; a picture alone leaves the bare address. */
  const putLink = () => {
    if (href && cleanLine(line)) {
      line = `${line} <${href}>`;
      href = null;
    }
  };
  for (const [part] of body.matchAll(/<[^<>]*>|[^<]+|</g)) {
    if (!part.startsWith('<') || part === '<') {
      line += decode(part).replace(/[<>]/g, ' ').replace(/\s+/g, ' ');
      continue;
    }
    if (/^<a\b/i.test(part)) {
      const found = HREF.exec(part);
      const address = decode(found?.[1] ?? found?.[2] ?? found?.[3] ?? '').trim();
      href = /^https?:\/\/[^\s<>]+$/i.test(address) ? address : null;
      // Words before a link on the same line are not its words.
      if (href && cleanLine(line)) end();
    } else if (/^<\/a\b/i.test(part)) {
      if (href && !cleanLine(line)) line = `<${href}>`;
      else putLink();
      href = null;
      if (/<https?:/.test(line)) end();
    } else if (BLOCK.test(part)) {
      putLink();
      end();
    }
  }
  end();
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAIL_CHARS);
}
