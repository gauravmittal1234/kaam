import type { AimJob } from '../review/types';
import type { ResumeFormat, ResumeSettings, ResumeSource } from '../types';
import { factsOf, type Facts, type Month } from './facts';
import { fullness, pagesOf, tame } from './measure';
import { A4 } from './scale';
import { DRAW } from './templates';
import type { Layout, StackNode } from './types';

export type { Facts, Month } from './facts';
export { factsOf } from './facts';
export { pagesOf } from './measure';
export type { Layout } from './types';

/** Largest first. Under the last of these a page is not made tighter, it is made longer. */
const SCALES = [1.12, 1.06, 1, 0.94, 0.89, 0.85] as const;
/** One page, always, unless even the smallest letters cannot do it. */
const ONE_PAGE = new Set<ResumeFormat>(['campus', 'bschool', 'handbill', 'biography']);
const FULL = 0.97;

/** The part that can grow: the first sheet of all but a letter. */
const share = (layout: Layout) => fullness(layout).at(-1) ?? 0;

/** A page of these facts, at the size that fills its pages best. Safe for the browser. */
export function draw(facts: Facts, format: ResumeFormat): Layout {
  const at = (scale: number) => DRAW[format](facts, scale);
  const all = SCALES.map((scale) => ({ scale, layout: at(scale) })).map((one) => ({
    ...one,
    share: share(one.layout),
  }));
  const fits = all.find((one) => one.share <= FULL && (one.scale >= 0.89 || ONE_PAGE.has(format)));
  const chosen =
    fits ??
    (ONE_PAGE.has(format) ? all.at(-1) : undefined) ??
    // More than a page: the size nearest to the plain one whose last page is not nearly empty.
    [...all]
      .filter((one) => one.scale >= 0.89 && one.scale <= 1.06)
      .sort((a, b) => Math.abs(a.scale - 1) - Math.abs(b.scale - 1))
      .find((one) => one.share % 1 >= 0.3) ??
    all[2];
  const { layout } = chosen as (typeof all)[number];
  const [, right, , left] = layout.pad;
  return {
    ...layout,
    sheets: layout.sheets.map((sheet) => ({
      ...sheet,
      children: sheet.children.map((child) =>
        tame(child, A4.width - left - right, left + right, true),
      ),
    })) as StackNode[],
  };
}

export interface LayoutOptions {
  aim?: AimJob | null;
  now: Month;
  hasPhoto?: boolean;
}
export const layoutOf = (
  source: ResumeSource,
  settings: ResumeSettings,
  options: LayoutOptions,
  format: ResumeFormat = settings.format,
): Layout => draw(factsOf(source, settings, options), format);

export const thisMonth = (at = new Date()): Month => ({
  year: at.getFullYear(),
  month: at.getMonth() + 1,
});
