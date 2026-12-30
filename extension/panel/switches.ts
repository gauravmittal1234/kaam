/**
 * Set when the panel is built: `ROLISH_PANEL_LINKEDIN=no npm run build:panel` makes one that
 * reads nothing on LinkedIn, while every other site works as before.
 */
declare const __READS_LINKEDIN__: boolean | undefined;

export const READS_LINKEDIN: boolean =
  typeof __READS_LINKEDIN__ === 'boolean' ? __READS_LINKEDIN__ : true;
