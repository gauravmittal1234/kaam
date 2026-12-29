'use client';

import { useState } from 'react';
import { saveScorecardAction } from '@/app/actions/scorecards';
import { Problem, useRun } from '@/components/forms';
import { Button, TextAreaField, useToast } from '@/components/ui';
import { EVIDENCE_LIMIT, SCORE_LABEL, SCORE_MEANS, SCORES } from '../scorecard-rules';
import type { CardScore, Criterion } from '../scorecards';
import styles from './scores.module.css';

/** One interviewer's own card. A draft is theirs alone; handed in, it stands. */
export function ScorecardForm({
  applicationId,
  criteria,
  draft,
  othersIn,
}: {
  applicationId: number;
  criteria: Criterion[];
  draft: CardScore[];
  othersIn: number;
}) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  const [scores, setScores] = useState<CardScore[]>(() =>
    criteria.map(
      ({ id }) =>
        draft.find(({ criterionId }) => criterionId === id) ?? {
          criterionId: id,
          score: null,
          evidence: '',
        },
    ),
  );
  const set = (at: number, change: Partial<CardScore>) =>
    setScores(scores.map((each, index) => (index === at ? { ...each, ...change } : each)));
  const given = scores.filter(({ score }) => score !== null).length;
  return (
    <form
      className={styles.form}
      data-testid="scorecard-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => saveScorecardAction(applicationId, scores, true),
          () => toast('Handed in.'),
        );
      }}
    >
      <p className={styles.sealed} data-testid="scores-sealed">
        {othersIn === 0
          ? 'You are the first to score. The others see yours only after they hand in their own.'
          : `${othersIn === 1 ? 'One colleague has' : `${othersIn} colleagues have`} scored. You see theirs after you hand in yours, so that each view is your own.`}
      </p>
      {criteria.map(({ id, name, hint }, index) => {
        const { score, evidence } = scores[index] as CardScore;
        return (
          <fieldset key={id} className={styles.thing}>
            <legend>{name}</legend>
            {hint ? <p>{hint}</p> : null}
            <div className={styles.scale}>
              {SCORES.map((each) => (
                <label key={each} title={SCORE_MEANS[each]}>
                  <input
                    type="radio"
                    name={`score-${id}`}
                    value={each}
                    checked={score === each}
                    onChange={() => set(index, { score: each })}
                  />
                  {SCORE_LABEL[each]}
                </label>
              ))}
            </div>
            {score === null ? null : (
              <>
                <p className={styles.means}>{SCORE_MEANS[score as 1 | 2 | 3 | 4]}</p>
                <TextAreaField
                  label={`What you saw or heard: ${name}`}
                  hideLabel
                  name={`evidence-${id}`}
                  rows={2}
                  maxLength={EVIDENCE_LIMIT}
                  placeholder="What did you see or hear?"
                  value={evidence}
                  onChange={(event) => set(index, { evidence: event.target.value })}
                />
              </>
            )}
          </fieldset>
        );
      })}
      <Problem error={error} />
      <div className={styles.foot}>
        <Button type="submit" variant="primary" busy={pending} disabled={given === 0}>
          Hand in my scores
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            run(
              () => saveScorecardAction(applicationId, scores, false),
              () => toast('Kept as a draft. Only you see it.'),
            )
          }
        >
          Keep as draft
        </Button>
        <span>
          {given} of {criteria.length} scored
        </span>
      </div>
      <p className={styles.small}>
        Leave out what did not come up. Once handed in, your card stands. The candidate never sees
        it.
      </p>
    </form>
  );
}
