import { Document } from '@react-pdf/renderer';
import type { ReactElement } from 'react';
import type { ResumeDocument, ResumeFormat, ResumeLook } from '../types';
import { Compact, Modern, OneColumn } from './first-templates';
import {
  Campus,
  Consulting,
  Engineer,
  Leader,
  Metrics,
  SkillsFirst,
  Starter,
  Statement,
  Studio,
  Timeline,
} from './more-templates';
import { T } from './parts';

/**
 * Every template as PDF pages. Everything is real text in reading order, so a machine that reads
 * resumes gets the same words a person sees. A heading never stands alone at the foot of a page:
 * it is kept with the first item under it, and a single line is never cut in two.
 */
type Draws = (props: { document: ResumeDocument; look: ResumeLook }) => ReactElement;
const PAGES: Record<ResumeFormat, Draws> = {
  classic: OneColumn,
  modern: Modern,
  compact: Compact,
  impact: OneColumn,
  engineer: Engineer,
  metrics: Metrics,
  statement: Statement,
  studio: Studio,
  consulting: Consulting,
  leader: Leader,
  timeline: Timeline,
  skills: SkillsFirst,
  starter: Starter,
  campus: Campus,
};

/** No clock in the file: the same resume is the same bytes, today and on a second try tomorrow. */
export const NO_DATE = new Date(0);

export function ResumePdf({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  return (
    <Document
      title={`${T(document.name)} - Resume`}
      author={T(document.name)}
      language="en-IN"
      creationDate={NO_DATE}
      modificationDate={NO_DATE}
    >
      {PAGES[look.format]({ document, look })}
    </Document>
  );
}
