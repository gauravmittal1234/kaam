'use client';

import { useState, type ReactNode } from 'react';
import { prepareJobAction, settleReceiptAction } from '@/app/actions/apply';
import { Problem, reach, useRun } from '@/components/forms';
import {
  ActionBar,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  EmptyState,
  RecordList,
  RecordRow,
  Wide,
} from '@/components/ui';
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
}: {
  rows: Row[];
  sites: SiteCounts[];
  runsLeft: number;
  hasBrowser: boolean;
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
    <div className={styles.board}>
      {named.length > 1 ? (
        <div className={styles.chips} role="group" aria-label="Job site">
          <button type="button" aria-pressed={site === null} onClick={() => setSite(null)}>
            All
          </button>
          {named.map((one) => (
            <button
              key={one.site}
              type="button"
              aria-pressed={site === one.site}
              onClick={() => setSite(one.site)}
            >
              {siteOf(one.site)?.name ?? one.site} <b>{one.found}</b>
            </button>
          ))}
        </div>
      ) : null}

      {waiting.length > 0 ? (
        <Part title="Needs you">
          {waiting.map((row) => (
            <JobRow
              key={row.roleId}
              row={row}
              value={row.task ? stateWord(row.task) : 'Did you apply?'}
              tone="needs"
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
          about={hasBrowser ? null : 'These go from Chrome on your computer.'}
        >
          {moving.map((row) => (
            <JobRow key={row.roleId} row={row} value={row.task ? stateWord(row.task) : null} />
          ))}
        </Part>
      ) : null}

      {ready.length > 0 ? (
        <Part
          title="Ready"
          action={
            canSend > 1 ? (
              <ButtonLink href="/ready/review" variant="primary" size="sm">
                Read and apply to {canSend}
              </ButtonLink>
            ) : null
          }
        >
          {ready.map((row) => (
            <JobRow key={row.roleId} row={row} value={row.where} isPlace />
          ))}
        </Part>
      ) : null}

      {toGet.length > 0 ? (
        <Part
          title="Get ready"
          about="Tick the ones you like. Each gets its own resume."
          action={
            picked.length === 0 && toGet.length > 1 && !work ? (
              <Button
                size="sm"
                variant="ghost"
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
                value={row.where}
                isPlace
                action={
                  <label className={styles.pick}>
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
      {toGet.length > shown.length ? (
        <Button variant="quiet" onClick={() => setAll(true)}>
          Show {toGet.length - shown.length} more
        </Button>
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
              value={row.where}
              isPlace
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
    </div>
  );
}

function Part({
  title,
  about,
  action,
  children,
}: {
  title: string;
  about?: string | null;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card data-edge>
      <CardHeader title={title} subtitle={about} actions={action} />
      <RecordList label={title}>{children}</RecordList>
    </Card>
  );
}

function JobRow({
  row,
  value,
  tone = 'quiet',
  isPlace,
  action,
}: {
  row: Row;
  value: string | null;
  tone?: 'quiet' | 'needs';
  /** The value is where to apply. On a phone it moves under the title, which needs the width. */
  isPlace?: boolean;
  action?: ReactNode;
}) {
  return (
    <RecordRow
      data-testid={`ready-${row.roleId}`}
      href={
        row.state === 'applied' && row.pitchId ? `/tracker/${row.pitchId}` : `/ready/${row.roleId}`
      }
      picture={<CompanyMark name={row.companyName} logo={row.logo} />}
      title={row.title}
      detail={
        <>
          <Wide>{[row.companyName, row.why || row.place].filter(Boolean).join(' · ')}</Wide>
          <span className={styles.onPhone}>
            <span>{[row.companyName, isPlace ? value : null].filter(Boolean).join(' · ')}</span>
            {row.why ? <span>{row.why.split(':')[0]}</span> : null}
          </span>
        </>
      }
      value={isPlace ? <Wide>{value}</Wide> : value}
      valueTone={tone}
      action={action}
    />
  );
}

/** The site's own email moved it here. The person can take that back. */
function FromReceipt({ roleId }: { roleId: number }) {
  const { pending, error, run } = useRun();
  return (
    <div className={styles.receipt}>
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
