'use client';

import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { applyReviewEditsAction } from '@/app/actions/resume';
import { ResumeHeader } from '@/components/ResumeHeader';
import { Button, ButtonLink, Drawer, Icon, Segmented, Stack, SuccessMark } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { applyEdits, stateOf, withState } from '../../review/edits';
import { reviewResume, type ReviewInput } from '../../review/engine';
import { isSamePlace, settle } from '../../review/settle';
import {
  FAMILY_LABEL,
  GROUP_LABEL,
  GROUPS,
  type AimJob,
  type Edit,
  type Finding,
  type Group,
  type Review,
  type Target,
} from '../../review/types';
import type { ResumeSettings, ResumeSource } from '../../types';
import { thisMonth } from '../../layout';
import { AimDialog, AimPanel } from './Aim';
import { FindingCard } from './FindingCard';
import { MarkedSheet } from './MarkedSheet';
import styles from './review.module.css';

interface Saved {
  source: ResumeSource;
  settings: ResumeSettings;
}

/** What a group says once there is nothing left in it. */
const GROUP_DONE: Record<Group, string> = {
  results: 'Results shown',
  wording: 'Wording clear',
  missing: 'Nothing missing',
  layout: 'Layout fits',
};

/** What was just done, in the words that are on the resume now where there are any. */
function saidOf(edits: Edit[]): string {
  const [edit] = edits;
  if (edit?.kind === 'lines') {
    const text = edit.to.find(
      (line) => line.was === null || edit.from[line.was] !== line.text,
    )?.text;
    return text ? `Now it reads: ${text}` : 'That line is off your resume.';
  }
  if (edit?.kind === 'headline' || edit?.kind === 'summary') return `Now it reads: ${edit.to}`;
  if (edit?.kind === 'hide') return 'Those lines are off your resume.';
  return 'It is on your resume.';
}

