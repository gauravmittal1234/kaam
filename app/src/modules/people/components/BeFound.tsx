'use client';

import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import {
  blockCompanyAction,
  setFindingAction,
  setNoticeShownAction,
  unblockCompanyAction,
} from '@/app/actions/people';
import { Problem, reach, useRun } from '@/components/forms';
import { Button, Field, Icon, useToast } from '@/components/ui';
import styles from './be-found.module.css';

/** The one switch. It saves by itself, and off works from the next search on. */
export function FindingSwitch({ isOn }: { isOn: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(isOn);
  const [error, setError] = useState<string | null>(null);
  const change = (next: boolean) =>
    start(async () => {
      show(next);
      setError(null);
      const result = await reach(() => setFindingAction(next));
      if (!result.ok) return setError(result.error);
      toast(next ? 'Hiring teams can find you now.' : 'Off. No hiring team can find you.');
      router.refresh();
    });
  return (
    <div className={styles.main} data-on={shown || undefined}>
      <label className={styles.switch}>
        <span>
          <b>Let hiring teams find me</b>
          <small>
            {shown ? 'On. Turn it off whenever you like.' : 'Off. Nobody can find you.'}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          data-testid="finding-switch"
          checked={shown}
          onChange={(event) => change(event.target.checked)}
        />
        <i aria-hidden="true" />
      </label>
      <Problem error={error} />
    </div>
  );
}

export function NoticeSwitch({ isOn, text }: { isOn: boolean; text: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(isOn);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <label className={styles.switch}>
        <span>
          Show my notice period
          <small>{text}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={shown}
          onChange={(event) => {
            const next = event.target.checked;
            start(async () => {
              show(next);
              setError(null);
              const result = await reach(() => setNoticeShownAction(next));
              if (!result.ok) return setError(result.error);
              router.refresh();
            });
          }}
        />
        <i aria-hidden="true" />
      </label>
      <Problem error={error} />
    </>
  );
}

/** Companies that never see them. Earlier employers are one press away. */
export function HiddenFrom({
  always,
  blocked,
  earlier,
}: {
  /** Hidden without asking: where they work now, and their own work address. */
  always: string[];
  blocked: { id: number; name: string }[];
  earlier: string[];
}) {
  const [name, setName] = useState('');
  const { pending, error, run, setError } = useRun();
  const add = (company: string) =>
    run(
      () => blockCompanyAction(company),
      () => setName(''),
    );
  return (
    <div className={styles.hidden} data-testid="hidden-from">
      {always.length + blocked.length > 0 ? (
        <ul className={styles.companies}>
          {always.map((each) => (
            <li key={each}>
              <Icon name="lock" size="sm" />
              <span>{each}</span>
              <small>
                {each.startsWith('Anyone at ') ? 'From your email' : 'Where you work now'}
              </small>
            </li>
          ))}
          {blocked.map((each) => (
            <li key={each.id}>
              <Icon name="lock" size="sm" />
              <span>{each.name}</span>
              <Button
                size="sm"
                variant="quiet"
                disabled={pending}
                aria-label={`Stop hiding from ${each.name}`}
                onClick={() => run(() => unblockCompanyAction(each.id))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className={styles.add}
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) add(name);
        }}
      >
        <Field
          label="Hide from another company"
          name="company"
          placeholder="Its name or website"
          maxLength={200}
          autoComplete="off"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
        <Button type="submit" busy={pending} disabled={name.trim() === ''}>
          Hide
        </Button>
      </form>
      <Problem error={error} />
      {earlier.length > 0 ? (
        <div className={styles.earlier}>
          <p>You worked here before. Hide from them too?</p>
          {earlier.map((each) => (
            <button key={each} type="button" disabled={pending} onClick={() => add(each)}>
              <Icon name="plus" size="sm" />
              {each}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
