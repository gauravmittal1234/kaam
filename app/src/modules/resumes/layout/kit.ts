import {
  LEADINGS,
  nearest,
  SIZES,
  SPACES,
  type Face,
  type Ink,
  type Leading,
  type Space,
  type Weight,
  type Width,
} from './scale';
import type { ColsNode, Edge, Node, Run, StackNode, TableNode, TextNode, TextStyle } from './types';

/** How a template says what it wants: in points, before the page is made roomier or tighter. */
export interface Style {
  face?: Face;
  size?: number;
  weight?: Weight;
  isItalic?: boolean;
  ink?: Ink;
  isCaps?: boolean;
  align?: TextStyle['align'];
  leading?: number;
}
type Child = Node | null | undefined | false;
interface StackOptions extends Omit<Partial<StackNode>, 't' | 'children' | 'gap' | 'pad'> {
  gap?: number;
  pad?: [number, number, number, number];
}
/** The smallest letters on any page, bar notes a template sets smaller itself. */
const SMALLEST = 8.4;

/**
 * Makes the parts of one page. `scale` makes the whole page a little larger or tighter, so that a
 * short resume fills its page and a long one does not end three lines into the next.
 */
export function kitOf(face: Face, size: number, leading: number, scale: number) {
  const sized = (value: number) =>
    nearest(SIZES, value <= SMALLEST ? value : Math.max(SMALLEST, value * scale));
  /** Space moves more than letters do. */
  const spaced = (value: number): Space =>
    nearest(SPACES, value <= 1 ? value : value * (1 + (scale - 1) * 1.8));
  const base: TextStyle = {
    face,
    size: sized(size),
    weight: 400,
    isItalic: false,
    ink: 'ink',
    isCaps: false,
    align: 'left',
    leading: nearest(LEADINGS, leading) as Leading,
  };
  const styleOf = ({ size: own, leading: ownLeading, ...rest }: Style = {}): TextStyle => ({
    ...base,
    ...rest,
    ...(own === undefined ? {} : { size: sized(own) }),
    ...(ownLeading === undefined ? {} : { leading: nearest(LEADINGS, ownLeading) as Leading }),
  });
  const runsOf = (content: string | Run[]): Run[] =>
    (typeof content === 'string' ? [{ text: content }] : content).filter((run) => run.text !== '');

  const t = (
    content: string | Run[],
    style: Style = {},
    more: Partial<Pick<TextNode, 'mark' | 'role' | 'spot'>> & { end?: string | Run[] | null } = {},
  ): TextNode => {
    const { end, ...others } = more;
    return {
      t: 'text',
      runs: runsOf(content),
      style: styleOf(style),
      ...(end ? { end: runsOf(end) } : {}),
      ...others,
    };
  };
  const stack = (children: (Child | Child[])[], options: StackOptions = {}): StackNode => {
    const { gap = 0, pad, ...rest } = options;
    return {
      t: 'stack',
      children: children.flat().filter((child): child is Node => Boolean(child)),
      gap: spaced(gap),
      ...(pad ? { pad: pad.map(spaced) as [Space, Space, Space, Space] } : {}),
      ...rest,
    };
  };
  const cols = (
    list: ([Width | 'fill', Node] | null | false)[],
    {
      gap = 0,
      align = 'top',
      isWhole,
    }: { gap?: number; align?: ColsNode['align']; isWhole?: boolean } = {},
  ): ColsNode => ({
    t: 'cols',
    cols: list.filter((col) => Array.isArray(col)).map(([w, node]) => ({ w, node })),
    gap: spaced(gap),
    align,
    ...(isWhole ? { isWhole } : {}),
  });
  const table = (
    options: Omit<TableNode, 't' | 'pad'> & { pad?: [number, number] },
  ): TableNode => ({
    t: 'table',
    ...options,
    pad: (options.pad ?? [3, 6]).map(spaced) as [Space, Space],
  });
  return { base, scale, sized, spaced, t, stack, cols, table };
}
export type Kit = ReturnType<typeof kitOf>;

export const edge = (w: Edge['w'], ink: Edge['ink'] = 'rule'): Edge => ({ w, ink });
