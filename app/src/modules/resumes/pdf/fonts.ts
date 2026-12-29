import path from 'node:path';
import { Font } from '@react-pdf/renderer';
import type { Face } from '../layout/scale';

/**
 * The letters in every PDF, kept in the repository and embedded in the file: Inter, Source
 * Serif 4, and Noto Sans Devanagari where they have no letter. All under the SIL Open Font License (the licences
 * are beside them). `src` is part of what is deployed, so the server and the worker find them.
 */
const FOLDER = path.join(process.cwd(), 'src/modules/resumes/fonts');
const FAMILIES = { Inter: 'Inter', Devanagari: 'NotoSansDevanagari' } as const;
const SERIF = { Serif: 'SourceSerif4' } as const;
export const FONTS = Object.keys(FAMILIES);
/** Bookish letters, for two templates. What they lack comes from the others. */
export const SERIF_FONTS = [...Object.keys(SERIF), ...FONTS];

/** The faces of the templates, each with what stands in for a letter it lacks. */
export const FACE_FONTS: Record<Face, string[]> = {
  sans: FONTS,
  serif: SERIF_FONTS,
  times: ['ResumeTimes', ...FONTS],
  book: ['ResumeBook', ...FONTS],
  office: ['ResumeOffice', ...FONTS],
  round: ['ResumeRound', ...FONTS],
};
const RESUME_FACES = ['ResumeTimes', 'ResumeBook', 'ResumeOffice', 'ResumeRound'];

/** No clock in the file: the same resume is the same bytes, today and on a second try tomorrow. */
export const NO_DATE = new Date(0);

/** A run of letters longer than this has no place to break, so it is given some. */
const LONG_WORD = 36;

let isReady = false;
export function registerFonts(): void {
  if (isReady) return;
  for (const [family, file] of Object.entries({ ...FAMILIES, ...SERIF })) {
    // These have no slanted letters of their own: upright ones stand in, so nothing fails.
    const faces = (['normal', 'italic'] as const).flatMap((fontStyle) => [
      { src: path.join(FOLDER, `${file}-Regular.ttf`), fontWeight: 400 as const, fontStyle },
      { src: path.join(FOLDER, `${file}-SemiBold.ttf`), fontWeight: 600 as const, fontStyle },
      { src: path.join(FOLDER, `${file}-Bold.ttf`), fontWeight: 700 as const, fontStyle },
    ]);
    Font.register({ family, fonts: faces });
  }
  for (const family of RESUME_FACES) {
    const src = (cut: string) => path.join(FOLDER, `${family}-${cut}.ttf`);
    const slanted = family === 'ResumeRound' ? 'Regular' : 'Italic';
    Font.register({
      family,
      fonts: [
        { src: src('Regular'), fontWeight: 400 },
        { src: src('Bold'), fontWeight: 700 },
        { src: src(slanted), fontWeight: 400, fontStyle: 'italic' },
        { src: src('Bold'), fontWeight: 700, fontStyle: 'italic' },
      ],
    });
  }
  // Never hyphenate: a split word or web address reads as a mistake, and breaks a search.
  Font.registerHyphenationCallback((word) =>
    word.length > LONG_WORD ? (word.match(/.{1,18}/gsu) ?? [word]) : [word],
  );
  isReady = true;
}

/** Pictures and unseen marks have no letter in the fonts and would print as an empty box. */
export const printable = (text: string): string =>
  text
    .replace(
      /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{fe0e}\u{fe0f}\u{20e3}]/gu,
      (char) => (/[©®™]/.test(char) ? char : ''),
    )
    .replace(/[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/gu, ' ')
    .replace(/ {2,}/g, ' ');
