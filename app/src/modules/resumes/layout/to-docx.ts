import { writeZip } from '@/lib/zip';
import { ACCENT_HEX, type ResumeAccent } from '../types';
import { BLEED_TOP, columnWidths } from './measure';
import { FILLS, INKS, LINE_INKS, A4, type Face, type Fill, type Ink, type LineInk } from './scale';
import {
  PHOTO_RATIO,
  type ColsNode,
  type Edge,
  type Layout,
  type Node,
  type Run,
  type StackNode,
  type TableNode,
  type TextNode,
  type TextStyle,
} from './types';

/**
 * A page of parts as a Word file that is easy to change: real headings and paragraphs, tabs for
 * the dates, tables where the page has columns. The same input always gives the same bytes.
 */
const xml = (text: string) =>
  text
    // What XML 1.0 cannot hold at all, lone surrogates included.
    .replace(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,
      '',
    )
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';
/** Letters nearly every computer with Word has, nearest to the ones in the PDF. */
const LETTERS: Record<Face, string> = {
  sans: 'Calibri',
  serif: 'Cambria',
  times: 'Times New Roman',
  book: 'Georgia',
  office: 'Calibri',
  round: 'Trebuchet MS',
};
/** Word's letters are not as wide or as tall as ours at the same size. */
const LETTER_SCALE: Record<Face, number> = {
  sans: 1.06,
  serif: 1,
  times: 1,
  book: 0.92,
  office: 1,
  round: 0.96,
};
/** Twentieths of a point. */
const tw = (points: number) => Math.round(points * 20);
const STYLE: Partial<Record<NonNullable<TextNode['role']>, string>> = {
  title: 'Title',
  subtitle: 'Subtitle',
  heading: 'Heading1',
  sub: 'Heading2',
};

interface Box {
  width: number;
  /** Space to leave above and below the next paragraph, and what stands at its sides. */
  before: number;
  after: number;
  left: number;
  right: number;
  line?: StackNode['line'];
  isKept: boolean;
}

