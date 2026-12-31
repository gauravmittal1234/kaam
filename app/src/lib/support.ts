/** Where a person writes to Rolish: the address the website gives too. */
export const SUPPORT_EMAIL = 'support@rolish.in';

/** Opens their own mail app, with a subject we can sort by. Nothing is sent from here. */
export const writeToUs = (subject: string): string =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
