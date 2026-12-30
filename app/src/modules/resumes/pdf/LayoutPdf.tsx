import { Document, Image, Link, Page, Text, View } from '@react-pdf/renderer';
import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { BLEED_TOP, columnWidths, heightOf, markWidth } from '../layout/measure';
import {
  A4,
  FILLS,
  INKS,
  LINE_INKS,
  type Face,
  type Fill,
  type Ink,
  type LineInk,
} from '../layout/scale';
import {
  PHOTO_RATIO,
  type Edge,
  type Layout,
  type Node,
  type Run,
  type StackNode,
  type TableNode,
  type TextNode,
} from '../layout/types';
import { ACCENT_HEX, type ResumeAccent } from '../types';
import { FACE_FONTS, NO_DATE, printable } from './fonts';

/**
 * A page of parts as a PDF. Everything is real text in reading order, so a machine that reads
 * resumes gets the same words a person sees. What must stay together is never cut in two.
 */
type Style = Exclude<ComponentProps<typeof View>['style'], undefined | unknown[]>;

/** The accent let down with white: a ground that dark letters can stand on. */
export function washOf(hex: string): string {
  const part = (at: number) =>
    Math.round(255 - (255 - parseInt(hex.slice(at, at + 2), 16)) * 0.09)
      .toString(16)
      .padStart(2, '0');
  return `#${part(1)}${part(3)}${part(5)}`;
}

/** Under this a row of columns moves to the next page as one: the library folds a row cut near its top. */
const SHORT_ROW = 300;
const isWhole = (node: Node, width: number): boolean => {
  if (node.t !== 'stack' && node.t !== 'cols') return false;
  if (node.isWhole) return true;
  const hasCols = node.t === 'cols' || node.children.some((child) => child.t === 'cols');
  return hasCols && heightOf(node, width) < SHORT_ROW;
};

/**
 * The children of a stack with the space before each. A stack that only groups is taken apart: the
 * PDF library runs a block off the paper when it is the first thing in a group that must move.
 */
function flat(node: StackNode): { node: Node; gap: number }[] {
  return node.children.flatMap((child, index) => {
    const before = index > 0 ? node.gap : 0;
    const isGroup =
      child.t === 'stack' &&
      !(child.isWhole || child.pad || child.line || child.fill || child.isBleed || child.hasDot);
    if (!isGroup) return [{ node: child, gap: before }];
    return flat(child).map((one, at) => (at === 0 ? { ...one, gap: before + one.gap } : one));
  });
}

