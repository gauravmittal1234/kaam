import { createHash } from 'node:crypto';
import type { MailAttachment } from '@/ports/mail';

/**
 * Builds the RFC 5322 / MIME text of one outgoing mail.
 *
 * The approved text goes as plain text and, because Gmail cuts plain text into short lines,
 * also as simple HTML made here from the same words. That part has no styles, images or
 * other remote content, so nothing in the mail can track who opens it. Every value that lands in a header is checked first, so a
 * line break smuggled into a subject, an address or a filename cannot add a header.
 * Errors never repeat the value that was refused.
 */
export interface MimeMessageInput {
  /**
   * Accepted so callers can pass the mail through, but never written: the mailbox's own
   * address is not known here and one must not be invented, so the provider writes From.
   */
  fromName?: string | null;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  /** With its angle brackets: `<id@host>`. */
  messageId: string;
  /** The Message-ID being answered, with its angle brackets. */
  inReplyTo?: string;
  attachments?: MailAttachment[];
}

const CRLF = '\r\n';
/** Longest line this file writes on purpose (base64 and folded headers). */
const LINE = 76;
/** Hard limit of RFC 5322 for one line, without its CRLF. */
const HARD_LINE = 998;
/** UTF-8 bytes per encoded-word: 52 base64 characters, 64 with the `=?UTF-8?B?…?=` frame. */
const WORD_BYTES = 39;
const MAX_ADDRESS = 254;
const MAX_FILENAME = 255;

/** Strict on purpose: ASCII `local@domain.tld`, no display name, no quoting, no comments. */
const ADDRESS =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
/** One `<…>` of printable ASCII with no spaces and no further angle brackets. */
const MESSAGE_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/;
const CONTENT_TYPE =
  /^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}\/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$/;
const LINE_BREAK = /[\r\n]/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The same key always gives the same Message-ID, so an earlier send can be found again. */
export function deterministicMessageId(idempotencyKey: string): string {
  return `<rolish-${sha256Hex(idempotencyKey).slice(0, 32)}@mail.rolish.in>`;
}

function noLineBreak(value: string, what: string): void {
  if (LINE_BREAK.test(value)) throw new Error(`The ${what} must not contain a line break.`);
}

function checkAddress(address: string): string {
  noLineBreak(address, 'address');
  if (address.length > MAX_ADDRESS || !ADDRESS.test(address)) {
    throw new Error('An address on the mail is not a valid email address.');
  }
  return address;
}

function checkMessageId(value: string, what: string): string {
  noLineBreak(value, what);
  if (!MESSAGE_ID.test(value)) throw new Error(`The ${what} is not a valid message id.`);
  return value;
}

function wrapBase64(bytes: Uint8Array): string {
  const encoded = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  return (encoded.match(/.{1,76}/g) ?? []).join(CRLF);
}

/** RFC 2047 encoded-words (UTF-8, B), split between characters, one per line. */
function encodedWords(text: string): string {
  const chunks: string[] = [];
  let chunk = '';
  let size = 0;
  for (const character of text) {
    const bytes = Buffer.byteLength(character, 'utf8');
    if (size + bytes > WORD_BYTES && chunk !== '') {
      chunks.push(chunk);
      chunk = '';
      size = 0;
    }
    chunk += character;
    size += bytes;
  }
  if (chunk !== '') chunks.push(chunk);
  return chunks
    .map((part) => `=?UTF-8?B?${Buffer.from(part, 'utf8').toString('base64')}?=`)
    .join(`${CRLF} `);
}

/** Folds plain ASCII before spaces so lines stay short. Null when a line would be too long. */
function foldAscii(name: string, text: string): string | null {
  const start = `${name}: `;
  const lines: string[] = [];
  let line = start;
  for (const piece of text.split(/(?= )/)) {
    if (piece.trim() !== '' && line !== start && line.length + piece.length > LINE) {
      lines.push(line);
      line = piece;
    } else {
      line += piece;
    }
  }
  lines.push(line);
  return lines.some((l) => l.length > HARD_LINE) ? null : lines.join(CRLF);
}

function subjectHeader(subject: string): string {
  noLineBreak(subject, 'subject');
  if (PRINTABLE_ASCII.test(subject) && !subject.includes('=?')) {
    const folded = foldAscii('Subject', subject);
    if (folded !== null) return folded;
  }
  return `Subject: ${encodedWords(subject)}`;
}

function addressHeader(name: string, addresses: string[]): string {
  return `${name}: ${addresses.map(checkAddress).join(`,${CRLF} `)}`;
}

function quoted(text: string): string {
  return `"${text.replace(/[\\"]/g, '\\$&')}"`;
}

