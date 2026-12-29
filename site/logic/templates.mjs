// The choice above the resume templates: which ones suit it, best first, and how that is said.
/** The ids to show for a choice, in order. No choice, or one that is not known, shows all in their own order. */
export const suited = (all, choices, choice) => choices.find((c) => c.id === choice)?.best.filter((id) => all.includes(id)) ?? all;
export const sayShown = (shown, all) => (shown === all ? `${all} templates` : `${shown} of ${all} templates, best first`);
