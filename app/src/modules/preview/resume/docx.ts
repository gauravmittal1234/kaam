import { listZip } from '@/lib/zip';

/** The paragraphs of a Word file (.docx), in order. Its pictures, links and scripts are never opened. */

const MAX_XML = 2 * 1024 * 1024;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const unescape = (text: string) =>
  text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi,
    (all, dec, hex, name) => {
      if (name) return ENTITIES[(name as string).toLowerCase()] as string;
      const code = dec ? Number(dec) : parseInt(hex as string, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    },
  );

/** Null: not a Word file that can be opened. A line in a list starts with "• ". */
export function docxLines(bytes: Uint8Array): string[] | null {
  const body = listZip(bytes)
    ?.find((entry) => entry.name === 'word/document.xml')
    ?.read(MAX_XML);
  if (!body) return null;
  const lines: string[] = [];
  let line = '';
  let isListed = false;
  let isText = false;
  /** Word writes a text box twice, the second time for old programs. */
  let fallback = 0;
  const end = () => {
    if (line.trim()) lines.push(isListed ? `• ${line.trim()}` : line);
    line = '';
  };
  for (const [, tag, text] of new TextDecoder().decode(body).matchAll(/<([^<>]*)>|([^<]+)/g)) {
    if (tag === undefined) {
      if (isText && fallback === 0) line += unescape(text as string);
      continue;
    }
    const isEnd = tag.startsWith('/');
    const isEmpty = tag.endsWith('/');
    const name = tag.slice(isEnd ? 1 : 0, isEnd ? 60 : 59).split(/[\s/]/, 1)[0];
    if (name === 'mc:Fallback' && !isEmpty) fallback += isEnd ? -1 : 1;
    if (fallback > 0) continue;
    if (name === 'w:t') isText = !isEnd && !isEmpty;
    else if (name === 'w:tab') line += ' ';
    else if (name === 'w:br' || name === 'w:cr') end();
    else if (name === 'w:numPr' && !isEnd) isListed = true;
    else if (name === 'w:p') {
      end();
      isListed = false;
    }
  }
  end();
  return lines;
}
