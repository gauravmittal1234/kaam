/**
 * The words of a rendered page as one kind of screen shows them, without its tags. Tests keep
 * CSS module names as they are written (vitest.config.mts), so `phone` and `wide` can be read.
 */
export function wordsOf(html: string, screen: 'wide' | 'phone'): string {
  const hidden = screen === 'wide' ? ['phone'] : ['wide', 'said'];
  // These spans hold words and at most plain tags, never one another.
  const without = hidden.reduce(
    (text, name) => text.replaceAll(new RegExp(`<span class="${name}">.*?</span>`, 'gs'), ''),
    html,
  );
  return without.replaceAll(/<[^>]*>/g, '').replaceAll(/\s+/g, ' ');
}
