import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { createElement, type ReactElement } from 'react';
import type { Layout } from '../layout/types';
import type { CaseStudyDocument } from '../pitch-document';
import type { ResumeDocument, ResumeLook } from '../types';
import { CaseStudyPdf } from './CaseStudyPdf';
import { registerFonts } from './fonts';
import { LayoutPdf, type LayoutLook } from './LayoutPdf';
import { PitchResumePdf } from './PitchResumePdf';
import { StudyPdf } from './StudyPdf';

/** Make the PDF, on the server or in the worker. The same input always gives the same bytes. */
async function render(element: ReactElement): Promise<Uint8Array> {
  registerFonts();
  const bytes = await renderToBuffer(element as ReactElement<DocumentProps>);
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('No PDF was made.');
  return new Uint8Array(bytes);
}

/** A person's own resume, in the template they chose. */
export const layoutPdf = (layout: Layout, look: LayoutLook): Promise<Uint8Array> =>
  render(createElement(LayoutPdf, { layout, look }));

/** The resume that goes with a pitch: one plain page, the same for everybody. */
export const resumePdf = (document: ResumeDocument, look: ResumeLook): Promise<Uint8Array> =>
  render(createElement(PitchResumePdf, { document, look }));

export const caseStudyPdf = (study: CaseStudyDocument): Promise<Uint8Array> =>
  render(
    study.study
      ? createElement(StudyPdf, { ...study, study: study.study })
      : createElement(CaseStudyPdf, { study }),
  );
