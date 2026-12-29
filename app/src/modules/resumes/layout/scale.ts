/**
 * The only measures a template may use, in points. The screen draws them with classes made from
 * these lists (`layout.css`, by `scripts/resume-layout-css.ts`), because the content security
 * policy allows no inline style. Safe for the browser.
 */
export const SIZES = [
  7.5, 8, 8.4, 8.8, 9.2, 9.6, 10, 10.4, 10.8, 11.2, 11.6, 12, 12.6, 13.2, 14, 15, 16, 17, 18, 19.5,
  21, 23, 25, 27, 30, 33, 36, 40, 44, 48, 54, 60, 68,
] as const;
export const SPACES = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32,
  34, 36, 38, 40, 42, 44, 48, 52, 56, 60, 64, 72, 80, 96,
] as const;
export const WIDTHS = [
  4, 6, 8, 11, 14, 18, 22, 26, 30, 36, 40, 44, 50, 56, 60, 66, 72, 80, 84, 90, 96, 104, 112, 120,
  128, 136, 144, 152, 160, 170, 180, 186, 190, 200, 210, 220, 240, 260, 280, 300,
] as const;
export const LEADINGS = [
  0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.55, 1.6,
] as const;
export const LINES = [0.5, 0.75, 1, 1.5, 2, 3, 4, 6] as const;

export type Size = (typeof SIZES)[number];
export type Space = (typeof SPACES)[number];
export type Width = (typeof WIDTHS)[number];
export type Leading = (typeof LEADINGS)[number];
export type LineWeight = (typeof LINES)[number];

export const A4 = { width: 595.28, height: 841.89 };

export function nearest<T extends number>(list: readonly T[], value: number): T {
  return list.reduce((best, item) =>
    Math.abs(item - value) < Math.abs(best - value) ? item : best,
  );
}

export const FACES = ['sans', 'serif', 'times', 'book', 'office', 'round'] as const;
export type Face = (typeof FACES)[number];
export type Weight = 400 | 600 | 700;
export type Ink = 'ink' | 'soft' | 'mute' | 'accent' | 'white' | 'pale';
export type Fill = 'tint' | 'wash' | 'accent' | 'track' | 'ink';
export type LineInk = 'rule' | 'accent' | 'ink' | 'pale';

export const INKS: Record<Exclude<Ink, 'accent'>, string> = {
  ink: '#1f2433',
  soft: '#3d4256',
  mute: '#5b6072',
  white: '#ffffff',
  pale: '#e6e9f2',
};
export const FILLS: Record<Exclude<Fill, 'accent' | 'wash'>, string> = {
  tint: '#f1f2f6',
  track: '#dfe2ea',
  ink: '#1f2433',
};
export const LINE_INKS: Record<Exclude<LineInk, 'accent'>, string> = {
  rule: '#cfd3de',
  ink: '#1f2433',
  pale: '#aab2c8',
};
