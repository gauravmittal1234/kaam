import { toDocx } from './docx';
import { DOCX_TYPE, fileNameFor, PDF_TYPE } from './files';
import { caseStudyPdf, resumePdf } from './pdf';
import { caseStudyFromPitch, resumeFromPitch } from './pitch-document';
import type { MadeFile } from './settings';
import type { ContactItem, ResumeLook } from './types';

/**
 * The documents of a pitch as files. They depend on the approved words, name and contact line alone, never
 * on the person's own settings, so that the same approval always makes the same bytes.
 */
const LOOK: ResumeLook = { format: 'classic', accent: 'ink' };

export interface PitchWords {
  candidateName: string;
  caseStudyTitle: string | null;
  caseStudyBody: string;
  resumeBody: string;
  resumeContact: ContactItem[];
}

export const pitchFileNames = (candidateName: string): [string, string] => [
  fileNameFor(candidateName, 'Case study', 'pdf'),
  fileNameFor(candidateName, 'Resume', 'pdf'),
];

export async function pitchResumeFile(words: PitchWords, kind: 'pdf' | 'docx'): Promise<MadeFile> {
  const document = resumeFromPitch(words.resumeBody, words.resumeContact);
  const name = fileNameFor(words.candidateName, 'Resume', kind);
  return kind === 'pdf'
    ? { name, type: PDF_TYPE, bytes: await resumePdf(document, LOOK) }
    : { name, type: DOCX_TYPE, bytes: new Uint8Array(toDocx(document, LOOK)) };
}

export async function pitchCaseStudyFile(words: PitchWords): Promise<MadeFile> {
  const study = caseStudyFromPitch({
    title: words.caseStudyTitle,
    body: words.caseStudyBody,
    author: words.candidateName,
    contact: words.resumeContact,
  });
  return {
    name: fileNameFor(words.candidateName, 'Case study', 'pdf'),
    type: PDF_TYPE,
    bytes: await caseStudyPdf(study),
  };
}

/** What goes with the email, in the order the email names them. Fails whole: never one of two. */
export async function pitchAttachments(words: PitchWords): Promise<MadeFile[]> {
  return [await pitchCaseStudyFile(words), await pitchResumeFile(words, 'pdf')];
}
