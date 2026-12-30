'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Icon,
  RecordList,
  RecordRow,
} from '@/components/ui';
import { OFFER_TIMES } from '@/lib/desk-part';
import { shownName } from '@/lib/shown-name';
import type { AttentionItem } from '../inbox';
import { MoveButton, PassButton } from './HiringControls';
import styles from './home.module.css';
import { toldBy } from '../types';
import phone from '@/components/ui/phone.module.css';
import { NEED } from './needs';

/** A new applicant to decide on: their own words only. */
export interface ToRead {
  applicationId: number;
  candidateName: string;
  roleTitle: string;
  headline: string | null;
  /** The job they hold and the years behind them, as their resume states them. */
  background: string[];
  idea: string;
  opening: string | null;
  /** A figure from one of those sentences, to show large. */
  figure: { figure: string; claim: string } | null;
  /** Sentences of theirs that their resume says too. */
  claims: string[];
  hasVoiceIntro: boolean;
}

const SHOWN = 5;

/** What waits for the team: one new applicant to read and decide on, and the others in line. */
export function Triage({ waiting, reads }: { waiting: AttentionItem[]; reads: ToRead[] }) {
  const [at, setAt] = useState(0);
  const [isAll, setAll] = useState(false);
  const count = reads.length;
  // Whoever was decided on leaves the line, and the next one takes the place.
  const place = Math.min(at, Math.max(0, count - 1));
  const read = reads[place];

  useEffect(() => {
    if (count < 2) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('dialog[open]')) return;
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable]')
      )
        return;
      if (event.key === 'j') setAt(Math.min(place + 1, count - 1));
      if (event.key === 'k') setAt(Math.max(place - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, place]);

  if (waiting.length === 0) {
    return (
      <Card data-testid="needs-attention">
        <EmptyState art="hiring" icon="check" title="Nobody is waiting for you">
          New applicants, messages and answers appear here.
        </EmptyState>
      </Card>
    );
  }
  const others = waiting.filter(
    (item) => !(item.kind === 'new_application' && item.applicationId === read?.applicationId),
  );
  const shown = isAll ? others : others.slice(0, SHOWN);
  const more = others.length - shown.length;
  return (
    <div className={styles.triage} data-testid="needs-attention">
      {read ? (
        <section className={styles.read} aria-label="New applicant" data-testid="attention-item">
          <header>
            <Avatar name={read.candidateName} size="lg" />
            <div>
              <h2>
                <Link href={`/hiring/applications/${read.applicationId}`}>
                  {read.candidateName}
                </Link>
              </h2>
              <p>
                <span className={phone.wide}>New application for </span>
                <b>{read.roleTitle}</b>
              </p>
              {read.background.length > 0 ? (
                <p className={`${styles.background} ${phone.wide}`}>
                  {shownName(read.background.join(' · '))}
                </p>
              ) : null}
            </div>
            {count > 1 ? (
              <div className={styles.turn} role="group" aria-label="New applicants">
                <span aria-live="polite">
                  {place + 1} of {count}
                </span>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label="The one before"
                  title="Press K"
                  disabled={place === 0}
                  onClick={() => setAt(place - 1)}
                >
                  <Icon name="back" size="sm" />
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label="The next one"
                  title="Press J"
                  disabled={place === count - 1}
                  onClick={() => setAt(place + 1)}
                >
                  <Icon name="next" size="sm" />
                </Button>
              </div>
            ) : null}
          </header>
          <div
            key={`words-${read.applicationId}`}
            className={styles.words}
            data-figure={read.figure ? '' : undefined}
          >
            <p className={styles.idea}>{read.idea}</p>
            {read.figure ? (
              <figure className={styles.figure}>
                <strong>{read.figure.figure}</strong>
                <blockquote>{read.figure.claim}</blockquote>
                <figcaption>
                  <Icon name="check" size="sm" />
                  Their resume says it too
                </figcaption>
              </figure>
            ) : null}
            {read.opening ? <p className={styles.opening}>{read.opening}</p> : null}
            {read.claims.length > 0 ? (
              <ul
                className={`${styles.claims} ${phone.wide}`}
                aria-label="What they say that their resume says too"
              >
                {read.claims.map((claim) => (
                  <li key={claim}>
                    <Icon name="check" size="sm" />
                    <span>{claim}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link className={styles.more} href={`/hiring/applications/${read.applicationId}#sent`}>
              {read.hasVoiceIntro ? 'Read and hear all of it' : 'Read all of it'}
              <Icon name="next" size="sm" />
            </Link>
          </div>
          <footer key={`do-${read.applicationId}`}>
            <div className={styles.decide}>
              <div>
                <MoveButton applicationId={read.applicationId} to="shortlisted" label="Shortlist" />
              </div>
              <ButtonLink
                variant="quiet"
                className={phone.wide}
                href={`/hiring/applications/${read.applicationId}#${OFFER_TIMES}`}
              >
                Offer times
              </ButtonLink>
              <PassButton applicationId={read.applicationId} candidateName={read.candidateName} />
            </div>
            <p className={phone.wide}>{toldBy('Shortlist', 'shortlisted')}</p>
            <p className={phone.phone}>Shortlist: they are told.</p>
          </footer>
        </section>
      ) : null}
      {others.length > 0 ? (
        <Card className={styles.line}>
          <RecordList title={read ? 'Also waiting' : 'Waiting for you'}>
            {shown.map((item) => {
              const need = NEED[item.kind];
              const isNew = item.kind === 'new_application';
              return (
                <RecordRow
                  key={`${item.kind}-${item.applicationId}`}
                  data-testid="attention-item"
                  href={need.href(item.applicationId)}
                  picture={<Avatar name={item.candidateName} />}
                  title={item.candidateName}
                  hiddenTitle={need.title}
                  detail={
                    <>
                      <span className={styles.said}>
                        {item.kind === 'times_asked' && item.note ? `“${item.note}”` : item.idea}
                      </span>
                      <span className={`${styles.forRole} ${phone.wide}`}>{item.roleTitle}</span>
                    </>
                  }
                  value={need.short}
                  valueTone={isNew ? 'quiet' : 'needs'}
                  action={
                    // A new applicant is read in the card above, in turn: no second button for it.
                    // Its place stays, so that the words before the buttons line up.
                    <div className={styles.act}>
                      {isNew ? null : (
                        <ButtonLink size="sm" block href={need.href(item.applicationId)}>
                          {need.action}
                          <span className="visually-hidden">: {item.candidateName}</span>
                        </ButtonLink>
                      )}
                    </div>
                  }
                />
              );
            })}
          </RecordList>
          {more > 0 ? (
            <button type="button" className={styles.all} onClick={() => setAll(true)}>
              Show {more} more
            </button>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
