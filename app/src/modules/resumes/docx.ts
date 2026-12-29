import { writeZip } from '@/lib/zip';
import { ACCENT_HEX, type ResumeDocument, type ResumeFormat, type ResumeLook } from './types';

/**
 * A resume as a Word file: real headings, real bullets, dates on a right tab, one column. The
 * formats differ here in order, size and colour, not in columns, so that the file is easy to
 * change in Word and easy for a machine to read. The same input always gives the same bytes.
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
/** Half-points, where it is not 44. */
const NAME_SIZE: Partial<Record<ResumeFormat, number>> = {
  compact: 34,
  engineer: 38,
  impact: 52,
  leader: 56,
  statement: 68,
};
/** Twentieths of a point: A4. */
const PAGE = { width: 11906, height: 16838 };

interface Run {
  text: string;
  /** Left out: as its paragraph is. */
  bold?: boolean;
  colour?: string;
  link?: string;
}

export function toDocx(
  document: ResumeDocument,
  look: ResumeLook,
  /** What the file is, for its title. */
  what = 'Resume',
): Buffer {
  const accent = ACCENT_HEX[look.accent].slice(1);
  const small = look.format === 'compact' || look.format === 'engineer';
  const isSerif = look.format === 'consulting' || look.format === 'leader';
  const isCentred = look.format === 'consulting';
  const margin = small ? 720 : 1000;
  const textWidth = PAGE.width - margin * 2;
  /** Half-points. */
  const size = small ? 18 : 21;
  const links: string[] = [];

  const run = ({ text, bold, colour, link }: Run) => {
    const style = `${bold === undefined ? '' : bold ? '<w:b/><w:bCs/>' : '<w:b w:val="0"/><w:bCs w:val="0"/>'}${colour ? `<w:color w:val="${colour}"/>` : ''}`;
    const body = `<w:r>${style ? `<w:rPr>${style}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
    if (!link) return body;
    links.push(link);
    return `<w:hyperlink r:id="link${links.length}">${body}</w:hyperlink>`;
  };
  const paragraph = (
    style: string | null,
    runs: Run[],
    options: { right?: string; keep?: boolean } = {},
  ) =>
    `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${options.keep ? '<w:keepNext/>' : ''}${
      options.right ? `<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>` : ''
    }</w:pPr>${runs.map(run).join('')}${
      options.right
        ? `<w:r><w:tab/></w:r>${run({ text: options.right, colour: '5B6072', bold: false })}`
        : ''
    }</w:p>`;

  const body: string[] = [paragraph('Title', [{ text: document.name }])];
  if (document.headline) body.push(paragraph('Subtitle', [{ text: document.headline }]));
  if (document.contact.length > 0) {
    body.push(
      paragraph(
        'Contact',
        document.contact.flatMap((item, index) => [
          ...(index > 0 ? [{ text: '  |  ', colour: '9A9FB0' }] : []),
          { text: item.text, ...(item.href ? { link: item.href } : {}) },
        ]),
      ),
    );
  }
  for (const section of document.sections) {
    if (section.title) body.push(paragraph('Heading1', [{ text: section.title }]));
    switch (section.kind) {
      case 'summary':
        body.push(...section.paragraphs.map((text) => paragraph(null, [{ text }])));
        break;
      case 'results':
        body.push(
          ...section.items.map((item) =>
            paragraph('ListBullet', [
              { text: item.text, bold: true },
              { text: `  ${item.from}`, colour: '5B6072' },
            ]),
          ),
        );
        break;
      case 'proof':
        for (const skill of section.skills) {
          body.push(paragraph('Heading2', [{ text: skill.name }], { keep: true }));
          body.push(
            ...skill.points.map((item) =>
              paragraph('ListBullet', [
                { text: item.text },
                { text: `  ${item.from}`, colour: '5B6072' },
              ]),
            ),
          );
        }
        break;
      case 'experience':
        for (const job of section.jobs) {
          const hasMore = job.points.length > 0;
          const where = [job.company, job.location].filter(Boolean).join(' · ');
          body.push(
            paragraph('Heading2', [{ text: job.title }], { right: job.dates ?? '', keep: true }),
          );
          if (where) body.push(paragraph('Where', [{ text: where }], { keep: hasMore }));
          if (job.link) {
            const { text, href } = job.link;
            body.push(paragraph('Where', [{ text, link: href }], { keep: hasMore }));
          }
          body.push(...job.points.map((text) => paragraph('ListBullet', [{ text }])));
        }
        break;
      case 'education':
        for (const entry of section.entries) {
          body.push(
            paragraph('Heading2', [{ text: entry.title }], {
              right: entry.dates ?? '',
              keep: entry.place !== null || entry.marks !== undefined,
            }),
          );
          const about = [entry.place, entry.marks].filter(Boolean).join(' · ');
          if (about) body.push(paragraph('Where', [{ text: about }]));
        }
        break;
      case 'skills':
        body.push(
          ...(section.groups?.map((group) =>
            paragraph(null, [
              { text: `${group.title}: `, bold: true },
              { text: group.skills.join(', ') },
            ]),
          ) ?? [paragraph(null, [{ text: section.skills.join(', ') }])]),
        );
        break;
      case 'text':
        body.push(
          ...section.lines.map((text) =>
            paragraph(section.isList ? 'ListBullet' : null, [{ text }]),
          ),
        );
    }
  }

  const nameSize = NAME_SIZE[look.format] ?? 44;
  const letters = isSerif ? 'Cambria' : 'Calibri';
  const centre = isCentred ? '<w:jc w:val="center"/>' : '';
  const style = (id: string, name: string, p: string, r: string, basedOn = 'Normal') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${basedOn}"/><w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const sized = (half: number) => `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`;
  const styles = `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${letters}" w:hAnsi="${letters}" w:eastAsia="${letters}" w:cs="Nirmala UI"/><w:color w:val="1F2433"/>${sized(size)}<w:lang w:val="en-IN" w:bidi="hi-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${small ? 20 : 60}" w:line="${small ? 245 : 264}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${[
    style(
      'Title',
      'Title',
      `<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>${centre}`,
      `<w:b/><w:bCs/><w:color w:val="${accent}"/>${sized(nameSize)}`,
    ),
    style(
      'Subtitle',
      'Subtitle',
      `<w:spacing w:after="${small ? 20 : 60}"/>${centre}`,
      `<w:color w:val="3D4256"/>${sized(size + 2)}`,
    ),
    style(
      'Contact',
      'Contact',
      `<w:spacing w:after="0"/>${centre}`,
      `<w:color w:val="3D4256"/>${sized(size - 1)}`,
    ),
    style(
      'Heading1',
      'heading 1',
      `<w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="2" w:color="${accent}"/></w:pBdr><w:spacing w:before="${small ? 140 : 260}" w:after="${small ? 50 : 100}"/><w:outlineLvl w:val="0"/>`,
      `<w:b/><w:bCs/><w:color w:val="${accent}"/>${sized(size + 3)}`,
    ),
    style(
      'Heading2',
      'heading 2',
      `<w:keepNext/><w:keepLines/><w:spacing w:before="${small ? 50 : 100}" w:after="0"/><w:outlineLvl w:val="1"/>`,
      `<w:b/><w:bCs/>${sized(size)}`,
    ),
    style(
      'Where',
      'Where',
      `<w:spacing w:after="${small ? 10 : 40}"/>`,
      '<w:color w:val="3D4256"/>',
    ),
    style(
      'ListBullet',
      'List Bullet',
      `<w:keepLines/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="${small ? 10 : 40}"/>`,
      '',
    ),
  ].join('')}</w:styles>`;

  const numbering = `${HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="284" w:hanging="227"/></w:pPr><w:rPr><w:color w:val="${accent}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const main = `${HEAD}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const relation = (id: string, type: string, target: string, external = false) =>
    `<Relationship Id="${id}" Type="${type}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`;
  const relations = (items: string[]) =>
    `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${items.join('')}</Relationships>`;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

  return writeZip([
    {
      name: '[Content_Types].xml',
      content: `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${DOCX}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${DOCX}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${DOCX}.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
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
      content: `${HEAD}<cp:coreProperties xmlns:cp="${PACKAGE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(document.name)} - ${xml(what)}</dc:title><dc:creator>${xml(document.name)}</dc:creator></cp:coreProperties>`,
    },
    { name: 'word/document.xml', content: main },
    { name: 'word/styles.xml', content: styles },
    { name: 'word/numbering.xml', content: numbering },
    {
      name: 'word/_rels/document.xml.rels',
      content: relations([
        relation('styles', `${R}/styles`, 'styles.xml'),
        relation('numbering', `${R}/numbering`, 'numbering.xml'),
        ...links.map((href, index) => relation(`link${index + 1}`, `${R}/hyperlink`, href, true)),
      ]),
    },
  ]);
}
