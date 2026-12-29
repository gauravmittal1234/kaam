import type { Layout, Node, Run, TextNode } from './types';

/** The page as plain text, for a form that takes no file. The same words in the same order. */
const words = (runs: Run[]) => runs.map((run) => run.text).join('');

function textOf(node: TextNode): string {
  const body = words(node.runs).trim();
  const line = [body, node.end ? words(node.end).trim() : ''].filter(Boolean).join(' | ');
  if (!line) return '';
  const said = node.role === 'heading' ? line.toUpperCase() : line;
  return node.mark ? `${node.mark === '•' ? '-' : node.mark} ${said}` : said;
}
function lines(node: Node, out: string[]): void {
  switch (node.t) {
    case 'text': {
      const text = textOf(node);
      if (!text) return;
      if (node.role === 'heading' && out.at(-1) !== '') out.push('');
      else if (node.role === 'sub' && out.at(-1)?.startsWith('- ')) out.push('');
      out.push(text);
      return;
    }
    case 'stack':
      node.children.forEach((child) => lines(child, out));
      return;
    case 'cols':
      node.cols.forEach((col) => lines(col.node, out));
      return;
    case 'table':
      if (node.head) out.push(node.head.map(textOf).filter(Boolean).join(' | '));
      for (const row of node.rows) {
        if (row.every((cell) => cell.t === 'text')) {
          const text = row
            .map((cell) => textOf(cell))
            .filter(Boolean)
            .join(' | ');
          if (text) out.push(text);
        } else row.forEach((cell) => lines(cell, out));
      }
      return;
    case 'bar':
    case 'photo':
  }
}

export function toText({ sheets }: Layout): string {
  return `${sheets
    .map((sheet) => {
      const out: string[] = [];
      lines(sheet, out);
      return out.join('\n').trim();
    })
    .join('\n\n\n')}\n`;
}