function painter(accent: string, photo: Uint8Array | null) {
  const inkOf = (ink: Ink) => (ink === 'accent' ? accent : INKS[ink]);
  const fillOf = (fill: Fill) =>
    fill === 'accent' ? accent : fill === 'wash' ? washOf(accent) : FILLS[fill];
  const lineOf = (ink: LineInk) => (ink === 'accent' ? accent : LINE_INKS[ink]);
  const fonts = (face: Face) => FACE_FONTS[face];

  const runs = (list: Run[], ink: Ink) =>
    list.map((run, index) => {
      const style = {
        ...(run.weight ? { fontWeight: run.weight } : {}),
        ...(run.isItalic === undefined
          ? {}
          : { fontStyle: run.isItalic ? ('italic' as const) : ('normal' as const) }),
        ...(run.ink ? { color: inkOf(run.ink) } : {}),
        ...(run.size ? { fontSize: run.size } : {}),
      };
      return run.href ? (
        <Link
          key={index}
          src={run.href}
          style={{ textDecoration: 'none', color: inkOf(ink), ...style }}
        >
          {printable(run.text)}
        </Link>
      ) : (
        <Text key={index} style={style}>
          {printable(run.text)}
        </Text>
      );
    });

  function words(node: TextNode, key?: number): ReactNode {
    const { style } = node;
    const css = {
      fontFamily: fonts(style.face),
      fontSize: style.size,
      fontWeight: style.weight,
      fontStyle: style.isItalic ? ('italic' as const) : ('normal' as const),
      color: inkOf(style.ink),
      lineHeight: style.leading,
      textAlign: style.align === 'centre' ? ('center' as const) : style.align,
      ...(style.isCaps ? { textTransform: 'uppercase' as const } : {}),
    };
    if (!node.end && !node.mark) {
      return (
        <Text key={key} style={css} orphans={2} widows={2}>
          {runs(node.runs, style.ink)}
        </Text>
      );
    }
    return (
      <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', flexShrink: 0 }}>
        {node.mark ? (
          <Text style={{ ...css, width: markWidth(node.mark, style.size), flexShrink: 0 }}>
            {node.mark}
          </Text>
        ) : null}
        <Text style={{ ...css, flexGrow: 1, flexShrink: 1, flexBasis: 0 }} orphans={2} widows={2}>
          {runs(node.runs, style.ink)}
        </Text>
        {node.end ? (
          <Text style={{ ...css, flexShrink: 0, marginLeft: 10, textAlign: 'right' }}>
            {runs(node.end, style.ink)}
          </Text>
        ) : null}
      </View>
    );
  }
  const border = (side: 'Top' | 'Right' | 'Bottom' | 'Left', edge?: Edge) =>
    edge
      ? {
          [`border${side}Width`]: edge.w,
          [`border${side}Color`]: lineOf(edge.ink),
          [`border${side}Style`]: 'solid',
        }
      : {};

  function stack(node: StackNode, page: Layout['pad'], width: number, key?: number): ReactNode {
    const [top, right, bottom, left] = node.pad ?? [0, 0, 0, 0];
    const style: Style = {
      flexShrink: 0,
      paddingTop: top,
      paddingRight: right,
      paddingBottom: bottom,
      paddingLeft: left,
      ...border('Top', node.line?.top),
      ...border('Right', node.line?.right),
      ...border('Bottom', node.line?.bottom),
      ...border('Left', node.line?.left),
      ...(node.fill ? { backgroundColor: fillOf(node.fill) } : {}),
      ...(node.isBleed
        ? { marginTop: -(page[0] || BLEED_TOP), marginRight: -page[1], marginLeft: -page[3] }
        : {}),
    };
    const inner =
      width + (node.isBleed ? page[1] + page[3] : 0) - left - right - (node.line?.left?.w ?? 0);
    return (
      <View key={key} style={style} wrap={!isWhole(node, width)}>
        {node.hasDot ? (
          <View
            style={{
              position: 'absolute',
              left: -4.75,
              top: 4,
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: accent,
            }}
          />
        ) : null}
        {flat(node).map(({ node: child, gap }, index) =>
          gap > 0 ? (
            <View
              key={index}
              style={{ marginTop: gap, flexShrink: 0 }}
              wrap={!isWhole(child, inner)}
            >
              {draw(child, page, inner)}
            </View>
          ) : (
            draw(child, page, inner, index)
          ),
        )}
      </View>
    );
  }
  function table(node: TableNode, page: Layout['pad'], width: number, key?: number): ReactNode {
    const widths = columnWidths(node.widths, width);
    const isBox = node.grid === 'box';
    const line = `0.5pt solid ${LINE_INKS.rule}`;
    const row = (cells: Node[], at: number, isHead = false) => {
      const tall = Math.max(
        ...cells.map((cell, index) => heightOf(cell, (widths[index] ?? 0) - node.pad[1] * 2)),
      );
      return (
        <View
          key={at}
          wrap={tall > 430}
          style={{
            flexDirection: 'row',
            flexShrink: 0,
            borderBottom: line,
            ...(isHead && node.headFill ? { backgroundColor: fillOf(node.headFill) } : {}),
          }}
        >
          {cells.map((cell, index) => (
            <View
              key={index}
              style={{
                width: widths[index],
                paddingVertical: node.pad[0],
                paddingHorizontal: node.pad[1],
                ...(isBox ? { borderRight: line } : {}),
                ...(!isBox && index === 0 ? { paddingLeft: 0 } : {}),
                ...(!isHead && index === 0 && node.sideFill
                  ? { backgroundColor: fillOf(node.sideFill) }
                  : {}),
              }}
            >
              {draw(cell, page, (widths[index] ?? 0) - node.pad[1] * 2)}
            </View>
          ))}
        </View>
      );
    };
    return (
      <View
        key={key}
        style={{
          flexShrink: 0,
          ...(isBox ? { borderLeft: line } : {}),
          ...(isBox && !node.isRest ? { borderTop: line } : {}),
        }}
      >
        {node.head ? row(node.head, -1, true) : null}
        {node.rows.map((cells, index) => row(cells, index))}
      </View>
    );
  }

  function draw(node: Node, page: Layout['pad'], width: number, key?: number): ReactNode {
    switch (node.t) {
      case 'text':
        return words(node, key);
      case 'stack':
        return stack(node, page, width, key);
      case 'cols': {
        const widths = columnWidths(
          node.cols.map((col) => col.w),
          width,
          node.gap,
        );
        const align = {
          top: 'flex-start',
          middle: 'center',
          bottom: 'flex-end',
          stretch: 'stretch',
        } as const;
        return (
          <View
            key={key}
            wrap={!isWhole(node, width)}
            style={{ flexDirection: 'row', alignItems: align[node.align], flexShrink: 0 }}
          >
            {node.cols.map((col, index) => {
              const wide = widths[index] ?? 0;
              const isLast = index === node.cols.length - 1;
              // A column that ends before its neighbour is not drawn on the next page. What holds
              // its place there is repeated on every page, so the neighbour stays where it was.
              return (
                <Fragment key={index}>
                  {isLast ? null : (
                    <View fixed style={{ width: wide + node.gap, height: 0, flexShrink: 0 }} />
                  )}
                  <View
                    style={{
                      width: wide,
                      flexShrink: 0,
                      ...(isLast ? {} : { marginLeft: -(wide + node.gap), marginRight: node.gap }),
                    }}
                  >
                    {draw(col.node, page, wide)}
                  </View>
                </Fragment>
              );
            })}
          </View>
        );
      }
      case 'table':
        return table(node, page, width, key);
      case 'bar':
        return (
          <View key={key} style={{ height: node.h, flexDirection: 'row' }}>
            {node.track > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  height: node.h,
                  width: `${(node.track * 100).toFixed(2)}%`,
                  backgroundColor: FILLS.track,
                }}
              />
            ) : null}
            <View style={{ width: `${(node.from * 100).toFixed(2)}%` }} />
            <View
              style={{
                width: `${((node.to - node.from) * 100).toFixed(2)}%`,
                backgroundColor: node.tone === 'accent' ? accent : '#8a90a3',
              }}
            />
          </View>
        );
      case 'photo':
        return photo ? (
          // A picture in a PDF, not on a page: this component has no alt text to give.
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image
            key={key}
            src={{ data: Buffer.from(photo), format: 'jpg' }}
            style={{ width: node.w, height: node.w * PHOTO_RATIO, objectFit: 'cover' }}
          />
        ) : null;
    }
  }
  return { draw, stack, fillOf };
}