/** RFC 5987 `attr-char` percent-encoding, for `filename*=UTF-8''…`. */
function extendedValue(text: string): string {
  return encodeURIComponent(text).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function attachmentPart(attachment: MailAttachment): string {
  const { filename, contentType, content } = attachment;
  noLineBreak(filename, 'attachment filename');
  noLineBreak(contentType, 'attachment type');
  if (filename === '' || filename.length > MAX_FILENAME || CONTROL.test(filename)) {
    throw new Error('An attachment filename is not valid.');
  }
  if (!CONTENT_TYPE.test(contentType)) throw new Error('An attachment type is not valid.');
  const type = contentType.toLowerCase();
  if (type === 'text/html' || type === 'application/xhtml+xml') {
    throw new Error('An HTML attachment cannot be sent.');
  }
  const ascii = PRINTABLE_ASCII.test(filename);
  // The quoted name is the fallback for readers that do not know RFC 2231.
  const fallback = quoted(ascii ? filename : filename.replace(/[^\x20-\x7e]/g, '_'));
  const disposition = [`Content-Disposition: attachment;`, ` filename=${fallback}`];
  if (!ascii) {
    disposition[1] += ';';
    disposition.push(` filename*=UTF-8''${extendedValue(filename)}`);
  }
  return [
    // The attachments are written as UTF-8 text; a reader is told so, or it guesses.
    `Content-Type: ${type};${type.startsWith('text/') ? ' charset=utf-8;' : ''}`,
    ` name=${fallback}`,
    ...disposition,
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(content),
  ].join(CRLF);
}

function textPart(bodyText: string): string[] {
  // Canonical text form: every line ends in CRLF.
  const canonical = bodyText.replace(/\r\n|\r|\n/g, CRLF);
  return [
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(canonical, 'utf8')),
  ];
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (c) => ENTITIES[c] ?? c);

/** A web address as people write it: punctuation that ends the sentence is not part of it. */
const LINK = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]']/g;

/** One line of the text. A link shows exactly where it goes. */
function htmlLine(line: string): string {
  let html = '';
  let from = 0;
  for (const match of line.matchAll(LINK)) {
    const url = escapeHtml(match[0]);
    html += `${escapeHtml(line.slice(from, match.index))}<a href="${url}">${url}</a>`;
    from = match.index + match[0].length;
  }
  return (html + escapeHtml(line.slice(from)))
    .replace(/^ /, '&nbsp;')
    .replace(/ {2}/g, ' &nbsp;')
    .replace(/\t/g, '&nbsp; &nbsp; ');
}

/**
 * The same words with the reader's own font and width. Gmail cuts plain text into short
 * lines when it sends it; this part is what people see instead. No styles, no images.
 */
export function htmlOf(bodyText: string): string {
  const lines = bodyText.split(/\r\n|\r|\n/);
  return `<div dir="auto">${lines
    .map((line) => (line === '' ? '<div><br></div>' : `<div>${htmlLine(line)}</div>`))
    .join(CRLF)}</div>`;
}

/**
 * The outermost boundary of the message with this id. Gmail puts its own Message-ID in place
 * of ours and drops ours (seen 27 Dec 2026), but keeps this, so a sent message can be known by it.
 */
export function boundaryOf(messageId: string): string {
  // Base64 has no '-', so no line of any part can be mistaken for the boundary.
  return `rolish-${sha256Hex(`boundary:${messageId}`).slice(0, 32)}`;
}

/** The approved text twice: as it is, and as simple HTML. A reader shows one of them. */
function bodyPart(bodyText: string, boundary: string): string[] {
  return [
    'Content-Type: multipart/alternative;',
    ` boundary="${boundary}"`,
    '',
    `--${boundary}`,
    ...textPart(bodyText),
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(htmlOf(bodyText), 'utf8')),
    `--${boundary}--`,
  ];
}

export function buildMimeMessage(input: MimeMessageInput): string {
  if (input.fromName != null) noLineBreak(input.fromName, 'sender name');
  if (input.to.length === 0) throw new Error('The mail has nobody to go to.');
  const messageId = checkMessageId(input.messageId, 'message id');

  const lines = [addressHeader('To', input.to)];
  if (input.cc.length > 0) lines.push(addressHeader('Cc', input.cc));
  lines.push(subjectHeader(input.subject), `Message-ID: ${messageId}`);
  if (input.inReplyTo !== undefined) {
    const inReplyTo = checkMessageId(input.inReplyTo, 'reply id');
    lines.push(`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`);
  }
  lines.push('MIME-Version: 1.0');

  const boundary = boundaryOf(messageId);
  const attachments = input.attachments ?? [];
  if (attachments.length === 0) {
    lines.push(...bodyPart(input.bodyText, boundary), '');
    return lines.join(CRLF);
  }

  const inner = `rolish-${sha256Hex(`body:${messageId}`).slice(0, 32)}`;
  lines.push('Content-Type: multipart/mixed;', ` boundary="${boundary}"`, '');
  lines.push(`--${boundary}`, ...bodyPart(input.bodyText, inner));
  for (const attachment of attachments) lines.push(`--${boundary}`, attachmentPart(attachment));
  lines.push(`--${boundary}--`, '');
  return lines.join(CRLF);
}
