'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Avatar, Button, CompanyMark, Dialog, Icon } from '@/components/ui';
import { ROLE_GROUP_LABEL, type RoleGroup } from '../constants';
import { ConnectionNote } from './ConnectionNote';
import type { KnownPerson } from './KnownPeople';
import styles from './network.module.css';

/**
 * Before there is anyone: the companies that already fit, each with an empty seat beside it. The
 * companies are the candidate's own matches, so nothing in the picture is made up.
 */
export function EmptySeats({
  companies,
}: {
  companies: { name: string; logo: string | null; title: string }[];
}) {
  return (
    <ul className={styles.seats} aria-label="Companies with a job that fits you">
      {companies.map((company) => (
        <li key={company.name}>
          <CompanyMark name={company.name} logo={company.logo} />
          <div>
            <strong>{company.name}</strong>
            <span>{company.title}</span>
          </div>
          <i aria-hidden="true">
            <Icon name="user" size="sm" />
          </i>
          <i aria-hidden="true">
            <Icon name="user" size="sm" />
          </i>
        </li>
      ))}
    </ul>
  );
}

export interface Reachable {
  companyId: number;
  companyName: string;
  logo: string | null;
  total: number;
  /** The one to write to first is first. */
  people: (KnownPerson & { roleGroup: RoleGroup })[];
  role: { roleId: number; title: string };
  moreRoles: number;
}

const FACES = 3;

const whyFirst = (person: Reachable['people'][number]) =>
  person.roleGroup === 'recruiting'
    ? 'Works in hiring there'
    : (person.position ??
      (person.roleGroup === 'other' ? 'Job title not known' : ROLE_GROUP_LABEL[person.roleGroup]));

/** Companies hiring now where the candidate knows someone: the way in, and the note to send. */
export function PeopleWhereHiring({ companies }: { companies: Reachable[] }) {
  const [open, setOpen] = useState<Reachable | null>(null);
  const [personId, setPersonId] = useState<number | null>(null);
  const person = open?.people.find((one) => one.id === personId) ?? open?.people[0];
  return (
    <section className={styles.reach} data-testid="known-hiring">
      <h2>Hiring now, and you know someone</h2>
      <ul>
        {companies.map((company) => {
          const first = company.people[0]!;
          const rest = company.total - 1;
          return (
            <li key={company.companyId}>
              <header>
                <CompanyMark name={company.companyName} logo={company.logo} />
                <div>
                  <h3>{company.companyName}</h3>
                  <Link href={`/matches/${company.role.roleId}`}>
                    {company.role.title}
                    {company.moreRoles > 0 ? ` and ${company.moreRoles} more` : ''}
                  </Link>
                </div>
              </header>
              <div className={styles.first}>
                <span className={styles.faces}>
                  {company.people.slice(0, FACES).map((one) => (
                    <Avatar key={one.id} name={one.name} size="sm" />
                  ))}
                </span>
                <div>
                  <strong>{first.name}</strong>
                  <span>
                    {whyFirst(first)}
                    {rest > 0 ? `, and ${rest} more` : ''}
                  </span>
                </div>
              </div>
              <Button
                onClick={() => {
                  setPersonId(first.id);
                  setOpen(company);
                }}
              >
                Ask {first.firstName}
                <span className="visually-hidden"> about {company.companyName}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      <Dialog
        title={open ? `Someone you know at ${open.companyName}` : ''}
        isOpen={open !== null}
        onClose={() => setOpen(null)}
      >
        {open && person ? (
          <div className={styles.ask}>
            <fieldset>
              <legend className="visually-hidden">Who to write to</legend>
              {open.people.map((one) => (
                <label key={one.id}>
                  <input
                    type="radio"
                    name="person"
                    checked={one.id === person.id}
                    onChange={() => setPersonId(one.id)}
                  />
                  <Avatar name={one.name} size="sm" />
                  <span>
                    <strong>{one.name}</strong>
                    {one.position ?? 'Job title not known'}
                  </span>
                </label>
              ))}
            </fieldset>
            <ConnectionNote
              key={person.id}
              target={person}
              role={{ title: open.role.title, companyName: open.companyName }}
            />
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
