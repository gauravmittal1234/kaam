import { isHeadingLine, paragraphsOf } from '@/modules/pitch/text';

export interface Section {
  heading: string | null;
  paragraphs: string[];
}

/** The case study cut at its own headings. Words before the first heading come first. */
export function sectionsOf(body: string): Section[] {
  const sections: Section[] = [];
  for (const paragraph of paragraphsOf(body)) {
    if (isHeadingLine(paragraph)) sections.push({ heading: paragraph, paragraphs: [] });
    else if (sections.length === 0) sections.push({ heading: null, paragraphs: [paragraph] });
    else sections.at(-1)!.paragraphs.push(paragraph);
  }
  return sections;
}

/** More than this under one heading is read down a page, not across it. */
const COLUMN_CHARS = 640;

/** Short sections stand side by side, as on one sheet. Longer ones follow each other. */
export function shapeOf(sections: Section[]): 'columns' | 'rows' {
  const lengths = sections.map((section) => section.paragraphs.join(' ').length);
  const isEven = sections.every((section) => section.heading !== null);
  return isEven && sections.length >= 2 && Math.max(...lengths) <= COLUMN_CHARS
    ? 'columns'
    : 'rows';
}

/** How large the idea can be set: a few words fill the sheet, a long sentence must still fit it. */
export function sizeOf(title: string): 'short' | 'medium' | 'long' {
  if (title.length <= 44) return 'short';
  return title.length <= 84 ? 'medium' : 'long';
}
