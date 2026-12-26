'use client';

import { useState } from 'react';
import { Badge, Button, ButtonLink, Card, CardHeader } from '@/components/ui';
import { ConnectionNote } from './ConnectionNote';
import styles from './network.module.css';

export interface KnownPerson {
  id: number;
  name: string;
  firstName: string;
  position: string | null;
  profileUrl: string | null;
  isInLatestExport: boolean;
}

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
}: {
  companyId: number;
  companyName: string;
  total: number;
  people: KnownPerson[];
  role?: { title: string; companyName: string } | null;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (total === 0) return null;
  return (
    <Card data-testid="known-people">
      <CardHeader
        title={`You know ${total.toLocaleString('en-IN')} ${total === 1 ? 'person' : 'people'} at this company`}
        subtitle={`From the connections file you uploaded: people whose company is ${companyName}. Only you can see this.`}
      />
      <ul className={styles.list} aria-label={`People you know at ${companyName}`}>
        {people.map((person) => (
          <li key={person.id} data-testid="known-person">
            <div className={styles.person}>
              <div className={styles.personMain}>
                <span className={styles.personName}>{person.name}</span>
                <p>{person.position ?? 'Job title not in your file'}</p>
                {!person.isInLatestExport ? (
                  <div className={styles.badges}>
                    <Badge tone="amber">No longer in your export</Badge>
                  </div>
                ) : null}
              </div>
              <div className={styles.personSide}>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-expanded={open === person.id}
                  onClick={() => setOpen(open === person.id ? null : person.id)}
                >
                  Write a note
                  <span className="visually-hidden"> to {person.name}</span>
                </Button>
              </div>
            </div>
            {open === person.id ? <ConnectionNote target={person} role={role} /> : null}
          </li>
        ))}
      </ul>
      {total > people.length ? (
        <div className={styles.pager}>
          <span className={styles.small}>
            Showing {people.length} of {total.toLocaleString('en-IN')}.
          </span>
          <ButtonLink href={`/network?companyId=${companyId}`} size="sm" variant="quiet">
            See all in Network
          </ButtonLink>
        </div>
      ) : null}
    </Card>
  );
}
