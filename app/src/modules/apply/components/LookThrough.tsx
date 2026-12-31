'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ButtonLink, Card, CardBody, CardHeader, CompanyMark, Icon } from '@/components/ui';
import { ActionBar } from '@/components/ui';
import type { NaukriResumeView } from '../profile-resume';
import type { SendingChoice } from '../queue';
import type { Change } from '../types';
import { ApplyForMe, BeforeSending, type Approved } from './ApplyForMe';
import { Changes } from './Changes';
import { LeftOut } from './LeftOut';
import { naukriResume } from './say';
import styles from './apply.module.css';

export interface LookItem extends Approved {
  title: string;
  company: string;
  logo: string | null;
  where: string;
  why: string;
  note: string;
  changes: Change[];
  /** Lines that name the company, which the copy for their Naukri profile goes without. */
  leftOut: string[];
  /** The pages of the resume, drawn by the server. */
  sheet: ReactNode;
}

/** One application after the other, read by the person. At the end one press sends the good ones. */
export function LookThrough({
  items: listed,
  choices,
  naukri,
  empty,
}: {
  items: LookItem[];
  choices: SendingChoice[];
  naukri: NaukriResumeView;
  /** For somebody who comes when there is nothing to read. */
  empty: ReactNode;
}) {
  // What was approved leaves the list of the page, which is read again at once. This screen keeps
  // the ones it opened with, so that it can still say what was done with them.
  const [items] = useState(listed);
  const [at, setAt] = useState(0);
  const [good, setGood] = useState<number[]>([]);
  const [isDone, setDone] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    top.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [at]);

  const item = items[at];
  const chosen = items.filter(({ roleId }) => good.includes(roleId));
  const next = (roleId: number, isGood: boolean) => {
    setGood([...good.filter((id) => id !== roleId), ...(isGood ? [roleId] : [])]);
    setAt(at + 1);
  };

  if (items.length === 0) return empty;
  if (isDone) {
    return (
      <Card data-edge>
        <CardHeader
          title={chosen.length === 1 ? 'It is in line' : `${chosen.length} are in line`}
          subtitle="They go one at a time when Chrome is next open on your computer."
        />
        <CardBody>
          <ButtonLink href="/ready" variant="primary">
            See how they go
          </ButtonLink>
        </CardBody>
      </Card>
    );
  }
  if (!item) {
    return (
      <div ref={top} tabIndex={-1} className={styles.look}>
        <Card data-edge>
          <CardHeader
            title={chosen.length > 0 ? 'Ready to go' : 'Nothing chosen'}
            subtitle={
              chosen.length > 0
                ? 'One at a time, from your own Chrome.'
                : 'You skipped all of them.'
            }
          />
          {chosen.length > 0 ? (
            <ul className={styles.chosen}>
              {chosen.map((one) => (
                <li key={one.roleId}>
                  <CompanyMark name={one.company} logo={one.logo} />
                  <span>
                    <b>{one.title}</b>
                    <small>
                      {one.company} · {one.where}
                    </small>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    iconOnly
                    aria-label={`Take out ${one.title}`}
                    title="Take out"
                    onClick={() => setGood(good.filter((id) => id !== one.roleId))}
                  >
                    <Icon name="x" size="sm" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
        <ActionBar
          note={
            chosen.length > 0 ? (
              <BeforeSending
                sites={chosen.map(({ site }) => site)}
                choices={choices}
                naukri={naukri}
              />
            ) : null
          }
        >
          <Button variant="quiet" onClick={() => setAt(0)}>
            Look again
          </Button>
          {chosen.length > 0 ? (
            <ApplyForMe
              jobs={chosen}
              choices={choices}
              naukri={naukri}
              onDone={() => setDone(true)}
            />
          ) : null}
        </ActionBar>
      </div>
    );
  }
  return (
    <div ref={top} tabIndex={-1} className={styles.look} aria-live="polite">
      <div className={styles.progress} data-of={items.length}>
        {items.map(({ roleId }, place) => (
          <i key={roleId} data-on={place <= at || undefined} />
        ))}
        <span>
          {at + 1} of {items.length}
        </span>
      </div>
      <Card data-edge>
        <div className={styles.who}>
          <CompanyMark name={item.company} logo={item.logo} size="lg" />
          <div>
            <h2>{item.title}</h2>
            <p>
              {item.company} · {item.where}
            </p>
          </div>
        </div>
        {item.why || item.note ? (
          <CardBody className={styles.said}>
            {item.why ? (
              <div>
                <h3>Why this role</h3>
                <p>{item.why}</p>
              </div>
            ) : null}
            {item.note ? (
              <div>
                <h3>Cover note</h3>
                <p>{item.note}</p>
              </div>
            ) : null}
          </CardBody>
        ) : null}
      </Card>
      <Card data-edge>
        <CardHeader
          title="Resume"
          subtitle={item.site === 'naukri' && naukri.mode ? naukriResume(naukri) : undefined}
          actions={
            <ButtonLink href={`/ready/${item.roleId}`} variant="tonal" size="sm">
              Change
            </ButtonLink>
          }
        />
        <Changes changes={item.changes} />
        <LeftOut roleId={item.roleId} lines={item.leftOut} />
        <div className={styles.desk}>{item.sheet}</div>
      </Card>
      <ActionBar>
        {at > 0 ? (
          <Button variant="ghost" onClick={() => setAt(at - 1)}>
            Back
          </Button>
        ) : null}
        <Button variant="quiet" onClick={() => next(item.roleId, false)}>
          Skip
        </Button>
        <Button variant="primary" onClick={() => next(item.roleId, true)}>
          Looks right
        </Button>
      </ActionBar>
    </div>
  );
}