export function toDocx(
  layout: Layout,
  look: { accent: ResumeAccent; photo?: Uint8Array | null },
): Buffer {
  const accent = ACCENT_HEX[look.accent].slice(1).toUpperCase();
  const wash = [0, 2, 4]
    .map((at) => Math.round(255 - (255 - parseInt(accent.slice(at, at + 2), 16)) * 0.09))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const inkOf = (ink: Ink) => (ink === 'accent' ? accent : INKS[ink].slice(1).toUpperCase());
  const fillOf = (fill: Fill) =>
    fill === 'accent' ? accent : fill === 'wash' ? wash : FILLS[fill].slice(1).toUpperCase();
  const lineOf = (ink: LineInk) =>
    ink === 'accent' ? accent : LINE_INKS[ink].slice(1).toUpperCase();
  const border = (name: string, edge: Edge | undefined, space = 0) =>
    edge
      ? `<w:${name} w:val="single" w:sz="${Math.max(2, Math.round(edge.w * 8))}" w:space="${Math.min(31, Math.round(space))}" w:color="${lineOf(edge.ink)}"/>`
      : '';

  const links: string[] = [];
  let hasPhoto = false;
  const [padTop, padRight, padBottom, padLeft] = layout.pad;
  const top = padTop || BLEED_TOP;

  const run = (one: Run, style: TextStyle) => {
    const weight = one.weight ?? style.weight;
    const isItalic = one.isItalic ?? style.isItalic;
    const half = Math.round((one.size ?? style.size) * LETTER_SCALE[style.face] * 2);
    const letters = LETTERS[style.face];
    const props = [
      `<w:rFonts w:ascii="${letters}" w:hAnsi="${letters}" w:eastAsia="${letters}"/>`,
      weight >= 600 ? '<w:b/><w:bCs/>' : '<w:b w:val="0"/><w:bCs w:val="0"/>',
      isItalic ? '<w:i/><w:iCs/>' : '',
      style.isCaps ? '<w:caps/>' : '',
      `<w:color w:val="${inkOf(one.ink ?? style.ink)}"/><w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`,
    ].join('');
    const body = `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${xml(one.text)}</w:t></w:r>`;
    if (!one.href) return body;
    links.push(one.href);
    return `<w:hyperlink r:id="link${links.length}">${body}</w:hyperlink>`;
  };

  function paragraph(node: TextNode, box: Box): string {
    const { style, role, mark } = node;
    const hang = mark ? (mark.length > 2 ? 22 : mark === '•' ? 11 : 17) : 0;
    const borders = box.line
      ? border('top', box.line.top, 2) +
        border('left', box.line.left, Math.max(0, box.left - 1)) +
        border('bottom', box.line.bottom, 2)
      : '';
    const tabs = [
      hang ? `<w:tab w:val="left" w:pos="${tw(box.left + hang)}"/>` : '',
      node.end ? `<w:tab w:val="right" w:pos="${tw(box.width - box.right)}"/>` : '',
    ].join('');
    const props = [
      role && STYLE[role] ? `<w:pStyle w:val="${STYLE[role]}"/>` : '',
      box.isKept || role === 'heading' ? '<w:keepNext/>' : '',
      '<w:keepLines/>',
      borders ? `<w:pBdr>${borders}</w:pBdr>` : '',
      tabs ? `<w:tabs>${tabs}</w:tabs>` : '',
      `<w:spacing w:before="${tw(box.before)}" w:after="${tw(box.after)}" w:line="${Math.round(240 * Math.max(0.95, style.leading * 0.83))}" w:lineRule="auto"/>`,
      `<w:ind w:left="${tw(box.left + hang)}" w:right="${tw(node.end ? 0 : box.right)}"${hang ? ` w:hanging="${tw(hang)}"` : ''}/>`,
      style.align === 'left'
        ? ''
        : `<w:jc w:val="${style.align === 'centre' ? 'center' : 'right'}"/>`,
    ].join('');
    const tab = '<w:r><w:tab/></w:r>';
    return `<w:p><w:pPr>${props}</w:pPr>${mark ? run({ text: mark }, style) + tab : ''}${node.runs
      .map((one) => run(one, style))
      .join('')}${node.end ? tab + node.end.map((one) => run(one, style)).join('') : ''}</w:p>`;
  }
  /** Word asks for a paragraph after every table, so this one is as small as it can be. */
  const gap = (points = 1, isKept = false) =>
    `<w:p><w:pPr>${isKept ? '<w:keepNext/>' : ''}<w:spacing w:before="0" w:after="0" w:line="${Math.max(20, tw(points))}" w:lineRule="exact"/></w:pPr></w:p>`;

  const cell = (body: string, width: number, props: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="${tw(width)}" w:type="dxa"/>${props}</w:tcPr>${body}${body.endsWith('</w:p>') ? '' : gap()}</w:tc>`;
  const tableOf = (widths: number[], rows: string[], indent: number, props = '') =>
    `<w:tbl><w:tblPr><w:tblW w:w="${tw(widths.reduce((sum, width) => sum + width, 0))}" w:type="dxa"/><w:tblInd w:w="${tw(indent)}" w:type="dxa"/>${props}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths
      .map((width) => `<w:gridCol w:w="${tw(width)}"/>`)
      .join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
  const margins = (t: number, r: number, b: number, l: number) =>
    `<w:tcMar><w:top w:w="${tw(t)}" w:type="dxa"/><w:left w:w="${tw(l)}" w:type="dxa"/><w:bottom w:w="${tw(b)}" w:type="dxa"/><w:right w:w="${tw(r)}" w:type="dxa"/></w:tcMar>`;
  const shade = (fill?: Fill) =>
    fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fillOf(fill)}"/>` : '';

  const plain = (box: Pick<Box, 'width'>): Box => ({
    width: box.width,
    before: 0,
    after: 0,
    left: 0,
    right: 0,
    isKept: false,
  });
  const isShort = (node: StackNode) =>
    node.children.length === 1 && node.children[0]?.t === 'text' && !node.isBleed && !node.hasDot;

  function stack(node: StackNode, box: Box): string {
    const [t, r, b, l] = node.pad ?? [0, 0, 0, 0];
    const isDressed = Boolean(node.fill || node.line);
    if (node.line && !node.fill && isShort(node)) {
      // A heading with its rule is one paragraph.
      return paragraph(node.children[0] as TextNode, {
        ...box,
        left: box.left + l,
        right: box.right + r,
        line: node.line,
        isKept: box.isKept || node.isWhole === true,
      });
    }
    if (isDressed) {
      const bleed = node.isBleed ? padLeft + padRight : 0;
      const width = box.width - box.left - box.right + bleed;
      const lines = node.line
        ? `<w:tcBorders>${border('top', node.line.top)}${border('left', node.line.left)}${border('bottom', node.line.bottom)}</w:tcBorders>`
        : '';
      const inner = children(node, plain({ width: width - l - r }));
      const row = `<w:tr>${node.isWhole ? '<w:trPr><w:cantSplit/></w:trPr>' : ''}${cell(inner, width, `${lines}${shade(node.fill)}${margins(t, r, b, l)}`)}</w:tr>`;
      return (
        (box.before > 1 ? gap(box.before) : '') +
        tableOf([width], [row], box.left - (node.isBleed ? padLeft : 0)) +
        gap()
      );
    }
    return children(node, {
      ...box,
      before: box.before + t,
      left: box.left + l,
      right: box.right + r,
    });
  }
  function children(node: StackNode, box: Box): string {
    return node.children
      .map((child, index) =>
        any(child, {
          ...box,
          before: index === 0 ? box.before : node.gap,
          isKept: box.isKept || (node.isWhole === true && index < node.children.length - 1),
        }),
      )
      .join('');
  }
  function cols(node: ColsNode, box: Box): string {
    const width = box.width - box.left - box.right;
    const widths = columnWidths(
      node.cols.map((col) => col.w),
      width,
      node.gap,
    );
    // The space between two columns belongs to the one on the left.
    const wide = widths.map((one, index) => one + (index < widths.length - 1 ? node.gap : 0));
    const align = { top: '', stretch: '', middle: 'center', bottom: 'bottom' }[node.align];
    const row = `<w:tr>${node.isWhole ? '<w:trPr><w:cantSplit/></w:trPr>' : ''}${node.cols
      .map((col, index) => {
        const own = widths[index] ?? 0;
        // A line down the side of a column is the side of its cell, as tall as the row.
        const inner = col.node;
        const isSide =
          inner.t === 'stack' &&
          inner.line?.left &&
          !inner.line.top &&
          !inner.line.bottom &&
          !inner.fill;
        const [t, r, b, l] = (isSide && inner.pad) || [0, 0, 0, 0];
        const body = isSide
          ? children(inner, plain({ width: own - l - r }))
          : any(inner, plain({ width: own }));
        // A table whose first words keep with the next is moved whole, however long it is.
        const free = node.isWhole
          ? body
          : body.replace(/<w:keepNext\/>/, '<w:keepNext w:val="0"/>');
        return cell(
          free || gap(),
          wide[index] ?? 0,
          `${isSide ? `<w:tcBorders>${border('left', inner.line?.left)}</w:tcBorders>` : ''}${margins(t, r + (wide[index] ?? 0) - own, b, l)}${align ? `<w:vAlign w:val="${align}"/>` : ''}`,
        );
      })
      .join('')}</w:tr>`;
    return (
      (box.before > 1 ? gap(box.before, box.isKept) : '') + tableOf(wide, [row], box.left) + gap()
    );
  }
  function table(node: TableNode, box: Box): string {
    const widths = columnWidths(node.widths, box.width - box.left - box.right);
    const line = (name: string) =>
      `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="${LINE_INKS.rule.slice(1).toUpperCase()}"/>`;
    const borders =
      node.grid === 'box'
        ? ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')
        : ['bottom', 'insideH'].map(line).join('');
    const [y, x] = node.pad;
    const row = (cells: Node[], isHead: boolean) =>
      `<w:tr><w:trPr><w:cantSplit/>${isHead ? '<w:tblHeader/>' : ''}</w:trPr>${cells
        .map((one, index) => {
          const own = widths[index] ?? 0;
          const left = node.grid === 'rows' && index === 0 ? 0 : x;
          const fill = isHead ? node.headFill : index === 0 ? node.sideFill : undefined;
          return cell(
            any(one, plain({ width: own - left - x })),
            own,
            `${shade(fill)}${margins(y, x, y, left)}`,
          );
        })
        .join('')}</w:tr>`;
    return (
      // The rows after the first of one table follow it with nothing between, so Word joins them.
      (node.isRest ? '' : gap(Math.max(1, box.before), true)) +
      tableOf(
        widths,
        [
          ...(node.head ? [row(node.head, true)] : []),
          ...node.rows.map((cells) => row(cells, false)),
        ],
        box.left,
        `<w:tblBorders>${borders}</w:tblBorders>`,
      )
    );
  }
  function any(node: Node, box: Box): string {
    switch (node.t) {
      case 'text':
        return paragraph(node, box);
      case 'stack':
        return stack(node, box);
      case 'cols':
        return cols(node, box);
      case 'table':
        return table(node, box);
      case 'bar': {
        const width = box.width - box.left - box.right;
        const end = Math.max(node.to, node.track);
        const pieces = [
          { share: node.from, fill: node.track > 0 ? FILLS.track.slice(1) : '' },
          { share: node.to - node.from, fill: node.tone === 'accent' ? accent : '8A90A3' },
          { share: end - node.to, fill: FILLS.track.slice(1) },
          { share: 1 - end, fill: '' },
        ].filter((piece) => piece.share > 0.004);
        const row = `<w:tr><w:trPr><w:trHeight w:val="${tw(node.h)}" w:hRule="exact"/></w:trPr>${pieces
          .map(({ share, fill }) =>
            cell(
              gap(),
              width * share,
              fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill.toUpperCase()}"/>` : '',
            ),
          )
          .join('')}</w:tr>`;
        return (
          (box.before > 0 ? gap(box.before) : '') +
          tableOf(
            pieces.map((piece) => width * piece.share),
            [row],
            box.left,
          ) +
          gap()
        );
      }
      case 'photo': {
        if (!look.photo) return '';
        hasPhoto = true;
        const [cx, cy] = [node.w * 12700, node.w * PHOTO_RATIO * 12700].map(Math.round);
        return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Photo" descr="Photo"/><a:graphic><a:graphicData uri="${DRAWING}/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="photo.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="photo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      }
    }
  }

  /** The coloured side of a page is the ground of its cell: Word has no other that can be typed in. */
  function sheet(node: StackNode): string {
    const width = A4.width - padLeft - padRight;
    const { side } = layout;
    const [first] = node.children;
    if (!side || first?.t !== 'cols') return children(node, plain({ width }));
    const widths = columnWidths(
      first.cols.map((col) => col.w),
      width,
      first.gap,
    );
    const row = `<w:tr><w:trPr><w:trHeight w:val="${tw(A4.height - 14)}" w:hRule="atLeast"/></w:trPr>${first.cols
      .map((col, index) => {
        const own = widths[index] ?? 0;
        const isSide = (side.at === 'left' ? 0 : first.cols.length - 1) === index;
        const inner = col.node;
        const [, r, , l] = (inner.t === 'stack' && inner.pad) || [0, 0, 0, 0];
        const body =
          inner.t === 'stack'
            ? children(inner, plain({ width: own - l - r }))
            : any(inner, plain({ width: own }));
        return cell(
          body,
          own,
          `${isSide ? shade(side.fill) : ''}${margins(padTop, r, padBottom, l)}`,
        );
      })
      .join('')}</w:tr>`;
    return tableOf(widths, [row], 0) + gap();
  }

  const isFullPage = layout.side !== undefined;
  const hasBleed =
    layout.sheets[0]?.children.some((one) => one.t === 'stack' && one.isBleed) === true;
  const page = `${hasBleed ? '<w:headerReference w:type="default" r:id="later"/><w:headerReference w:type="first" r:id="first"/>' : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${isFullPage ? 0 : tw(hasBleed ? 0 : top)}" w:right="${tw(padRight)}" w:bottom="${isFullPage ? 0 : tw(padBottom)}" w:left="${tw(padLeft)}" w:header="0" w:footer="0" w:gutter="0"/>${hasBleed ? '<w:titlePg/>' : ''}`;
  const body = layout.sheets
    .map((node, index) =>
      index < layout.sheets.length - 1
        ? `${sheet(node)}<w:p><w:pPr><w:sectPr>${page}</w:sectPr></w:pPr></w:p>`
        : sheet(node),
    )
    .join('');

  const base = layout.base;
  const style = (id: string, name: string, props = '') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>${props}</w:pPr></w:style>`;
  const half = Math.round(base.size * LETTER_SCALE[base.face] * 2);
  const styles = `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${LETTERS[base.face]}" w:hAnsi="${LETTERS[base.face]}" w:eastAsia="${LETTERS[base.face]}" w:cs="Nirmala UI"/><w:color w:val="1F2433"/><w:sz w:val="${half}"/><w:szCs w:val="${half}"/><w:lang w:val="en-IN" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title')}${style('Subtitle', 'Subtitle')}${style('Heading1', 'heading 1', '<w:keepNext/><w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', '<w:keepNext/><w:outlineLvl w:val="1"/>')}</w:styles>`;
  const main = `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${DRAWING}/wordprocessingDrawing" xmlns:a="${DRAWING}/main" xmlns:pic="${DRAWING}/picture"><w:body>${body}<w:sectPr>${page}</w:sectPr></w:body></w:document>`;
  const relation = (id: string, type: string, target: string, external = false) =>
    `<Relationship Id="${id}" Type="${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`;
  const relations = (items: string[]) =>
    `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${items.join('')}</Relationships>`;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const name = xml(layout.name);

  return writeZip([
    {
      name: '[Content_Types].xml',
      content: `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${DOCX}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${DOCX}.styles+xml"/>${hasBleed ? ['header1', 'header2'].map((part) => `<Override PartName="/word/${part}.xml" ContentType="${DOCX}.header+xml"/>`).join('') : ''}<Override PartName="/word/settings.xml" ContentType="${DOCX}.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      content: relations([
        relation('rId1', `${R}/officeDocument`, 'word/document.xml'),
        relation('rId2', `${PACKAGE}/relationships/metadata/core-properties`, 'docProps/core.xml'),
      ]),
    },
    {
      name: 'docProps/core.xml',
      content: `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${name} - Resume</dc:title><dc:creator>${name}</dc:creator></cp:coreProperties>`,
    },
    { name: 'word/document.xml', content: main },
    { name: 'word/styles.xml', content: styles },
    {
      // As Word of 2013 and after lays a table out: its edge at the margin, not its words.
      name: 'word/settings.xml',
      content: `${HEAD}<w:settings xmlns:w="${W}"><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      content: relations([
        relation('styles', `${R}/styles`, 'styles.xml'),
        relation('settings', `${R}/settings`, 'settings.xml'),
        ...(hasBleed
          ? [
              relation('later', `${R}/header`, 'header1.xml'),
              relation('first', `${R}/header`, 'header2.xml'),
            ]
          : []),
        ...(hasPhoto ? [relation('photo', `${R}/image`, 'media/photo.jpg')] : []),
        ...links.map((href, index) => relation(`link${index + 1}`, `${R}/hyperlink`, href, true)),
      ]),
    },
    ...(hasBleed
      ? [
          {
            // The first page begins at the edge of the paper. This holds the later ones down.
            name: 'word/header1.xml',
            content: `${HEAD}<w:hdr xmlns:w="${W}">${gap(BLEED_TOP)}</w:hdr>`,
          },
          {
            name: 'word/header2.xml',
            content: `${HEAD}<w:hdr xmlns:w="${W}">${gap()}</w:hdr>`,
          },
        ]
      : []),
    ...(hasPhoto && look.photo
      ? [{ name: 'word/media/photo.jpg', content: Buffer.from(look.photo) }]
      : []),
  ]);
}
