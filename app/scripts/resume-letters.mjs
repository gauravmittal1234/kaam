/**
 * Writes how wide each letter of the resume templates is, so that the length of a page can be
 * worked out in the browser without the font files.
 *
 *   node scripts/resume-letters.mjs
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import * as fontkit from 'fontkit';

const FOLDER = path.join(import.meta.dirname, '../src/modules/resumes/fonts');
const FACES = {
  sans: ['Inter-Regular', 'Inter-Bold'],
  serif: ['SourceSerif4-Regular', 'SourceSerif4-Bold'],
  times: ['ResumeTimes-Regular', 'ResumeTimes-Bold'],
  book: ['ResumeBook-Regular', 'ResumeBook-Bold'],
  office: ['ResumeOffice-Regular', 'ResumeOffice-Bold'],
  round: ['ResumeRound-Regular', 'ResumeRound-Bold'],
};
const widths = (file) => {
  const font = fontkit.openSync(path.join(FOLDER, `${file}.ttf`));
  return Array.from({ length: 95 }, (_, index) =>
    Math.round((font.glyphForCodePoint(index + 32).advanceWidth / font.unitsPerEm) * 1000),
  );
};
const lines = Object.entries(FACES).map(
  ([face, [regular, bold]]) =>
    `  ${face}: {\n    regular: [${widths(regular).join(', ')}],\n    bold: [${widths(bold).join(', ')}],\n  },`,
);
writeFileSync(
  path.join(import.meta.dirname, '../src/modules/resumes/layout/letters.ts'),
  `import type { Face } from './scale';\n\n/**\n * How wide each letter from the space to the tilde is, in thousandths of the type size.\n * Made by \`scripts/resume-letters.mjs\`; do not change it by hand.\n */\nexport const LETTERS: Record<Face, { regular: number[]; bold: number[] }> = {\n${lines.join('\n')}\n};\n`,
);
