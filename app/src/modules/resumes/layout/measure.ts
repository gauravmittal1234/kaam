import { LETTERS } from './letters';
import { A4, type Face, type Size } from './scale';
import { PHOTO_RATIO, type Layout, type Node, type Run, type TextNode } from './types';

/**
 * How tall a page of parts is, worked out from the widths of the letters. Close enough to choose
 * the size of the letters by, and to say "about 2 pages"; the tests hold it against real files.
 */
const OTHER = 560;

const widthOf = (text: string, face: Face, isBold: boolean, size: number) => {
  const widths = LETTERS[face][isBold ? 'bold' : 'regular'];
  let total = 0;
  for (const char of text) total += widths[(char.codePointAt(0) ?? 0) - 32] ?? OTHER;
  return (total * size) / 1000;
};
const runWidth = (run: Run, { style }: TextNode, text = run.text) =>
  widthOf(
    style.isCaps ? text.toUpperCase() : text,
    style.face,
    (run.weight ?? style.weight) >= 600,
    run.size ?? style.size,
  );
export const markWidth = (mark: string, size: Size): number =>
  mark.length > 2 ? size * 2.2 : mark === '•' ? size * 1.1 : size * 1.7;

/** Lines of text when it is broken between words, as a browser and the PDF both do. */
function lineCount(node: TextNode, width: number): number {
  let lines = 1;
  let at = 0;
  for (const run of node.runs) {
    for (const piece of run.text.match(/\S+|\s+/g) ?? []) {
      const wide = runWidth(run, node, piece);
      if (/^\s/.test(piece)) {
        at += wide;
      } else if (at + wide > width + 0.5 && at > 0) {
        lines += 1;
        at = wide;
      } else at += wide;
      if (at > width && !/^\s/.test(piece)) {
        lines += Math.ceil(at / width) - 1;
        at %= width;
      }
    }
  }
  return lines;
}

export function columnWidths(widths: (number | 'fill')[], total: number, gap = 0): number[] {
  const fixed = widths.reduce<number>((sum, width) => sum + (width === 'fill' ? 0 : width), 0);
  const fills = widths.filter((width) => width === 'fill').length;
  const left = total - fixed - gap * (widths.length - 1);
  return widths.map((width) => (width === 'fill' ? left / Math.max(1, fills) : width));
}

export function heightOf(node: Node, width: number, bleed = 0): number {
  switch (node.t) {
    case 'text': {
      const { style } = node;
      const size = Math.max(style.size, ...node.runs.map((run) => run.size ?? 0));
      const end = node.end ? node.end.reduce((sum, run) => sum + runWidth(run, node), 0) + 10 : 0;
      const mark = node.mark ? markWidth(node.mark, style.size) : 0;
      return lineCount(node, width - end - mark) * size * style.leading;
    }
    case 'stack': {
      const [top, right, bottom, left] = node.pad ?? [0, 0, 0, 0];
      const lines = (node.line?.top?.w ?? 0) + (node.line?.bottom?.w ?? 0);
      const inner = width + (node.isBleed ? bleed : 0) - left - right - (node.line?.left?.w ?? 0);
      return (
        top +
        bottom +
        lines +
        node.gap * Math.max(0, node.children.length - 1) +
        node.children.reduce((sum, child) => sum + heightOf(child, inner), 0)
      );
    }
    case 'cols': {
      const widths = columnWidths(
        node.cols.map((col) => col.w),
        width,
        node.gap,
      );
      return Math.max(0, ...node.cols.map((col, index) => heightOf(col.node, widths[index] ?? 0)));
    }
    case 'table': {
      const widths = columnWidths(node.widths, width);
      const [y, x] = node.pad;
      const row = (cells: Node[]) =>
        Math.max(0, ...cells.map((cell, index) => heightOf(cell, (widths[index] ?? 0) - x * 2))) +
        y * 2 +
        0.5;
      return (
        (node.head ? row(node.head) : 0) + node.rows.reduce((sum, cells) => sum + row(cells), 0)
      );
    }
    case 'bar':
      return node.h;
    case 'photo':
      return node.w * PHOTO_RATIO;
  }
}

/** Where a page starts when its first part runs to the edge of the paper. */
export const BLEED_TOP = 36;

/** How full its pages are: 0.8 is most of one, 1.4 is one and a bit. One entry for each sheet. */
export function fullness({ pad, sheets }: Layout): number[] {
  const [top, right, bottom, left] = pad;
  const room = A4.height - (top || BLEED_TOP) - bottom;
  return sheets.map((sheet) => {
    const height =
      sheet.children.reduce(
        (sum, child) => sum + heightOf(child, A4.width - left - right, left + right),
        0,
      ) +
      sheet.gap * Math.max(0, sheet.children.length - 1) -
      (top === 0 ? BLEED_TOP : 0);
    const share = height / room;
    // What is not cut in two leaves a little of every page empty.
    return share > 1 ? share * 1.03 : share;
  });
}
export const pagesOf = (layout: Layout): number =>
  fullness(layout).reduce((sum, share) => sum + Math.max(1, Math.ceil(share)), 0);

/** Keeping together what is taller than most of a page would leave a page empty. */
const TALLEST = 430;
const loose = (node: Node): Node => {
  switch (node.t) {
    case 'stack':
      return { ...node, isWhole: false, children: node.children.map(loose) };
    case 'cols':
      return {
        ...node,
        isWhole: false,
        cols: node.cols.map((col) => ({ ...col, node: loose(col.node) })),
      };
    default:
      return node;
  }
};
/**
 * Says what may be cut by the end of a page and what may not. Columns side by side stay together
 * unless they are the page itself: the PDF would run the first block of them off the paper.
 */
export function tame(node: Node, width: number, bleed = 0, isPage = false): Node {
  switch (node.t) {
    case 'stack': {
      const [, right, , left] = node.pad ?? [0, 0, 0, 0];
      const inner = width + (node.isBleed ? bleed : 0) - left - right;
      const isWhole = node.isWhole === true && heightOf(node, width, bleed) <= TALLEST;
      return { ...node, isWhole, children: node.children.map((child) => tame(child, inner)) };
    }
    case 'cols': {
      const widths = columnWidths(
        node.cols.map((col) => col.w),
        width,
        node.gap,
      );
      const isWhole = heightOf(node, width) <= TALLEST;
      if (!isWhole && !isPage) return loose(node);
      const cols = node.cols.map((col, index) => ({
        ...col,
        node: isWhole ? col.node : tame(col.node, widths[index] ?? width),
      }));
      return { ...node, isWhole, cols };
    }
    default:
      return node;
  }
}