export interface LayoutLook {
  accent: ResumeAccent;
  /** A JPEG, for the templates that carry a picture. */
  photo?: Uint8Array | null;
}

export function LayoutPdf({ layout, look }: { layout: Layout; look: LayoutLook }) {
  const [top, right, bottom, left] = layout.pad;
  const { draw, fillOf } = painter(ACCENT_HEX[look.accent], look.photo ?? null);
  const width = A4.width - left - right;
  const { side } = layout;
  return (
    <Document
      title={`${printable(layout.name)} - Resume`}
      author={printable(layout.name)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      {layout.sheets.map((sheet, index) => (
        <Page
          key={index}
          size="A4"
          style={{
            paddingTop: top || BLEED_TOP,
            paddingRight: right,
            paddingBottom: bottom,
            paddingLeft: left,
            fontFamily: FACE_FONTS[layout.base.face],
            fontSize: layout.base.size,
          }}
        >
          {side ? (
            <View
              fixed
              style={{
                position: 'absolute',
                top: 0,
                height: A4.height,
                width: side.w,
                [side.at]: 0,
                backgroundColor: fillOf(side.fill),
              }}
            />
          ) : null}
          {flat(sheet).map(({ node: child, gap }, at) => (
            <View key={at} style={{ flexShrink: 0, marginTop: gap }} wrap={!isWhole(child, width)}>
              {draw(child, layout.pad, width)}
            </View>
          ))}
          <Text
            fixed
            style={{
              position: 'absolute',
              // From the top: text worked out per page is not drawn when set from the bottom.
              top: 820,
              left: side ? side.w : left,
              right: right || 36,
              fontFamily: FACE_FONTS.sans,
              fontSize: 7.5,
              lineHeight: 1,
              color: INKS.mute,
              textAlign: 'right',
            }}
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? `${printable(layout.name)}, page ${pageNumber} of ${totalPages}` : ''
            }
          />
        </Page>
      ))}
    </Document>
  );
}
