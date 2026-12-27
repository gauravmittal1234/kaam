import type { ReactNode } from 'react';

/** "Discard it? You cannot get it back." as a title and what comes after it. */
export function splitQuestion(question: ReactNode): { title: string | null; rest: ReactNode } {
  if (typeof question !== 'string') return { title: null, rest: question };
  const match = /^([^.?!]{1,90}\?)(?:\s+([\s\S]+))?$/.exec(question.trim());
  if (!match) return { title: null, rest: question };
  return { title: match[1] as string, rest: match[2] ?? null };
}
