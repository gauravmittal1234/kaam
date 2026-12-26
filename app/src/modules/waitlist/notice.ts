import { createHash } from 'node:crypto';
import notice from './notice.json';

/**
 * The DRAFT notice beside the early-access form. `notice.json` is the one source: the static
 * site prints it (`site/build.py`) and the app checks that the form carried the same words.
 */

export interface Notice {
  /** The draft's date and a code made from the exact words shown. Stored with each consent. */
  version: string;
  title: string;
  items: [heading: string, words: string][];
  /** Beside the box that has to be ticked. */
  agree: string;
}

export function renderNotice(names: {
  legalName: string | null;
  contactEmail: string | null;
}): Notice {
  const fill = (words: string) =>
    words
      .replaceAll('{legalName}', names.legalName ?? '[company’s legal name: not set]')
      .replaceAll('{contact}', names.contactEmail ?? '[contact address: not set]');
  const items = notice.items.map(([heading = '', words = '']): [string, string] => [
    heading,
    fill(words),
  ]);
  const agree = fill(notice.agree);
  const code = createHash('sha256')
    .update([...items.flat(), agree].join('\n'))
    .digest('hex')
    .slice(0, 12);
  return { version: `${notice.version}.${code}`, title: notice.title, items, agree };
}
