import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { createElement, type ReactElement } from 'react';
import type { CaseStudyDocument } from '../pitch-document';
import type { ResumeDocument, ResumeLook } from '../types';
import { CaseStudyPdf } from './CaseStudyPdf';
import { registerFonts } from './fonts';
import { ResumePdf } from './ResumePdf';
import { StudyPdf } from './StudyPdf';

/** Make the PDF, on the server or in the worker. The same input always gives the same bytes. */
async function render(element: ReactElement): Promise<Uint8Array> {
  registerFonts();
  const bytes = await renderToBuffer(element as ReactElement<DocumentProps>);
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('No PDF was made.');
  return new Uint8Array(bytes);
}

export const resumePdf = (document: ResumeDocument, look: ResumeLook): Promise<Uint8Array> =>
  render(createElement(ResumePdf, { document, look }));

export const caseStudyPdf = (study: CaseStudyDocument): Promise<Uint8Array> =>
  render(
    study.study
      ? createElement(StudyPdf, { ...study, study: study.study })
      : createElement(CaseStudyPdf, { study }),
  );
