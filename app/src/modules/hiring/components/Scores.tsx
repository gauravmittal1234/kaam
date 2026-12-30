import type { ReactNode } from 'react';
import { Avatar, Icon } from '@/components/ui';
import { SCORE_LABEL, SCORES, spreadOf, spreadText } from '../scorecard-rules';
import type { Criterion, Scorecard, ScorecardDesk } from '../scorecards';
import { CriteriaButton } from './CriteriaEditor';
import { ScorecardForm } from './ScorecardForm';
import styles from './scores.module.css';

/** The cards the reader may see: their own once it is in, and with it everybody else's. */
export const cardsIn = ({ own, others }: Pick<ScorecardDesk, 'own' | 'others'>): Scorecard[] =>
  own?.submittedAt ? [own, ...others] : [];

const nameOf = (card: Scorecard) => (card.isYou ? 'You' : card.authorName);

/**
 * Who gave which score for one thing, as places on a line from "Not seen" to "Strong". It is the
 * spread that says something, so nothing is added up.
 */
export function ScoreLine({ criterion, cards }: { criterion: Criterion; cards: Scorecard[] }) {
  const given = cards.flatMap((card) => {
    const score = card.scores.find(({ criterionId }) => criterionId === criterion.id)?.score;
    return score ? [{ card, score }] : [];
  });
  if (given.length === 0) return <p className={styles.nobody}>Nobody scored this</p>;
  return (
    <ol className={styles.line}>
      {SCORES.map((score) => {
        const here = given.filter((each) => each.score === score);
        return (
          <li key={score} data-here={here.length > 0 || undefined}>
            <span aria-hidden="true">
              {here.map(({ card }, index) => (
                <Avatar key={index} name={card.authorName} size="sm" />
              ))}
            </span>
            <small aria-hidden="true">{SCORE_LABEL[score]}</small>
            {here.length > 0 ? (
              <span className="visually-hidden">
                {SCORE_LABEL[score]}: {here.map(({ card }) => nameOf(card)).join(', ')}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Scoring one applicant: agree what to look for, score alone, then read each other. */
export function ScoresPart({
  applicationId,
  roleId,
  candidateName,
  desk,
  left,
}: {
  applicationId: number;
  roleId: number;
  candidateName: string;
  desk: ScorecardDesk;
  /** How many more roles can have one, where that is counted. */
  left?: ReactNode;
}) {
  const { criteria, own, othersIn } = desk;
  if (criteria.length === 0) {
    return (
      <div className={styles.start} data-testid="scores-start">
        <h3>Score people on the same things</h3>
        <ol>
          <li>Agree on three to six things this role needs.</li>
          <li>Each of you scores {candidateName} alone, with what you saw.</li>
          <li>Then you see where you agree, and where to talk.</li>
        </ol>
        <CriteriaButton roleId={roleId} criteria={[]} />
        {left}
      </div>
    );
  }
  if (!own?.submittedAt) {
    return (
      <ScorecardForm
        applicationId={applicationId}
        criteria={criteria}
        draft={own?.scores ?? []}
        othersIn={othersIn}
      />
    );
  }
  const cards = cardsIn(desk);
  const spread = spreadOf(criteria, cards);
  return (
    <div className={styles.summary} data-testid="scores-summary">
      <p className={styles.verdict}>{spreadText(spread)}</p>
      <ul>
        {criteria.map((criterion, index) => {
          const said = cards.flatMap((card) => {
            const mine = card.scores.find(({ criterionId }) => criterionId === criterion.id);
            return mine?.score ? [{ card, ...mine }] : [];
          });
          return (
            <li key={criterion.id} data-view={spread[index]?.view}>
              <h3>
                {criterion.name}
                {spread[index]?.view === 'apart' ? <b>You differ</b> : null}
              </h3>
              <ScoreLine criterion={criterion} cards={cards} />
              {said.length > 0 ? (
                <details>
                  <summary>
                    {said.length === 1 ? 'What was seen' : 'What each of you saw'}
                    <Icon name="down" size="sm" />
                  </summary>
                  {said.map(({ card, score, evidence }, at) => (
                    <p key={at}>
                      <b>
                        {nameOf(card)}, {SCORE_LABEL[score as 1 | 2 | 3 | 4].toLowerCase()}:
                      </b>{' '}
                      {evidence}
                    </p>
                  ))}
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className={styles.small}>
        No total on purpose: people are not a number. {candidateName} never sees this.
      </p>
    </div>
  );
}
