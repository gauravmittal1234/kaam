import path from 'node:path';
import { Font } from '@react-pdf/renderer';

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

/** A run of letters longer than this has no place to break, so it is given some. */
const LONG_WORD = 36;

let isReady = false;
export function registerFonts(): void {
  if (isReady) return;
  for (const [family, file] of Object.entries({ ...FAMILIES, ...SERIF })) {
    Font.register({
      family,
      fonts: [
        { src: path.join(FOLDER, `${file}-Regular.ttf`), fontWeight: 400 },
        { src: path.join(FOLDER, `${file}-SemiBold.ttf`), fontWeight: 600 },
        { src: path.join(FOLDER, `${file}-Bold.ttf`), fontWeight: 700 },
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
