/**
 * Set when the panel is built: `ROLISH_PANEL_LINKEDIN=no npm run build:panel` makes one that
 * reads nothing on LinkedIn, while every other site works as before.
 */
declare const __READS_LINKEDIN__: boolean | undefined;
/** `ROLISH_PANEL_SITES=naukri`: the panel applies there alone, and names no other site. */
declare const __APPLY_SITES__: string | undefined;

export const APPLIES_ON: readonly string[] | null =
  typeof __APPLY_SITES__ === 'string' ? __APPLY_SITES__.split(',') : null;

export const READS_LINKEDIN: boolean =
  typeof __READS_LINKEDIN__ === 'boolean' ? __READS_LINKEDIN__ : true;
