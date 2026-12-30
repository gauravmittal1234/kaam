/**
 * Sign-in normally goes to the person's home. One page may ask to be returned to: the one
 * that connects an app, which someone can reach before they are signed in. Any other
 * address, above all another site's, is ignored. `isNextPlans` is the one other way on.
 */
export function connectReturnTo(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 8200) return null;
  return /^\/oauth\/authorize\?[\x21-\x7e]+$/.test(value) && !/[#\\]/.test(value) ? value : null;
}

/** `?next=plans`: they pressed a pass on the website's price page. One word, never an address. */
export const isNextPlans = (value: unknown): boolean => value === 'plans';
