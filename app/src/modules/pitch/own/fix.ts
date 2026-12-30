import type { OwnDraft, OwnFix, OwnProblem } from './shape';

/** Sentence by sentence repair of a draft that was refused, without sending all of it again. */

const fold = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^[•\-*]\s+/, '')
    .replace(/[.!?]+$/, '');

function swap(text: string, { old, new: next }: OwnFix): string | null {
  if (text.includes(old))
    return text
      .replace(old, () => next)
      .replace(/\s+/g, ' ')
      .trim();
  return fold(text) === fold(old) ? next : null;
}

function walk(value: unknown, fix: OwnFix, seen: { count: number }): unknown {
  if (typeof value === 'string') {
    const next = swap(value, fix);
    if (next === null) return value;
    seen.count += 1;
    return next;
  }
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, fix, seen)).filter((item) => item !== '');
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, walk(item, fix, seen)]),
    );
  }
  return value;
}

export function applyFixes(
  draft: OwnDraft,
  fixes: OwnFix[],
): { value: unknown; problems: OwnProblem[] } {
  const { evidence, companyFacts, topics, ...documents } = draft;
  let value: unknown = documents;
  let proofs = evidence;
  const problems: OwnProblem[] = [];
  for (const fix of fixes) {
    const seen = { count: 0 };
    value = walk(value, fix, seen);
    if (seen.count === 0) {
      problems.push({
        where: 'Shape',
        sentence: fix.old,
        reason: 'This sentence is not in the draft. Copy it exactly as the problem gives it.',
        nearest: null,
      });
      continue;
    }
    const isSame = fold(fix.old) === fold(fix.new);
    const hasProof = Boolean(fix.sourceId && fix.quote);
    proofs = proofs.filter(
      (item) => fold(item.sentence) !== fold(fix.old) || (isSame && !hasProof),
    );
    if (fix.new && fix.sourceId && fix.quote) {
      proofs = [...proofs, { sentence: fix.new, sourceId: fix.sourceId, quote: fix.quote }];
    }
  }
  return {
    value: { ...(value as object), topics, companyFacts, evidence: proofs },
    problems,
  };
}

/** One text to paste into the same chat: what was refused and why, and the form of the answer. */
export function whatToFixText(problems: OwnProblem[]): string {
  const isShape = problems.some((problem) => problem.sentence === null);
  return [
    'Rolish checked the pitch you wrote and could not accept all of it.',
    ...problems.map(
      ({ where, sentence, reason, nearest }, index) =>
        `${index + 1}. ${where}${sentence ? `: “${sentence}”` : ''}\n   Why: ${reason}${
          nearest ? `\n   Nearest line, from "${nearest.sourceId}": “${nearest.line}”` : ''
        }`,
    ),
    isShape
      ? 'Write the whole JSON object again with these points put right, in one code block and nothing after it.'
      : [
          'Answer with one JSON object in a code block and nothing after it, with one entry for each point:',
          '{"fixes": [{"old": "the sentence exactly as above", "new": "the new sentence, or empty to take it out", "sourceId": "profile", "quote": "copied word for word from that source"}]}',
          'Stay close to the wording of a line in the brief. Where no line says it, take the sentence out or write it as a proposal.',
        ].join('\n'),
  ].join('\n\n');
}
