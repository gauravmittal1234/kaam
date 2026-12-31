'use client';

import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Problem, useRun } from '@/components/forms';
import {
  Bar,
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

/**
 * What the list is made from, as a bar: the roles, the places and the least pay. Each is pressed
 * and changed right here. The least pay is private: the page knows only whether there is one.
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
    <Bar label="What you look for">
      <BarPart
        name="Roles you want"
        icon="briefcase"
        isGrowing
        value={roles[0] ?? 'Any role'}
        more={Math.max(0, roles.length - 1)}
        isEmpty={roles.length === 0}
      >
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
      </BarPart>
      <BarPart
        name="Where"
        icon="pin"
        isGrowing
        value={where.slice(0, 3).join(', ') || 'Anywhere'}
        more={Math.max(0, where.length - 3)}
        isEmpty={where.length === 0}
      >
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
      </BarPart>
      <BarPart
        name="Pay"
        icon="rupee"
        value={hasMinimum ? 'Least pay is set' : 'Add least pay'}
        isEmpty={!hasMinimum}
        isAtEnd
      >
        <LeastPay key={String(hasMinimum)} hasMinimum={hasMinimum} />
      </BarPart>
    </Bar>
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
        <ButtonLink href="/preferences" variant="ghost">
          All preferences
        </ButtonLink>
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
