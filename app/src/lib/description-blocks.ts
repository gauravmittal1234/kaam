export type DescriptionBlock =
  { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] };

/** How a line of a list starts: a bullet, or a dash or star with a space after it, as people type. */
const BULLET = /^(?:[•●▪◦‣·]|[-–—*](?=\s|$))\s*/;

/** The words of a list item without its mark; null when the line is not one. */
export function listItem(line: string): string | null {
  const text = line.trim();
  return BULLET.test(text) ? text.replace(BULLET, '') : null;
}

/**
 * A posting's plain text as paragraphs and bullet lists. The text is from outside and
 * stays text: whatever characters it holds are shown as they are, never run as markup.
 */
export function descriptionBlocks(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const item = listItem(line);
    if (item !== null) {
      if (!item) continue;
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({ kind: 'list', items: [item] });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }
  return blocks;
}
