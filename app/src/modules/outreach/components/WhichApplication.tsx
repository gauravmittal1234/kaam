'use client';

import { useState } from 'react';
import { SelectField } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import {
  applicationInText,
  atCompanyInText,
  nextInTurn,
  sameApplication,
  type ApplicationChoice,
  type Names,
} from '../application-choice';

const NONE = 'none';

export interface Which {
  /** The application chosen. Null: none of these, or none chosen yet. */
  pitchId: number | null;
  /** Company and role are asked for: it belongs to no application here. */
  isNone: boolean;
  /** There is something to choose from. */
  hasChoice: boolean;
  applications: ApplicationChoice[];
  value: string;
  choose: (value: string) => void;
  /**
   * What was pasted can say which one it is, until they have chosen themself. A company it gives
   * that none of them is at makes it none of these. Says whether it is none of these now.
   */
  readText: (text: string, company?: string) => boolean;
  reset: () => void;
}

/**
 * Which application an interview or an offer typed in belongs to, so that one application is
 * never two rows. The likely one is chosen already.
 */
export function useWhichApplication({
  applications = [],
  kind,
  current,
}: {
  applications?: ApplicationChoice[];
  kind: 'interview' | 'offer';
  current?: Names & { pitchId: number | null };
}): Which {
  const linked = current?.pitchId ?? null;
  const all =
    current && linked !== null && !applications.some((each) => each.pitchId === linked)
      ? // It has ended since: still where this belongs.
        [...applications, { ...current, pitchId: linked, stage: 'closed' as const }]
      : applications;
  const likely = () => {
    if (linked !== null) return String(linked);
    if (current) return String(sameApplication(all, current)?.pitchId ?? NONE);
    return String(nextInTurn(all, kind)?.pitchId ?? '');
  };
  const [value, setValue] = useState(likely);
  const [isTheirs, setTheirs] = useState(false);
  const hasChoice = all.length > 0;
  return {
    applications: all,
    hasChoice,
    value,
    pitchId: /^\d+$/.test(value) ? Number(value) : null,
    isNone: !hasChoice || value === NONE,
    choose: (next) => {
      setTheirs(true);
      setValue(next);
    },
    readText: (text, company) => {
      const found = isTheirs ? null : applicationInText(all, text);
      const isElsewhere = !isTheirs && !!company && atCompanyInText(all, text).length === 0;
      const next = found ? String(found.pitchId) : isElsewhere ? NONE : value;
      setValue(next);
      return !hasChoice || next === NONE;
    },
    reset: () => {
      setTheirs(false);
      setValue(likely());
    },
  };
}

export function WhichApplicationField({ which }: { which: Which }) {
  if (!which.hasChoice) return null;
  return (
    <SelectField
      label="Which application?"
      name="application"
      required
      value={which.value}
      hint={which.isNone ? 'It gets a row of its own in Applications.' : undefined}
      onChange={(event) => which.choose(event.target.value)}
    >
      {which.value === '' ? <option value="">Choose one</option> : null}
      {which.applications.map((each) => (
        <option key={each.pitchId} value={each.pitchId}>
          {shownName(each.companyName)}: {each.roleTitle}
        </option>
      ))}
      <option value={NONE}>None of these</option>
    </SelectField>
  );
}
