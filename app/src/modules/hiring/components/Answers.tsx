import { Card, CardHeader } from '@/components/ui';
import type { AnswerView } from '../questions';
import styles from './questions.module.css';

/** An answer as it is read: "Yes", not "yes". */
export const answerText = ({ kind, answer }: Pick<AnswerView, 'kind' | 'answer'>): string =>
  kind === 'yes_no'
    ? answer === 'yes'
      ? 'Yes'
      : 'No'
    : kind === 'number'
      ? Number(answer).toLocaleString('en-IN')
      : answer;

/** What they answered to the questions of the role. Their own words: shown as text only. */
export function Answers({ answers }: { answers: AnswerView[] }) {
  if (answers.length === 0) return null;
  return (
    <Card data-testid="application-answers">
      <CardHeader title="Their answers" subtitle="To the questions this role asks." />
      <dl className={styles.answers}>
        {answers.map((each) => (
          <div key={each.questionId} data-long={each.kind === 'text' || undefined}>
            <dt>{each.prompt}</dt>
            <dd>{answerText(each)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
