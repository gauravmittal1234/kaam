import { Fragment, type ReactNode } from 'react';
import { cls } from '../layout/css';
import '../layout/layout.css';
import { BLEED_TOP } from '../layout/measure';
import type {
  ColsNode,
  Edge,
  Layout,
  Node,
  Run,
  StackNode,
  TableNode,
  TextNode,
} from '../layout/types';
import type { ResumeAccent } from '../types';

/**
 * A resume drawn as its page, at whatever width it is given. The same parts and the same points as
 * the PDF, so what is on screen is what comes out of the file. The measures are classes, because
 * the content security policy allows no inline style.
 */
const join = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

function edges(line: StackNode['line']): string {
  return SIDES.flatMap((side) => {
    const edge: Edge | undefined = line?.[side];
    return edge ? [cls(`e${side[0]}`, edge.w), cls(`c${side[0]}-`, edge.ink)] : [];
  }).join(' ');
}
const pads = (pad: readonly number[]) =>
  SIDES.map((side, index) => cls(`p${side[0]}`, pad[index] ?? 0)).join(' ');

function runs(list: Run[]): ReactNode {
  return list.map((run, index) => {
    const names = join(
      run.weight && cls('b', run.weight),
      run.isItalic === undefined ? null : run.isItalic ? 'rl-italic' : 'rl-upright',
      run.ink && cls('i', run.ink),
      run.size && cls('s', run.size),
    );
    // Links are words here: this is a picture of the page, and a press on it opens its settings.
    return names || run.spot ? (
      <span key={index} className={names || undefined} data-spot={run.spot}>
        {run.text}
      </span>
    ) : (
      <Fragment key={index}>{run.text}</Fragment>
    );
  });
}

