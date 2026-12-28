import { applyEdits, stateOf, withState, type Applied } from './edits';
import { isAnswered } from './change';
import { reviewResume, type ReviewInput } from './engine';
import type { Edit, Finding } from './types';

/**
 * Once a person has dealt with a finding it is dealt with. When the same rule would still speak
 * up about the words they chose ("I do not have a number"), it is told to leave them be. Pure:
 * the browser works out the whole change, and sees it before it is sent.
 */
export function settle(
  input: ReviewInput,
  finding: Finding,
  edits: Edit[],
): { edits: Edit[]; result: Applied; after: ReviewInput } {
  const run = (list: Edit[]) => applyEdits(stateOf(input.source), input.settings, list);
  const next = (result: Applied): ReviewInput =>
    result.ok
      ? { ...input, settings: result.settings, source: withState(input.source, result.state) }
      : input;
  const first = run(edits);
  if (!first.ok) return { edits, result: first, after: input };
  const after = next(first);
  if (!isAnswered(finding.check)) return { edits, result: first, after };
  const again = reviewResume(after).open.find(
    (item) => item.check === finding.check && isSamePlace(item.place, finding.place),
  );
  if (!again) return { edits, result: first, after };
  const all: Edit[] = [...edits, { kind: 'aside', ids: [again.id], isAside: true }];
  const result = run(all);
  return { edits: all, result, after: next(result) };
}

/** The same spot on the resume, whatever its words are now. */
export function isSamePlace(a: Finding['place'], b: Finding['place']): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'line' && b.kind === 'line') return a.job === b.job && a.line === b.line;
  if (a.kind === 'extra' && b.kind === 'extra') {
    return a.list === b.list && a.at === b.at && a.line === b.line;
  }
  if (a.kind === 'job' && b.kind === 'job') return a.job === b.job;
  return true;
}
