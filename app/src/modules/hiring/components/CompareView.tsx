import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Badge, Card, PageHeader, Stack } from '@/components/ui';
import { sharedTextInFull } from '@/lib/shared-facts';
import { shownName } from '@/lib/shown-name';
import { backgroundOf, backgroundText } from '../background';
import type { Compared, Comparison } from '../compare';
import { compareHref } from '../compare-rules';
import { STAGE_TONE } from '../format';
import { nextMove } from '../next-move';
import { spreadOf } from '../scorecard-rules';
import { backedClaims, ideaOf, openingOf } from '../sent-text';
import { STAGE_LABEL } from '../types';
import { answerText } from './Answers';
import styles from './compare.module.css';
import { cardsIn, ScoreLine } from './Scores';

/**
 * Two to four people for one role, one question per row. They stand in the order they were
 * picked, and nothing on the page says who is better: that is for the team.
 */
export function CompareView({ comparison }: { comparison: Comparison }) {
  const { people, criteria, roleId, roleTitle } = comparison;
  const questions = new Map(
    people.flatMap(({ application }) =>
      application.answers.map((answer) => [answer.questionId, answer.prompt] as const),
    ),
  );
  const isScored = people.some(({ desk }) => desk.othersIn > 0 || desk.own !== null);
  const row = (title: string, cell: (person: Compared) => ReactNode, hint?: string) => (
    <section key={title} className={styles.row} aria-label={title}>
      <h2>
        {title}
        {hint ? <small>{hint}</small> : null}
      </h2>
      {people.map((person) => (
        <div key={person.application.applicationId} className={styles.cell}>
          <p className={styles.whose}>{person.application.candidateName}</p>
          {cell(person)}
        </div>
      ))}
    </section>
  );
  const none = (text: string) => <p className={styles.none}>{text}</p>;
  return (
    <Stack>
      <PageHeader
        back={{ href: `/hiring/applicants?role=${roleId}`, label: 'Applicants' }}
        title="Side by side"
        subtitle={`${people.length} people for ${roleTitle}, in the order you picked them.`}
      />
      <Card className={styles.table} data-testid="comparison" data-people={people.length}>
        <header className={styles.heads}>
          <span />
          {people.map(({ application }) => (
            <div key={application.applicationId}>
              <Avatar name={application.candidateName} size="lg" />
              <Link href={`/hiring/applications/${application.applicationId}`}>
                {application.candidateName}
              </Link>
              {people.length > 2 ? (
                <Link
                  className={styles.drop}
                  href={compareHref(
                    people
                      .map((each) => each.application.applicationId)
                      .filter((id) => id !== application.applicationId),
                  )}
                >
                  Take off
                  <span className="visually-hidden"> {application.candidateName}</span>
                </Link>
              ) : null}
            </div>
          ))}
        </header>
        {row('Their idea', ({ application }) => (
          <>
            <p className={styles.idea}>{ideaOf(application)}</p>
            <p className={styles.quiet}>{openingOf(application.caseStudyBody)}</p>
          </>
        ))}
        {row(
          'Proof',
          ({ application }) => {
            const claims = backedClaims(application, 2);
            return claims.length === 0 ? (
              none('Nothing in the pitch is also in the resume')
            ) : (
              <ul className={styles.claims}>
                {claims.map(({ claim }) => (
                  <li key={claim}>{claim}</li>
                ))}
              </ul>
            );
          },
          'Their words, also in their resume',
        )}
        {row('Background', ({ application }) => {
          const background = backgroundText(backgroundOf(application.resumeBody));
          return (
            <>
              <p>{shownName(background.join(' · ')) || 'The resume gives no job'}</p>
              <p className={styles.quiet}>{sharedTextInFull(application.shared).join(' · ')}</p>
            </>
          );
        })}
        {[...questions].map(([id, prompt]) =>
          row(prompt, ({ application }) => {
            const answer = application.answers.find(({ questionId }) => questionId === id);
            return answer ? (
              <p className={answer.kind === 'text' ? undefined : styles.fact}>
                {answerText(answer)}
              </p>
            ) : (
              none('Not asked when they applied')
            );
          }),
        )}
        {criteria.length > 0 && isScored
          ? criteria.map((criterion) =>
              row(
                criterion.name,
                ({ application, desk }) => {
                  const cards = cardsIn(desk);
                  if (cards.length === 0) {
                    return (
                      <p className={styles.none}>
                        {desk.othersIn > 0 ? `${desk.othersIn} scored. ` : 'Nobody has scored. '}
                        <Link href={`/hiring/applications/${application.applicationId}#scores`}>
                          {desk.othersIn > 0 ? 'Score first to see' : 'Score'}
                        </Link>
                      </p>
                    );
                  }
                  const [line] = spreadOf([criterion], cards);
                  return (
                    <div data-apart={line?.view === 'apart' || undefined}>
                      <ScoreLine criterion={criterion} cards={cards} />
                      {line?.view === 'apart' ? (
                        <p className={styles.apart}>You differ here</p>
                      ) : null}
                    </div>
                  );
                },
                criterion.hint ?? undefined,
              ),
            )
          : null}
        {row('Where they are', ({ application }) => (
          <>
            <Badge tone={STAGE_TONE[application.stage]}>{STAGE_LABEL[application.stage]}</Badge>
            <p className={styles.quiet}>{nextMove(application.state).text}</p>
          </>
        ))}
        {row('Your notes', ({ application }) =>
          application.notes.length === 0 ? (
            none('No notes')
          ) : (
            <ul className={styles.notes}>
              {application.notes.slice(-3).map((note) => (
                <li key={note.id}>
                  {note.body}
                  <small>{note.isYours ? 'You' : note.authorName}</small>
                </li>
              ))}
            </ul>
          ),
        )}
      </Card>
    </Stack>
  );
}
