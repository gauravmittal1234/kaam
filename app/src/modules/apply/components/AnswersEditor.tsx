'use client';

import { useState } from 'react';
import { removeAnswerAction, saveAnswersAction } from '@/app/actions/apply';
import { LakhField, Problem, useRun } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  useToast,
} from '@/components/ui';
import { parseLakh } from '@/lib/rupees';
import type { AnswersForm } from '../answers';
import styles from './apply.module.css';

/** What nearly every form asks, answered once. */
export function AnswersEditor({ initial }: { initial: AnswersForm }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const text = (name: string) => String(data.get(name) ?? '').trim();
        run(
          () =>
            saveAnswersAction({
              noticePeriodDays: text('notice') === '' ? null : Number(text('notice')),
              currentPayInr: parseLakh(text('current')),
              expectedPayInr: parseLakh(text('expected')),
              workPermission: text('permission'),
              relocation: text('relocation'),
            }),
          () => toast('Saved. Every form gets these.'),
        );
      }}
    >
      <Card data-edge>
        <CardBody className={styles.form}>
          <div className={styles.pair}>
            <Field
              label="Notice period"
              name="notice"
              inputMode="numeric"
              after="days"
              maxLength={3}
              defaultValue={initial.noticePeriodDays ?? ''}
              hint="0 when you can join at once."
            />
            <Field
              label="Willing to move"
              name="relocation"
              maxLength={200}
              defaultValue={initial.relocation}
              placeholder="Yes, to Pune or Bengaluru"
            />
            <LakhField label="Current pay a year" name="current" rupees={initial.currentPayInr} />
            <LakhField
              label="Expected pay a year"
              name="expected"
              rupees={initial.expectedPayInr}
            />
          </div>
          <Field
            label="Right to work"
            name="permission"
            maxLength={200}
            defaultValue={initial.workPermission}
            placeholder="Indian citizen, no visa needed"
          />
          <p className={styles.quiet}>
            Goes only on forms that ask, for jobs you approve. The least you accept is never told.
          </p>
          <Problem error={error} />
          <div className={styles.deskActs}>
            <Button type="submit" variant="primary" busy={pending}>
              Save
            </Button>
          </div>
        </CardBody>
      </Card>
      <ActionBar isPhoneOnly>
        <Button type="submit" variant="primary" busy={pending}>
          Save
        </Button>
      </ActionBar>
    </form>
  );
}

/** What single forms asked, and the person said to use again. */
export function SavedAnswers({ answers }: { answers: { question: string; answer: string }[] }) {
  const { pending, error, run } = useRun();
  const [going, setGoing] = useState<string | null>(null);
  if (answers.length === 0) return null;
  return (
    <Card data-edge>
      <CardHeader title="Used again when asked" />
      <dl className={styles.answers}>
        {answers.map(({ question, answer }) => (
          <div key={question}>
            <dt>{question}</dt>
            <dd>{answer}</dd>
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              busy={pending && going === question}
              aria-label={`Forget the answer to: ${question}`}
              title="Forget"
              onClick={() => {
                setGoing(question);
                run(() => removeAnswerAction(question));
              }}
            >
              <Icon name="trash" size="sm" />
            </Button>
          </div>
        ))}
      </dl>
      <Problem error={error} />
    </Card>
  );
}
