'use client';

import { useState, type ReactNode } from 'react';
import { Avatar, Button, ButtonLink, Card, CardHeader } from '@/components/ui';
import type { KnownFrom, RoleGroup } from '../constants';
import { knownText } from '../message';
import { ConnectionNote, type NoteRole } from './ConnectionNote';
import styles from './network.module.css';

export interface KnownPerson {
  id: number;
  name: string;
  firstName: string;
  position: string | null;
  profileUrl: string | null;
  isInLatestExport: boolean;
  roleGroup?: RoleGroup;
  knownFrom?: KnownFrom | null;
  knownAt?: string | null;
}

/** A note that has just opened: on screen as a whole where it fits, ready to type in. */
function showNote(note: HTMLDivElement | null) {
  if (!note) return;
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  note.querySelector('textarea')?.focus({ preventScroll: true });
  note.closest('li')?.scrollIntoView({ block: 'nearest', behavior: isStill ? 'auto' : 'smooth' });
}

/** Not worth a press for one more. */
const FIRST = 3;

/**
 * "You know N people at this company": the candidate's own connections whose company
 * name is this company's. Shown only to the candidate, on a role or a pitch.
 */
export function KnownPeopleCard({
  companyId,
  companyName,
  total,
  people,
  role,
  add,
}: {
  companyId: number;
  /** As the company is written on Rolish. */
  companyName: string;
  total: number;
  people: KnownPerson[];
  role?: NoteRole | null;
  /** A button to add somebody else there. */
  add?: ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [isAll, setAll] = useState(false);
  if (total === 0) return null;
  // Someone in hiring knows how to pass a resume on, so they come first.
  const sorted = people.toSorted(
    (a, b) => Number(b.roleGroup === 'recruiting') - Number(a.roleGroup === 'recruiting'),
  );
  const shown = isAll || people.length <= FIRST + 1 ? sorted : sorted.slice(0, FIRST);
  return (
    <Card data-testid="known-people">
      <CardHeader
        title={`You know ${total.toLocaleString('en-IN')} ${total === 1 ? 'person' : 'people'} at this company`}
        subtitle="From your own network. Only you can see this."
        actions={add}
      />
      <ul className={styles.list} aria-label={`People you know at ${companyName}`}>
        {shown.map((person) => (
          <li key={person.id} className={styles.knownRow} data-testid="known-person">
            <div className={styles.known}>
              <Avatar name={person.name} />
              <div className={styles.personMain}>
                <p className={styles.personName}>{person.name}</p>
                <p className={styles.small}>
                  {person.knownFrom
                    ? knownText(person.knownFrom, person.knownAt ?? null)
                    : (person.position ?? 'Job title not known')}
                </p>
                {!person.isInLatestExport ? (
                  <p className={styles.small}>No longer in your export</p>
                ) : null}
              </div>
              <Button
                size="sm"
                aria-expanded={open === person.id}
                onClick={() => setOpen(open === person.id ? null : person.id)}
              >
                Write a note
                <span className="visually-hidden"> to {person.name}</span>
              </Button>
            </div>
            {open === person.id ? (
              <div ref={showNote}>
                <ConnectionNote target={person} role={role} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {shown.length < people.length ? (
        <div className={styles.rest}>
          <Button size="sm" onClick={() => setAll(true)}>
            Show {people.length - shown.length} more
          </Button>
        </div>
      ) : null}
      {total > people.length && shown.length === people.length ? (
        <div className={styles.pager}>
          <span className={styles.small}>
            Showing {people.length} of {total.toLocaleString('en-IN')}.
          </span>
          <ButtonLink href={`/network?companyId=${companyId}`} size="sm">
            See all in Network
          </ButtonLink>
        </div>
      ) : null}
    </Card>
  );
}
