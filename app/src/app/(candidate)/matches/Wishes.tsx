'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Problem, useRun } from '@/components/forms';
import {
  BarPart,
  Button,
  ButtonLink,
  Field,
  Icon,
  TagInput,
  useToast,
  takeTyped,
  type KnownWords,
} from '@/components/ui';
import { payProblem } from '@/lib/pay-figures';
import { parseLakh } from '@/lib/rupees';
import { PLACE_WORDS } from '@/modules/roles/place';
import { changeWishAction } from './change-wish';
import styles from './wishes.module.css';

const PLACES = ['Bengaluru', 'Mumbai', 'Delhi NCR', 'Hyderabad', 'Pune', 'Chennai', 'Remote'];
const isRemoteWord = (place: string) => place.trim().toLowerCase() === 'remote';
/** Remote stands among the places here. */
const WHERE: KnownWords = {
  ...PLACE_WORDS,
  read: (typed) => (isRemoteWord(typed) ? 'Remote' : PLACE_WORDS.read(typed)),
  offer: (typed) =>
    typed.length > 1 && 'remote'.startsWith(typed.trim().toLowerCase())
      ? [{ name: 'Remote', note: null }]
      : PLACE_WORDS.offer(typed),
};

type Wish =
  | { roleTitles: string[] }
  | { locations: string[]; isOpenToRemote: boolean }
  | { minimumPayInr: number | null };

const firstOf = ([first, ...rest]: string[], none: string) =>
  first ? (rest.length > 0 ? `${first} +${rest.length}` : first) : none;

/**
 * What Rolish looks for, in the head of the page and away from the filters, which only narrow the
 * list. A press opens the roles, the places and the least pay, each changed right there. The least
 * pay is private: the page knows only whether there is one.
 */
export function Wishes({
  roles,
  places,
  isRemote,
  hasMinimum,
  most,
}: {
  roles: string[];
  places: string[];
  isRemote: boolean;
  hasMinimum: boolean;
  /** As many as may be kept of each. */
  most: number;
}) {
  const where = [...places, ...(isRemote ? ['Remote'] : [])];
  return (
    <BarPart
      name="Looking for"
      icon="sliders"
      value={`${firstOf(roles, 'Any role')} · ${firstOf(where, 'Anywhere')}`}
      isAtEnd
      isNamed
    >
      <p className={styles.about}>Your jobs are picked by this.</p>
      <Part name="Roles" value={roles.join(', ') || 'Any role'}>
        <Words
          key={roles.join()}
          title="Roles you want"
          noun="role"
          start={roles}
          most={most}
          placeholder="For example, Product Manager"
          wish={(roleTitles) => ({ roleTitles })}
          done="Roles saved."
        />
      </Part>
      <Part name="Places" value={where.join(', ') || 'Anywhere'}>
        <Words
          key={where.join()}
          title="Where you want to work"
          noun="place"
          start={where}
          most={most}
          placeholder="Type a city or a country"
          known={WHERE}
          suggestions={PLACES}
          wish={(all) => ({
            locations: all.filter((place) => !isRemoteWord(place)),
            isOpenToRemote: all.some(isRemoteWord),
          })}
          done="Places saved."
        />
      </Part>
      <Part name="Least pay" value={hasMinimum ? 'Set. Only you see it' : 'Not set'}>
        <LeastPay key={String(hasMinimum)} hasMinimum={hasMinimum} />
      </Part>
      <ButtonLink href="/preferences" size="sm" variant="tonal" className={styles.every}>
        All preferences
      </ButtonLink>
    </BarPart>
  );
}

/** One line of the panel: what it is now. A press opens it, and closes the one that was open. */
function Part({ name, value, children }: { name: string; value: string; children: ReactNode }) {
  return (
    <details name="wish" className={styles.part}>
      <summary>
        <span>{name}</span>
        <b>{value}</b>
        <Icon name="down" size="sm" />
      </summary>
      {children}
    </details>
  );
}

/** One question with its answer and a button to keep it. It closes when it is kept. */
function Ask({
  wish,
  done,
  children,
  also,
}: {
  /** What is to be kept, or the words for what is wrong. */
  wish: () => Wish | string;
  done: string;
  children: (wrong: string | null) => ReactNode;
  /** A second thing to do with it, such as taking it off. */
  also?: { label: string; wish: Wish; done: string } | undefined;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const toast = useToast();
  const keep = (change: Wish, said: string) =>
    run(
      () => changeWishAction(change),
      () => {
        form.current?.closest<HTMLElement>('[popover]')?.hidePopover();
        toast(`${said} Your matches are being worked out again.`);
      },
    );
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const change = wish();
    if (typeof change === 'string') return setWrong(change);
    setWrong(null);
    keep(change, done);
  };
  return (
    <form ref={form} className={styles.ask} onSubmit={onSubmit} noValidate>
      {children(wrong)}
      <Problem error={error} />
      <div className={styles.do}>
        <Button type="submit" variant="primary" busy={pending}>
          Save
        </Button>
        {also ? (
          <Button variant="ghost" disabled={pending} onClick={() => keep(also.wish, also.done)}>
            {also.label}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function Words({
  title,
  noun,
  start,
  most,
  placeholder,
  suggestions,
  known,
  wish,
  done,
}: {
  title: string;
  noun: string;
  start: string[];
  most: number;
  placeholder: string;
  suggestions?: readonly string[];
  known?: KnownWords;
  wish: (values: string[]) => Wish;
  done: string;
}) {
  const [values, setValues] = useState(start);
  const [typed, setTyped] = useState('');
  return (
    <Ask
      done={done}
      wish={() => {
        // What still stands in the box counts too.
        const { values: all, left } = takeTyped(values, typed, most, known);
        if (left && known) return known.unknown(left);
        return all.length === 0 ? `Add at least one ${noun}.` : wish(all);
      }}
    >
      {(wrong) => (
        <TagInput
          label={title}
          noun={noun}
          values={values}
          onChange={setValues}
          typed={typed}
          onTyped={setTyped}
          max={most}
          placeholder={placeholder}
          suggestions={suggestions}
          known={known}
          error={wrong}
        />
      )}
    </Ask>
  );
}

function LeastPay({ hasMinimum }: { hasMinimum: boolean }) {
  const [typed, setTyped] = useState('');
  return (
    <Ask
      done="Least pay saved."
      wish={() => {
        const minimumPayInr = parseLakh(typed);
        if (minimumPayInr === null) return 'Enter pay in lakh a year, like 42 or 42.5.';
        return payProblem('year', minimumPayInr) ?? { minimumPayInr };
      }}
      also={
        hasMinimum
          ? { label: 'Take it off', wish: { minimumPayInr: null }, done: 'Least pay taken off.' }
          : undefined
      }
    >
      {(wrong) => (
        <>
          <Field
            name="least-pay"
            label={hasMinimum ? 'A new least pay, in lakh a year' : 'Least pay, in lakh a year'}
            inputMode="decimal"
            autoComplete="off"
            placeholder="42"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            error={wrong ?? undefined}
          />
          <p className={styles.private}>
            <Icon name="lock" size="sm" />
            Only you see this. Jobs that pay less are left out.
          </p>
        </>
      )}
    </Ask>
  );
}
