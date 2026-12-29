import { ACCENT_HEX } from '../types';
import {
  A4,
  FACES,
  FILLS,
  INKS,
  LEADINGS,
  LINE_INKS,
  LINES,
  SIZES,
  SPACES,
  WIDTHS,
  type Face,
} from './scale';

/** The style sheet of the screen, made from the scale. See `scripts/resume-layout-css.ts`. */

export const cls = (name: string, value: string | number) =>
  `rl-${name}${String(value).replace('.', '_')}`;
const pt = (value: number) => (value === 0 ? '0' : `calc(${value} * var(--pt))`);

const FILES: Record<Face, [string, number, 'normal' | 'italic'][]> = {
  sans: [],
  serif: [
    ['SourceSerif4-Regular', 400, 'normal'],
    ['SourceSerif4-SemiBold', 600, 'normal'],
    ['SourceSerif4-Bold', 700, 'normal'],
  ],
  times: threeOf('ResumeTimes'),
  book: threeOf('ResumeBook'),
  office: threeOf('ResumeOffice'),
  round: threeOf('ResumeRound').filter(([, , style]) => style === 'normal'),
};
function threeOf(name: string): [string, number, 'normal' | 'italic'][] {
  return [
    [`${name}-Regular`, 400, 'normal'],
    [`${name}-Italic`, 400, 'italic'],
    [`${name}-Bold`, 700, 'normal'],
  ];
}
const FALL_BACK: Record<Face, string> = {
  sans: 'var(--body)',
  serif: 'Georgia, serif',
  times: "'Times New Roman', serif",
  book: 'Georgia, serif',
  office: 'Calibri, sans-serif',
  round: "'Trebuchet MS', sans-serif",
};
const family = (face: Face) =>
  face === 'sans' ? FALL_BACK.sans : `'Resume ${face}', ${FALL_BACK[face]}`;

export function layoutCss(): string {
  const rules: string[] = [
    '/* Made by scripts/resume-layout-css.ts from layout/scale.ts. Do not edit by hand. */',
  ];
  for (const face of FACES) {
    for (const [file, weight, style] of FILES[face]) {
      rules.push(
        `@font-face { font-family: 'Resume ${face}'; src: url('../fonts/${file}.woff2') format('woff2'); font-weight: ${weight}; font-style: ${style}; font-display: swap; }`,
      );
    }
  }
  rules.push(
    '.rl { container-type: inline-size; min-width: 0; }',
    `.rl-sheet { --pt: calc(100cqw / ${A4.width}); position: relative; box-sizing: border-box; min-height: ${pt(A4.height)}; background: #fff; color: ${INKS.ink}; overflow: hidden; overflow-wrap: break-word; font-synthesis: style; }`,
    `.rl-sheet + .rl-sheet { margin-top: ${pt(14)}; }`,
    'p.rl-text, p.rl-row { margin: 0; }',
    '.rl-sheet .rl-text { display: block; }',
    '.rl-sheet .rl-row { display: flex; align-items: flex-start; }',
    '.rl-row > .rl-grow { flex: 1 1 0; min-width: 0; }',
    `.rl-row > .rl-end { flex: none; margin-left: ${pt(10)}; text-align: right; }`,
    '.rl-row > .rl-mark { flex: none; } .rl-m1 { width: 1.1em; } .rl-m2 { width: 1.7em; } .rl-m3 { width: 2.2em; }',
    '.rl-stack { position: relative; box-sizing: border-box; display: flex; flex-direction: column; min-width: 0; }',
    '.rl-cols { display: flex; min-width: 0; }',
    '.rl-cols > * { box-sizing: border-box; flex: none; min-width: 0; }',
    '.rl-sheet .rl-wfill { flex: 1 1 0; width: 0; }',
    '.rl-top { align-items: flex-start; } .rl-middle { align-items: center; } .rl-bottom { align-items: flex-end; } .rl-stretch { align-items: stretch; }',
    `.rl-dot { position: absolute; left: ${pt(-4.75)}; top: ${pt(4)}; width: ${pt(8)}; height: ${pt(8)}; border-radius: 50%; background: var(--accent); }`,
    `.rl-side { position: absolute; top: 0; bottom: 0; } .rl-left { left: 0; } .rl-right { right: 0; }`,
    `.rl-tr { display: flex; border-bottom: ${pt(0.5)} solid ${LINE_INKS.rule}; }`,
    `.rl-box { border-left: ${pt(0.5)} solid ${LINE_INKS.rule}; border-top: ${pt(0.5)} solid ${LINE_INKS.rule}; }`,
    '.rl-box.rl-rest { border-top: 0; }',
    `.rl-box > .rl-tr > * { border-right: ${pt(0.5)} solid ${LINE_INKS.rule}; }`,
    '.rl-tr > * { box-sizing: border-box; flex: none; min-width: 0; }',
    '.rl-rows > .rl-tr > :first-child { padding-left: 0; }',
    '.rl-bar { display: block; width: 100%; }',
    '.rl-photo { display: block; object-fit: cover; aspect-ratio: 3 / 4; }',
    '.rl-caps { text-transform: uppercase; }',
    '.rl-tleft { text-align: left; } .rl-tcentre { text-align: center; } .rl-tright { text-align: right; }',
    '.rl-italic { font-style: italic; } .rl-upright { font-style: normal; }',
    '.rl-b400 { font-weight: 400; } .rl-b600 { font-weight: 600; } .rl-b700 { font-weight: 700; }',
  );
  for (const face of FACES) rules.push(`.${cls('f', face)} { font-family: ${family(face)}; }`);
  for (const [name, hex] of Object.entries(ACCENT_HEX)) {
    rules.push(`.${cls('a', name)} { --accent: ${hex}; }`);
  }
  const inks = { ...INKS, accent: 'var(--accent)' };
  for (const [name, hex] of Object.entries(inks))
    rules.push(`.${cls('i', name)} { color: ${hex}; }`);
  const fills = {
    ...FILLS,
    accent: 'var(--accent)',
    wash: 'color-mix(in srgb, var(--accent) 9%, #fff)',
  };
  for (const [name, hex] of Object.entries(fills)) {
    rules.push(`.${cls('g', name)} { background: ${hex}; }`);
  }
  for (const size of SIZES) rules.push(`.${cls('s', size)} { font-size: ${pt(size)}; }`);
  for (const lead of LEADINGS) rules.push(`.${cls('l', lead)} { line-height: ${lead}; }`);
  for (const wide of WIDTHS) rules.push(`.${cls('w', wide)} { width: ${pt(wide)}; }`);
  for (const space of SPACES) {
    rules.push(`.${cls('gap', space)} { gap: ${pt(space)}; }`);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      rules.push(`.${cls(`p${side[0]}`, space)} { padding-${side}: ${pt(space)}; }`);
      if (side !== 'bottom') {
        rules.push(`.${cls(`m${side[0]}`, space)} { margin-${side}: ${pt(-space)}; }`);
      }
    }
  }
  const lines = { ...LINE_INKS, accent: 'var(--accent)' };
  for (const side of ['top', 'right', 'bottom', 'left']) {
    for (const wide of LINES) {
      rules.push(`.${cls(`e${side[0]}`, wide)} { border-${side}: ${pt(wide)} solid; }`);
    }
    for (const [name, hex] of Object.entries(lines)) {
      rules.push(`.${cls(`c${side[0]}-`, name)} { border-${side}-color: ${hex}; }`);
    }
  }
  return `${rules.join('\n')}\n`;
}
