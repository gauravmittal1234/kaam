'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { prepareJobAction, settleReceiptAction } from '@/app/actions/apply';
import { Problem, reach, useRun } from '@/components/forms';
import { Fit, JobCard } from '@/components/job-card';
import {
  ActionBar,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  ChoiceChips,
  DeckRow,
  EmptyState,
  Frame,
  Icon,
  Wide,
} from '@/components/ui';
import { briefReason } from '@/modules/matching/format';
import type { SiteCounts } from '../list';
import { siteOf } from '../sites';
import { MOST_AT_ONCE, type ReadyRow } from '../types';
import { jobs, MOVING, stateWord, WAITING } from './say';
import styles from './apply.module.css';

type Row = ReadyRow & { logo: string | null };
const FIRST = 8;

const isMoving = (row: Row) => row.task !== null && MOVING.includes(row.task.state);
const isWaiting = (row: Row) =>
  row.state !== 'applied' &&
  ((row.task !== null && WAITING.includes(row.task.state)) || (row.isOpened && !isMoving(row)));

/** One list of jobs from every place, in the order of what there is to do with them. */
export function ReadyBoard({
  rows,
  sites,
  runsLeft,
  hasBrowser,
  aside,
  children,
}: {
  rows: Row[];
  sites: SiteCounts[];
  runsLeft: number;
  hasBrowser: boolean;
  /** Beside the list: what is set up once. */
  aside: ReactNode;
  /** Before the list: what must be settled first. */
  children?: ReactNode;
}) {
  const [site, setSite] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [isAll, setAll] = useState(false);
  const [work, setWork] = useState<{ done: number; of: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const named = sites.filter(({ found }) => found > 0);
  const here = site ? rows.filter((row) => row.sites.includes(site)) : rows;
  const waiting = here.filter(isWaiting);
  const moving = here.filter((row) => row.state !== 'applied' && isMoving(row));
  const rest = here.filter((row) => !isWaiting(row) && !isMoving(row));
  const ready = rest.filter((row) => row.state === 'ready');
  const toGet = rest.filter((row) => row.state === 'get');
  const applied = here.filter((row) => row.state === 'applied');
  const shown = isAll ? toGet : toGet.slice(0, FIRST);
  const picked = chosen.filter((id) => toGet.some((row) => row.roleId === id));
  const canSend = ready.filter((row) => row.sendsOn !== null).length;

  const getReady = async () => {
    setError(null);
    const failed: number[] = [];
    let why: string | null = null;
    for (const [place, roleId] of picked.entries()) {
      setWork({ done: place, of: picked.length });
      const made = await reach(() => prepareJobAction(roleId));
      if (!made.ok) {
        failed.push(roleId);
        why = made.error;
      }
    }
    setWork(null);
    setChosen(failed);
    if (why)
      setError(failed.length === 1 ? why : `${jobs(failed.length)} could not be made. ${why}`);
  };
  const toggle = (roleId: number) =>
    setChosen(picked.includes(roleId) ? picked.filter((id) => id !== roleId) : [...picked, roleId]);

  return (
    <>
      {named.length > 1 ? (
        <DeckRow>
          <ChoiceChips
            label="Job site"
            current={site ?? 'all'}
            options={[
              { value: 'all', label: 'All', count: rows.length, onPick: () => setSite(null) },
              ...named.map((one) => ({
                value: one.site,
                label: siteOf(one.site)?.name ?? one.site,
                count: one.found,
                onPick: () => setSite(one.site),
              })),
            ]}
          />
        </DeckRow>
      ) : null}
      <Frame kind="rail" right={aside}>
        {children}
        {waiting.length > 0 ? (
          <Part title="Needs you">
            {waiting.map((row) => (
              <JobRow
                key={row.roleId}
                row={row}
                asks={row.task ? stateWord(row.task) : 'Confirm'}
              />
            ))}
          </Part>
        ) : null}

        {moving.length > 0 ? (
          <Part
            title="On its way"
            action={
              hasBrowser ? null : (
                <ButtonLink href="/network/side-panel" variant="primary" size="sm">
                  Connect Chrome
                </ButtonLink>
              )
            }
            about={
              hasBrowser
                ? null
                : 'These go from Chrome on your computer. The one in the Chrome Web Store cannot send them yet.'
            }
          >
            {moving.map((row) => (
              <JobRow key={row.roleId} row={row} state={row.task ? stateWord(row.task) : null} />
            ))}
          </Part>
        ) : null}

        {ready.length > 0 ? (
          <Part
            title="Check and send"
            action={
              canSend > 1 ? (
                <ButtonLink href="/ready/review" variant="primary" size="sm">
                  Read and apply to {canSend}
                </ButtonLink>
              ) : null
            }
          >
            {ready.map((row) => (
              <JobRow key={row.roleId} row={row} asks="Read it" />
            ))}
          </Part>
        ) : null}

        {toGet.length > 0 ? (
          <Part
            title="Pick more jobs"
            about="Tick the ones you like. Each gets its own resume."
            foot={
              toGet.length > shown.length ? (
                <Button block variant="ghost" onClick={() => setAll(true)}>
                  Show {toGet.length - shown.length} more
                  <Icon name="down" size="sm" />
                </Button>
              ) : null
            }
            action={
              picked.length === 0 && toGet.length > 1 && !work ? (
                <Button
                  size="sm"
                  variant="tonal"
                  onClick={() => setChosen(toGet.slice(0, 5).map((row) => row.roleId))}
                >
                  Tick the top {Math.min(5, toGet.length)}
                </Button>
              ) : null
            }
          >
            {shown.map((row) => {
              const isOn = picked.includes(row.roleId);
              return (
                <JobRow
                  key={row.roleId}
                  row={row}
                  action={
                    <label data-corner="tick" className={styles.pick}>
                      <input
                        type="checkbox"
                        checked={isOn}
                        disabled={work !== null || (!isOn && picked.length >= MOST_AT_ONCE)}
                        onChange={() => toggle(row.roleId)}
                      />
                      <span className="visually-hidden">
                        Choose {row.title} at {row.companyName}
                      </span>
                    </label>
                  }
                />
              );
            })}
          </Part>
        ) : null}
        <Problem error={error} />

        {waiting.length + moving.length + ready.length + toGet.length === 0 ? (
          <Card data-edge>
            <EmptyState
              art="jobs"
              title={applied.length > 0 ? 'All done for now' : 'No jobs here yet'}
              tall
              action={
                <ButtonLink href="/ready/add" variant="primary">
                  Add a job
                </ButtonLink>
              }
            >
              <Wide>
                Jobs that fit you come here by themselves. You can add one from any site too.
              </Wide>
            </EmptyState>
          </Card>
        ) : null}

        {applied.length > 0 ? (
          <Part title="Applied">
            {applied.map((row) => (
              <JobRow
                key={row.roleId}
                row={row}
                action={row.isFromReceipt ? <FromReceipt roleId={row.roleId} /> : undefined}
              />
            ))}
          </Part>
        ) : null}

        {picked.length > 0 ? (
          <ActionBar
            data-testid="get-ready-bar"
            note={
              work ? (
                <span role="status">
                  Making {work.done + 1} of {work.of}
                </span>
              ) : (
                <>
                  <b>{picked.length} chosen.</b>{' '}
                  {runsLeft >= picked.length
                    ? `AI uses ${picked.length} of ${runsLeft} left today, none from your plan.`
                    : `AI has ${runsLeft} left today. The rest use your own words.`}
                </>
              )
            }
          >
            <Button variant="quiet" disabled={work !== null} onClick={() => setChosen([])}>
              Clear
            </Button>
            <Button variant="primary" busy={work !== null} onClick={getReady}>
              Get {picked.length} ready
            </Button>
          </ActionBar>
        ) : null}
      </Frame>
    </>
  );
}

function Part({
  title,
  about,
  action,
  foot,
  children,
}: {
  title: string;
  about?: string | null;
  action?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card data-edge>
      <CardHeader title={title} subtitle={about} actions={action} />
      <section aria-label={title}>
        <ul className={styles.jobs}>{children}</ul>
      </section>
      {foot ? <div className={styles.more}>{foot}</div> : null}
    </Card>
  );
}

/** One job, as every list shows one. The whole row opens it, also where it says what is asked. */
function JobRow({
  row,
  asks,
  state,
  action,
}: {
  row: Row;
  /** What they do next with it. */
  asks?: string;
  /** Where it stands, with nothing to do. */
  state?: string | null;
  action?: ReactNode;
}) {
  const { pay, score } = row;
  return (
    <JobCard
      look="row"
      level={3}
      data-testid={`ready-${row.roleId}`}
      company={row.companyName}
      logo={row.logo}
      title={
        <Link
          href={
            row.state === 'applied' && row.pitchId
              ? `/tracker/${row.pitchId}`
              : `/ready/${row.roleId}`
          }
        >
          {row.title}
        </Link>
      }
      place={row.place || null}
      // Most are applied for on the company's own page: only a job site is worth a word.
      detail={row.sites.length > 0 ? row.where : null}
      {...(pay ? { pay } : {})}
      reasons={
        pay || !row.why
          ? []
          : [
              <p key="why" className={styles.why}>
                <Icon name="check" size="sm" />
                {briefReason(row.why)}
              </p>,
            ]
      }
      fit={score === null ? null : <Fit score={score} />}
      actions={
        action ??
        (asks ? (
          <span className={styles.go} data-plain={asks === 'Read it' || undefined}>
            {asks}
            <Icon name="next" size="sm" />
          </span>
        ) : state ? (
          <span data-corner="words" className={styles.state}>
            {state}
          </span>
        ) : undefined)
      }
    />
  );
}

/** The site's own email moved it here. The person can take that back. */
function FromReceipt({ roleId }: { roleId: number }) {
  const { pending, error, run } = useRun();
  return (
    <div data-corner="words" className={styles.receipt}>
      <Button
        size="sm"
        busy={pending}
        onClick={() => run(() => settleReceiptAction(roleId, false))}
      >
        Undo
      </Button>
      <Problem error={error} />
    </div>
  );
}
