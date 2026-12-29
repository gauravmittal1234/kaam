// The choice above the resume templates: which ones suit it, best first, and how that is said.
/** The ids to show for a choice, in order. No choice, or one that is not known, shows all in their own order. */
export const suited = (all, choices, choice) => choices.find((c) => c.id === choice)?.best.filter((id) => all.includes(id)) ?? all;
export const sayShown = (shown, all) => (shown === all ? `${all} types` : `${shown} of ${all} types, best first.`);
// The choices this page had before the thirty types. A link kept from then opens the nearest story.
const BEFORE = { switch: 'change', sales: 'numbers', product: 'numbers', business: 'steady', tech: 'making', design: 'making', lead: 'leading' };
/** The choice that a link asks for: "#for-sales" gives "numbers". */
export const askedFor = (hash) => { const id = hash.replace(/^#for-/, ''); return hash === id ? null : BEFORE[id] ?? id; };
