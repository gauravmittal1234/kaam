import { ButtonLink, Card, CardHeader } from '@/components/ui';
import type { FormAnswer } from '../types';
import { CopyButton } from './CopyButton';
import styles from './apply.module.css';

/** What forms ask, each with its own Copy. An empty one leads to where it is filled in. */
export function AnswersCard({ answers }: { answers: FormAnswer[] }) {
  return (
    <Card data-edge>
      <CardHeader
        title="Your answers"
        actions={
          <ButtonLink href="/ready/answers" variant="tonal" size="sm">
            Edit
          </ButtonLink>
        }
      />
      <dl className={styles.answers}>
        {answers.map(({ key, label, value }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{value ?? 'Not filled in'}</dd>
            {value === null ? (
              <ButtonLink
                href={label === 'Phone' ? '/resume' : '/ready/answers'}
                size="sm"
                variant="tonal"
                aria-label={`Add ${label}`}
              >
                Add
              </ButtonLink>
            ) : (
              <CopyButton text={value} what={label} />
            )}
          </div>
        ))}
      </dl>
    </Card>
  );
}
