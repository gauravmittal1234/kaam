/**
 * Sample companies carry "(fictional)" in their stored name, and guards ask for it there (see
 * `modules/job-pages/fictional.ts`). On a screen the words only make every title wrap: the name is
 * shown without them, and `<ExampleTag>` says it once, where the company is introduced.
 */
const MARK = /\s*\(fictional\)/gi;

/** A name, or a line with names in it, as it is shown. Never for what is stored or compared. */
export const shownName = (text: string): string => text.replace(MARK, '');

export const isExampleName = (text: string): boolean => /\(fictional\)/i.test(text);
