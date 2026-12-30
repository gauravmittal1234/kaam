'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { addKnownPersonAction } from '@/app/actions/network';
import { reach } from '@/components/forms';
import {
  Button,
  Dialog,
  Field,
  Icon,
  SelectField,
  SuggestField,
  useToast,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui';
import type { KnownFrom } from '../constants';
import type { Places } from '../known';
import styles from './word.module.css';

interface Way {
  from: KnownFrom;
  at: string | null;
  label: string;
}
const waysOf = ({ work, college }: Places): Way[] => [
  ...work.map((at): Way => ({ from: 'work', at, label: `We worked together at ${at}` })),
  ...college.map((at): Way => ({ from: 'college', at, label: `We studied together at ${at}` })),
  { from: 'work', at: null, label: 'We worked together somewhere else' },
  { from: 'college', at: null, label: 'We studied together somewhere else' },
  { from: 'friend', at: null, label: 'A friend or family' },
  { from: 'other', at: null, label: 'Another way' },
];

/**
 * A button that asks for one person the candidate knows: name, company, how they know them.
 * No email, phone or profile is asked for, and nobody is contacted.
 */
export function AddPerson({
  label = 'Add a person',
  about,
  company = '',
  at,
  places,
  companies = [],
  variant = 'outline',
  size = 'sm',
  isIconOnPhone,
}: {
  label?: ReactNode;
  /** Said after the label to a screen reader, where several buttons say the same. */
  about?: string;
  /** Filled in when the button stands at one company. */
  company?: string;
  /** The employer or college the button stands for: chosen already. */
  at?: string;
  places: Places;
  /** Companies with a job that fits, offered while typing. */
  companies?: string[];
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** In a row of a list on a phone: the plus alone, the words for a screen reader. */
  isIconOnPhone?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const ways = waysOf(places);
  const preset = at ? ways.findIndex((way) => way.at === at) : -1;
  const [isOpen, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [where, setWhere] = useState(company);
  const [way, setWay] = useState(preset < 0 ? '' : String(preset));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const open = () => {
    setName('');
    setWhere(company);
    setWay(preset < 0 ? '' : String(preset));
    setError(null);
    setOpen(true);
  };
  const save = () =>
    startTransition(async () => {
      const chosen = ways[Number(way)];
      const result = await reach(() =>
        addKnownPersonAction({
          name,
          company: where,
          knownFrom: way === '' ? null : chosen?.from,
          knownAt: chosen?.at ?? null,
        }),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast(`${name.trim()} is in your network.`);
      router.refresh();
    });

  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={isIconOnPhone ? styles.iconOnPhone : undefined}
        aria-haspopup="dialog"
        onClick={open}
        data-testid="add-person"
      >
        <Icon name="plus" size="sm" />
        <span>{label}</span>
        {about ? <span className="visually-hidden"> {about}</span> : null}
      </Button>
      <Dialog
        title="Add someone you know"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        size="small"
      >
        <form
          className={styles.form}
          onInput={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <Field
            name="person-name"
            label="Their name"
            value={name}
            maxLength={200}
            autoComplete="off"
            required
            onChange={(event) => setName(event.target.value)}
          />
          <SuggestField
            name="person-company"
            label="Where they work now"
            value={where}
            maxLength={200}
            suggestions={companies}
            required
            onChange={setWhere}
          />
          <SelectField
            name="person-way"
            label="How you know them"
            value={way}
            required
            onChange={(event) => setWay(event.target.value)}
          >
            <option value="" disabled>
              Choose one
            </option>
            {ways.map((one, index) => (
              <option key={index} value={index}>
                {one.label}
              </option>
            ))}
          </SelectField>
          <p className={styles.quiet}>
            <Icon name="lock" size="sm" />
            Only you see this. Rolish does not contact them.
          </p>
          <p role="alert" className={styles.error} hidden={!error}>
            {error}
          </p>
          <Button type="submit" variant="primary" busy={pending}>
            Add
          </Button>
        </form>
      </Dialog>
    </>
  );
}
