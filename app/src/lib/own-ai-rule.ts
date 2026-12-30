/**
 * When a pitch written by the person's own AI is counted against their plan: the three answers the
 * setting OWN_AI_PITCHES_COUNT takes. Safe to import from client components.
 */
export const OWN_AI_RULES = ['never', 'without_pass', 'always'] as const;
export type OwnAiRule = (typeof OWN_AI_RULES)[number];