/** The review: the resume with what needs work marked, and one thing at a time to do about it. */
export function ResumeReview({
  initial,
  jobs,
  ownEmail,
  today,
}: {
  initial: Saved;
  jobs: AimJob[];
  ownEmail: string;
  /** Milliseconds, from the server, so both sides count the same months. */
  today: number;
}) {
  const [saved, setSaved] = useState(initial);
  const [currentId, setCurrentId] = useState<string | null>(null);
  /** What the card would do now, shown on the sheet before it is saved. */
  const [draft, setDraft] = useState<Edit[] | null>(null);
  const [done, setDone] = useState<{ said: string; undo: Edit[]; back: string | null } | null>(
    null,
  );
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'improve' | 'job'>('improve');
  const [isAiming, setAiming] = useState(false);
  const [isSheetOpen, setSheetOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const end = useRef<HTMLHeadingElement>(null);
  const side = useRef<HTMLDivElement>(null);

  const { target } = saved.settings.review;
  const job =
    target?.kind === 'job' ? (jobs.find((one) => one.roleId === target.roleId) ?? null) : null;
  const input: ReviewInput = useMemo(
    () => ({ ...saved, job, today: new Date(today) }),
    [saved, job, today],
  );
  const review = useMemo(() => reviewResume(input), [input]);
  const { open } = review;
  const at = Math.max(
    0,
    open.findIndex((finding) => finding.id === currentId),
  );
  const current = open[at] ?? null;

  const preview = useMemo(() => {
    const result = draft ? applyEdits(stateOf(saved.source), saved.settings, draft) : null;
    return result?.ok
      ? { source: withState(saved.source, result.state), settings: result.settings }
      : saved;
  }, [draft, saved]);

  function go(id: string | null) {
    setCurrentId(id);
    setDraft(null);
    setError(null);
  }
  function step(by: 1 | -1) {
    go(open[(at + by + open.length) % open.length]?.id ?? null);
  }

  /** Save a change. The screen then shows the resume as the server has it. */
  async function send(
    edits: Edit[],
    then: (after: Review) => { next: string | null; done: typeof done },
  ) {
    setBusy(true);
    setError(null);
    const result = await applyReviewEditsAction(edits).catch(() => null);
    if (!result?.ok) {
      setError(result?.error ?? 'It was not saved. Check your connection and try again.');
      setBusy(false);
      return;
    }
    const next = { source: result.source, settings: result.settings };
    const after = reviewResume({
      ...next,
      job:
        next.settings.review.target?.kind === 'job'
          ? (jobs.find(
              (one) => one.roleId === (next.settings.review.target as { roleId: number }).roleId,
            ) ?? null)
          : null,
      today: new Date(today),
    });
    const { next: id, done: said } = then(after);
    flushSync(() => {
      setSaved(next);
      go(id);
      setDone(said && { ...said, undo: result.undo });
      setBusy(false);
    });
  }

  /** Where to go once this one is dealt with: the same line first, then the next in the list. */
  function following(finding: Finding, after: Review): string | null {
    const same = after.open.find(
      (item) => finding.place.kind === 'line' && isSamePlace(item.place, finding.place),
    );
    const later = open.slice(at + 1).find((item) => after.open.some((one) => one.id === item.id));
    return (same ?? later ?? after.open[0])?.id ?? null;
  }
  /** On a small screen the next one also fills the screen, as the card before it did. */
  function focusNext() {
    (title.current ?? end.current)?.focus({ preventScroll: true });
    if (window.innerWidth <= 960) side.current?.scrollIntoView({ block: 'start' });
  }

  async function apply(finding: Finding, edits: Edit[]) {
    const { edits: all } = settle(input, finding, edits);
    await send(all, (after) => ({
      next: following(finding, after),
      done: { said: saidOf(edits), undo: [], back: finding.id },
    }));
    focusNext();
  }
  async function leave(finding: Finding) {
    await send([{ kind: 'aside', ids: [finding.id], isAside: true }], (after) => ({
      next: following(finding, after),
      done: { said: 'Left as it is.', undo: [], back: finding.id },
    }));
    focusNext();
  }
  async function undo() {
    if (!done) return;
    await send(done.undo, () => ({ next: done.back, done: null }));
    focusNext();
  }
  async function bringBack(finding: Finding) {
    await send([{ kind: 'aside', ids: [finding.id], isAside: false }], () => ({
      next: finding.id,
      done: null,
    }));
    focusNext();
  }
  async function aim(next: Target) {
    setAiming(false);
    await send([{ kind: 'aim', target: next }], (after) => ({
      next: after.open[0]?.id ?? null,
      done: null,
    }));
    setView(next?.kind === 'job' ? 'job' : 'improve');
  }

  const now = useMemo(() => thisMonth(new Date(today)), [today]);
  const sheet = (
    <MarkedSheet
      {...preview}
      aim={job}
      now={now}
      open={open}
      current={view === 'improve' ? current : null}
      onPick={(id) => {
        setView('improve');
        go(id);
        setSheetOpen(false);
      }}
    />
  );
  const aimedAt = job ? job.title : review.family ? FAMILY_LABEL[review.family] : null;
  const total = open.length + review.good;

  return (
    <Stack>
      <ResumeHeader
        current="review"
        toImprove={open.length}
        subtitle="What to improve, one thing at a time."
        actions={
          <div data-tucked>
            <Button
              onClick={() => setAiming(true)}
              aria-haspopup="dialog"
              aria-label={aimedAt ? `Aimed at: ${aimedAt}` : 'Aim it at a job'}
              className={styles.aimButton}
            >
              <Icon name="flag" size="sm" />
              <span className={phone.wide}>
                {aimedAt ? `Aimed at: ${aimedAt}` : 'Aim it at a job'}
              </span>
              <Icon name="down" size="sm" />
            </Button>
          </div>
        }
      />

      <section className={styles.summary} aria-label="How it stands" data-testid="review-summary">
        <div className={styles.standing}>
          <p>
            <b>{open.length}</b> to improve, <b data-good="">{review.good}</b> good
          </p>
          <svg aria-hidden="true" width="100%" height="8" className={styles.bar}>
            {Array.from({ length: total }, (_, index) => (
              <rect
                key={index}
                x={`${(index * 100) / total}%`}
                width={`${Math.max(100 / total - 0.7, 0.4)}%`}
                height="8"
                rx="3"
                data-good={index < review.good || undefined}
              />
            ))}
          </svg>
        </div>
        <ul className={`${styles.groups} ${phone.wide}`}>
          {GROUPS.map((group) => {
            const mine = open.filter((finding) => finding.group === group);
            const isNow = view === 'improve' && current?.group === group;
            const short = GROUP_LABEL[group].split(' ')[0] as string;
            return (
              <li key={group}>
                <button
                  type="button"
                  aria-current={isNow || undefined}
                  disabled={mine.length === 0}
                  onClick={() => {
                    setView('improve');
                    go(mine[0]?.id ?? null);
                  }}
                >
                  {mine.length === 0 ? <Icon name="check" size="sm" /> : <b>{mine.length}</b>}
                  {mine.length === 0 ? (
                    <span>{GROUP_DONE[group]}</span>
                  ) : (
                    <span>
                      {short}
                      <span className={styles.more}>{GROUP_LABEL[group].slice(short.length)}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className={styles.desk}>
        <div ref={side} className={styles.side}>
          {job ? (
            <Segmented
              label="What to look at"
              isBlock
              current={view}
              onChange={(next) => {
                setView(next);
                setDraft(null);
              }}
              options={[
                { value: 'improve', label: 'To improve', count: open.length },
                { value: 'job', label: 'For this job' },
              ]}
            />
          ) : null}
          <div role="status" className={styles.status} data-testid="review-done">
            {done ? (
              <p>
                <Icon name="check" size="sm" />
                <span>{done.said}</span>
                <button type="button" onClick={undo} aria-disabled={isBusy || undefined}>
                  Undo
                </button>
              </p>
            ) : null}
          </div>
          {view === 'job' && job ? (
            <>
              {error ? (
                <p role="alert" className={styles.problem}>
                  {error}
                </p>
              ) : null}
              <AimPanel
                job={job}
                source={saved.source}
                isBusy={isBusy}
                onApply={(edits, said) =>
                  void send(edits, () => ({
                    next: currentId,
                    done: { said, undo: [], back: currentId },
                  }))
                }
              />
            </>
          ) : current ? (
            <FindingCard
              key={current.id}
              finding={current}
              input={input}
              position={at + 1}
              count={open.length}
              isBusy={isBusy}
              error={error}
              ownEmail={ownEmail}
              titleRef={title}
              onPreview={setDraft}
              onApply={(edits) => void apply(current, edits)}
              onAside={() => void leave(current)}
              onStep={step}
            />
          ) : (
            <section className={styles.finished} data-testid="review-finished">
              <SuccessMark size="lg" />
              <h2 ref={end} tabIndex={-1}>
                Nothing left to improve
              </h2>
              <ul>
                {review.strengths.map((text) => (
                  <li key={text}>
                    <Icon name="check" size="sm" />
                    {text}
                  </li>
                ))}
              </ul>
              <div className={styles.ways}>
                <ButtonLink variant="primary" href="/resume">
                  See your resume
                </ButtonLink>
                <ButtonLink variant="quiet" href="/matches">
                  Find jobs for it
                </ButtonLink>
              </div>
            </section>
          )}
          <Button className={styles.see} onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
            <Icon name="eye" size="sm" />
            See it<span className={phone.wide}> on the page</span>
          </Button>
          {current && view === 'improve' && review.strengths.length > 0 ? (
            <section
              className={`${styles.strong} ${phone.wide}`}
              aria-label="What is strong already"
            >
              <h2>Strong already</h2>
              <ul>
                {review.strengths.map((text) => (
                  <li key={text}>
                    <Icon name="check" size="sm" />
                    {text}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {review.aside.length > 0 ? (
            <details className={styles.aside} data-testid="review-aside">
              <summary>
                {review.aside.length} left as {review.aside.length === 1 ? 'it is' : 'they are'}
              </summary>
              <ul>
                {review.aside.map((finding) => (
                  <li key={finding.id}>
                    <p>
                      {finding.title}
                      <small>{finding.quote ?? finding.where}</small>
                    </p>
                    <Button size="sm" busy={isBusy} onClick={() => void bringBack(finding)}>
                      Bring back
                      <span className="visually-hidden">: {finding.title}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
        <div className={styles.sheet}>{sheet}</div>
      </div>

      <Drawer title="Your resume" isOpen={isSheetOpen} onClose={() => setSheetOpen(false)}>
        {sheet}
      </Drawer>
      <AimDialog
        isOpen={isAiming}
        onClose={() => setAiming(false)}
        jobs={jobs}
        target={target}
        family={review.family}
        onAim={(next) => void aim(next)}
      />
    </Stack>
  );
}
