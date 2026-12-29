import type {
  Face,
  Fill,
  Ink,
  Leading,
  LineInk,
  LineWeight,
  Size,
  Space,
  Weight,
  Width,
} from './scale';

/**
 * A resume as a page of simple parts. A template makes this once, and the PDF, the screen, the Word
 * file and the plain text are all drawn from it, so they cannot disagree.
 */
export interface TextStyle {
  face: Face;
  size: Size;
  weight: Weight;
  isItalic: boolean;
  ink: Ink;
  isCaps: boolean;
  align: 'left' | 'centre' | 'right';
  leading: Leading;
}
export interface Run {
  text: string;
  weight?: Weight;
  isItalic?: boolean;
  ink?: Ink;
  size?: Size;
  href?: string;
  /** Where the review puts its marks. */
  spot?: 'job' | 'line' | 'contact';
}

export interface TextNode {
  t: 'text';
  runs: Run[];
  /** Words at the right edge of the same line: dates, mostly. */
  end?: Run[];
  style: TextStyle;
  /** A bullet, or a number such as "3.", hanging before the text. */
  mark?: string;
  /** What it is, for Word's own headings and for plain text. */
  role?: 'title' | 'subtitle' | 'heading' | 'sub';
  spot?: 'name' | 'headline' | 'contact';
}
export interface Edge {
  w: LineWeight;
  ink: LineInk;
}
export interface StackNode {
  t: 'stack';
  children: Node[];
  /** Between the children. */
  gap: Space;
  /** Top, right, bottom, left. */
  pad?: [Space, Space, Space, Space];
  line?: { top?: Edge; right?: Edge; bottom?: Edge; left?: Edge };
  /** A round mark on the line at the left. */
  hasDot?: boolean;
  fill?: Fill;
  /** Never cut in two by the end of a page. */
  isWhole?: boolean;
  /** Out to the edges of the paper, at the top of it. */
  isBleed?: boolean;
  part?: string;
  kind?: string;
}
export interface ColsNode {
  t: 'cols';
  cols: { w: Width | 'fill'; node: Node }[];
  gap: Space;
  align: 'top' | 'middle' | 'bottom' | 'stretch';
  isWhole?: boolean;
}
export interface TableNode {
  t: 'table';
  widths: (Width | 'fill')[];
  head?: TextNode[];
  rows: (TextNode | StackNode)[][];
  /** Lines around every cell, or only between rows. */
  grid: 'box' | 'rows';
  pad: [Space, Space];
  headFill?: Fill;
  /** The first cell of each row is a label on this ground. */
  sideFill?: Fill;
  /** The rows after the first of a table begun just above, which stays with its heading. */
  isRest?: boolean;
  part?: string;
  kind?: string;
}
export interface BarNode {
  t: 'bar';
  /** Shares of the width, 0 to 1. */
  from: number;
  to: number;
  h: 4 | 6 | 8 | 11 | 14;
  /** How far the pale ground behind the bar runs: none, all of it, or as far as a target. */
  track: number;
  tone: 'accent' | 'mute';
}
export interface PhotoNode {
  t: 'photo';
  w: 84 | 96;
}
export type Node = TextNode | StackNode | ColsNode | TableNode | BarNode | PhotoNode;

export interface Layout {
  name: string;
  /** Top, right, bottom, left. */
  pad: [Space, Space, Space, Space];
  base: TextStyle;
  /** A coloured side that runs down every page. */
  side?: { at: 'left' | 'right'; w: Width; fill: Fill };
  /** Each starts on a new page. */
  sheets: StackNode[];
}
export const PHOTO_RATIO = 4 / 3;
