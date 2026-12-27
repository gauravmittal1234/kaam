/** What a file is called, on disk and in an email. */

/** Characters no file system or mail header should be given, and look-alikes of a path. */
const UNSAFE =
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff<>:"/\\|?*%;]+/g;

/** "Asha Sample - Resume.pdf". A name with nothing usable in it leaves just "Resume.pdf". */
export function fileNameFor(person: string, what: string, extension: string): string {
  const name = person
    .normalize('NFC')
    .replace(UNSAFE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .slice(0, 80)
    .trim();
  return `${name ? `${name} - ` : ''}${what}.${extension}`;
}

/** The header for a download, with the full name for browsers and a plain one beside it. */
export function dispositionFor(fileName: string, how: 'attachment' | 'inline' = 'attachment') {
  const plain = fileName
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]+/g, '')
    .replace(/["\\]/g, '')
    .trim()
    .replace(/^- /, '');
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${how}; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

export const PDF_TYPE = 'application/pdf';
export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const TEXT_TYPE = 'text/plain; charset=utf-8';
