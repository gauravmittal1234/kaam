import { errors } from '@/lib/errors';
import { Gate } from '@/lib/http/gate';
import { looksLikeZip } from '@/lib/zip';
import { MAX_RESUME_LETTERS, OLD_WORD } from '../choices';
import { docxLines } from './docx';
import { linesOf, linesOfPages, linesOfText, type ResumeLine } from './lines';
import { MAX_PAGES, readPdfRows, type PdfProblem, type PdfRow } from './pdf';

/**
 * A stranger's resume, read into lines and nothing more. It lives in this process's memory for as
 * long as one request: nothing here stores it, logs it or gives it to anybody, and no AI reads it.
 */

export type { ResumeLine } from './lines';

/** Files opened at once, for all visitors together, and how many more may wait. */
const files = new Gate(2, 4, () =>
  errors.rateLimited('Many people are doing this right now. Try again in a minute.'),
);

const PASTE = 'Paste the text instead.';
const PDF_PROBLEM: Record<PdfProblem, string> = {
  locked: `That PDF is locked with a password. Save it without one, or paste the text instead.`,
  damaged: `We could not open that PDF. ${PASTE}`,
  too_long: `That PDF is longer than a resume. Add one with up to ${MAX_PAGES} pages.`,
  too_slow: `That PDF took too long to open. ${PASTE}`,
};
const SCAN = `We found no words in that PDF. It may be a scan or a photo. ${PASTE}`;

const lettersOf = (lines: ResumeLine[]) =>
  lines.reduce((sum, { text }) => sum + (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0);

type OpenResume = { kind: 'pdf'; pages: PdfRow[][] } | { kind: 'docx'; lines: string[] };

/**
 * Open a resume file safely, or say what is wrong with it. Its kind is read from its first bytes:
 * a phone may call it anything. A PDF without words comes back as it is, for the caller to judge.
 */
export function openResumeFile(bytes: Uint8Array): Promise<OpenResume> {
  return files.run(async () => {
    const start = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
    if (start.includes('%PDF-')) {
      const answer = await readPdfRows(bytes);
      if ('problem' in answer) throw errors.validation(PDF_PROBLEM[answer.problem]);
      return { kind: 'pdf', pages: answer.pages };
    }
    if (looksLikeZip(bytes)) {
      const lines = docxLines(bytes);
      if (!lines) throw errors.validation(`We could not open that Word file. ${PASTE}`);
      if (!lines.some((line) => /[\p{L}\p{N}]/u.test(line)))
        throw errors.validation(`We found no words in that Word file. ${PASTE}`);
      return { kind: 'docx', lines };
    }
    if (start.startsWith('\u00d0\u00cf\u0011\u00e0')) throw errors.validation(OLD_WORD);
    throw errors.validation('Add your resume as a PDF or a Word file (.docx), or paste the text.');
  });
}

export async function readResumeFile(bytes: Uint8Array): Promise<ResumeLine[]> {
  const file = await openResumeFile(bytes);
  return file.kind === 'pdf'
    ? enough(linesOfPages(file.pages), SCAN)
    : enough(linesOf(file.lines), `We found no words in that Word file. ${PASTE}`);
}

export function readResumeText(text: string): ResumeLine[] {
  if (text.length > MAX_RESUME_LETTERS)
    throw errors.validation('That is too long. Paste the resume only, up to 50,000 characters.');
  return enough(linesOfText(text), 'Paste the text of your resume first.');
}

function enough(lines: ResumeLine[], nothing: string): ResumeLine[] {
  const letters = lettersOf(lines);
  if (letters === 0) throw errors.validation(nothing);
  if (letters < 100)
    throw errors.validation(
      'We found only a few words, too few for a resume. Add the whole resume, or paste its text.',
    );
  return lines;
}
