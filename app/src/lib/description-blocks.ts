export type DescriptionBlock =
  { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] };

/**
 * A posting's plain text as paragraphs and bullet lists. The text is from outside and
 * stays text: whatever characters it holds are shown as they are, never run as markup.
 */
export function descriptionBlocks(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('•')) {
      const item = line.slice(1).trim();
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
