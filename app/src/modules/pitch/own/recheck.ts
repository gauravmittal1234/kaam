import type { PitchContext } from '../context';
import type { ClaimRow, VersionRow } from '../queries';
import type { CheckResult, UnitRef } from '../types';
import { checkByRule } from './check';

/**
 * The check again after the candidate edited a pitch by their own AI: by rule, with the quotes
 * that are on file. What nothing backs is marked, and their words stay.
 */
export function recheckByRule(
  units: UnitRef[],
  versions: VersionRow[],
  onFile: ClaimRow[],
  context: PitchContext,
): CheckResult {
  const evidence = onFile.flatMap(({ sentence, quote }) =>
    // The source is found by the quote.
    quote ? [{ sentence, sourceId: '', quote }] : [],
  );
  const titles = new Set(versions.map((version) => version.title ?? ''));
  const { claims, refused, unchecked } = checkByRule(units, titles, evidence, [], context);
  return {
    claims: [
      ...claims,
      ...refused.map(({ unit }) => ({
        doc: unit.doc,
        sentence: unit.text,
        claim: unit.text.replace(/^•\s+/, '').slice(0, 600),
        sourceKind: null,
        sourceLabel: null,
        sourceUrl: null,
        sourceFetchedAt: null,
        quote: null,
        status: 'no_evidence' as const,
        checkedBy: 'rule' as const,
      })),
    ],
    uncovered: unchecked,
  };
}