export function Sheet({
  layout,
  accent,
  photo,
  contactNote,
}: {
  layout: Layout;
  accent: ResumeAccent;
  /** Where the picture is, for the templates that carry one. */
  photo?: string | null;
  /** Said where the contact details go while there are none. Only the review asks for it. */
  contactNote?: string;
}) {
  const { pad, side } = layout;
  const spots = new Set<string>();
  const look = (node: Node): void => {
    if (node.t === 'text' && node.spot) spots.add(node.spot);
    if (node.t === 'stack') node.children.forEach(look);
    if (node.t === 'cols') node.cols.forEach((col) => look(col.node));
    if (node.t === 'table') node.rows.flat().forEach(look);
  };
  layout.sheets.forEach(look);
  /** The note goes under the headline, or under the name where there is none. */
  const noteAfter =
    contactNote && !spots.has('contact') ? (spots.has('headline') ? 'headline' : 'name') : null;

  function words(node: TextNode): ReactNode {
    const { style } = node;
    const names = join(
      cls('f', style.face),
      cls('s', style.size),
      cls('b', style.weight),
      cls('i', style.ink),
      cls('l', style.leading),
      `rl-t${style.align}`,
      style.isItalic && 'rl-italic',
      style.isCaps && 'rl-caps',
    );
    const text =
      node.end || node.mark ? (
        <p className={join('rl-row', names)}>
          {node.mark ? (
            <span
              className={join('rl-mark', `rl-m${markSize(node.mark)}`)}
              aria-hidden={node.mark === '•' || undefined}
            >
              {node.mark}
            </span>
          ) : null}
          <span className="rl-grow" data-spot={node.spot}>
            {runs(node.runs)}
          </span>
          {node.end ? <span className="rl-end">{runs(node.end)}</span> : null}
        </p>
      ) : (
        <p className={join('rl-text', names)} data-spot={node.spot}>
          {runs(node.runs)}
        </p>
      );
    if (!node.spot || node.spot !== noteAfter) return text;
    return (
      <>
        {text}
        <p className={join('rl-text', names, 'rl-s10', 'rl-b400')} data-spot="contact" data-note="">
          {contactNote}
        </p>
      </>
    );
  }
  const stack = (node: StackNode, extra?: string) => (
    <div
      className={join(
        'rl-stack',
        node.gap > 0 && cls('gap', node.gap),
        node.pad && pads(node.pad),
        node.line && edges(node.line),
        node.fill && cls('g', node.fill),
        node.isBleed && join(cls('mt', pad[0]), cls('mr', pad[1]), cls('ml', pad[3])),
        extra,
      )}
      data-part={node.part}
      data-kind={node.kind}
      data-dark={node.fill === 'accent' || node.fill === 'ink' || undefined}
    >
      {node.hasDot ? <span className="rl-dot" aria-hidden="true" /> : null}
      {node.children.map((child, index) => (
        <Fragment key={index}>{draw(child)}</Fragment>
      ))}
    </div>
  );
  const isSideDark = side?.fill === 'accent' || side?.fill === 'ink';
  const cols = (node: ColsNode) => (
    <div className={join('rl-cols', cls('', node.align), cls('gap', node.gap))}>
      {node.cols.map((col, index) => (
        <div
          key={index}
          className={cls('w', col.w)}
          // This column stands on the painted side.
          data-dark={
            (isSideDark &&
              col.w === side?.w &&
              index === (side.at === 'left' ? 0 : node.cols.length - 1)) ||
            undefined
          }
        >
          {draw(col.node)}
        </div>
      ))}
    </div>
  );
  function table(node: TableNode): ReactNode {
    const [y, x] = node.pad;
    const row = (cells: Node[], at: number, isHead = false) => (
      <div key={at} className={join('rl-tr', isHead && node.headFill && cls('g', node.headFill))}>
        {cells.map((cell, index) => (
          <div
            key={index}
            className={join(
              cls('w', node.widths[index] ?? 'fill'),
              pads([y, x, y, x]),
              !isHead && index === 0 && node.sideFill && cls('g', node.sideFill),
            )}
          >
            {draw(cell)}
          </div>
        ))}
      </div>
    );
    return (
      <div
        className={join(node.grid === 'box' ? 'rl-box' : 'rl-rows', node.isRest && 'rl-rest')}
        data-part={node.part}
        data-kind={node.kind}
      >
        {node.head ? row(node.head, -1, true) : null}
        {node.rows.map((cells, index) => row(cells, index))}
      </div>
    );
  }
  function draw(node: Node): ReactNode {
    switch (node.t) {
      case 'text':
        return words(node);
      case 'stack':
        return stack(node);
      case 'cols':
        return cols(node);
      case 'table':
        return table(node);
      case 'bar': {
        const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
        return (
          <svg className="rl-bar" viewBox={`0 0 100 ${node.h / 2}`} preserveAspectRatio="none">
            {node.track > 0 ? (
              <rect width={percent(node.track)} height="100%" fill="#dfe2ea" />
            ) : null}
            <rect
              x={percent(node.from)}
              width={percent(node.to - node.from)}
              height="100%"
              fill={node.tone === 'accent' ? 'var(--accent)' : '#8a90a3'}
            />
          </svg>
        );
      }
      case 'photo':
        return photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the person's own, from our route
          <img className={join('rl-photo', cls('w', node.w))} src={photo} alt="" />
        ) : null;
    }
  }

  return (
    <div className="rl">
      {layout.sheets.map((sheet, index) => (
        <div
          key={index}
          className={join(
            'rl-sheet',
            cls('a', accent),
            pads([pad[0] || (startsAtEdge(sheet) ? 0 : BLEED_TOP), pad[1], pad[2], pad[3]]),
          )}
        >
          {side ? (
            <div
              aria-hidden="true"
              data-dark={isSideDark || undefined}
              className={join('rl-side', `rl-${side.at}`, cls('w', side.w), cls('g', side.fill))}
            />
          ) : null}
          {stack(sheet)}
        </div>
      ))}
    </div>
  );
}
const startsAtEdge = (sheet: StackNode) =>
  sheet.children.some((child) => child.t === 'stack' && child.isBleed);
/** The room `markWidth` gives it in the file, in ems. */
const markSize = (mark: string) => (mark.length > 2 ? 3 : mark === '•' ? 1 : 2);
