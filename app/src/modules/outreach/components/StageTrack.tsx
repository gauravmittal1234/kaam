'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setStageAction } from '@/app/actions/outreach';
import { isUnreached, reach } from '@/components/forms';
import { Button, Dialog, Icon, TipSlot } from '@/components/ui';
import { MANUAL_STAGES, OUTREACH_STAGES } from '../constants';
import {
  isEnded as hasEnded,
  STAGE_LABEL,
  stageNames,
  TRACKER_STAGES,
  type Standing,
  type TrackerStage,
} from '../types';
import own from './application.module.css';
import styles from './outreach.module.css';

const TRACK = ['sent', 'replied', 'interview', 'offer'] as const;

/**
 * How far one application has got, small enough for a row. The current step says so in
 * words and in shape, so nothing rests on colour. An ended application shows only what
 * is known to have happened.
 */
export function StageTrack({ stage, replyCount, team }: Standing) {
  const names = stageNames({ stage, replyCount, team });
  const isEnded = hasEnded(stage);
  const at = isEnded ? -1 : TRACK.indexOf(stage as (typeof TRACK)[number]);
  const isDone = (index: number) =>
    isEnded ? index === 0 || (index === 1 && replyCount > 0) : index < at;
  return (
    <ol className={styles.track} aria-label="Progress">
      {TRACK.map((step, index) => {
        const isNow = index === at;
        return (
          <li
            key={step}
            aria-current={isNow ? 'step' : undefined}
            data-state={isNow ? 'now' : isDone(index) ? 'done' : 'next'}
          >
            {isDone(index) ? <Icon name="check" size="sm" /> : null}
            {isNow ? <span className="visually-hidden">Now: </span> : null}
            {names[step]}
            {isDone(index) ? <span className="visually-hidden"> (done)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The ways it can end, each with what it means. */
const ENDINGS: { stage: TrackerStage; label: string; about: string }[] = [
  { stage: 'not_a_fit', label: 'They said no', about: 'Moves it to Not a fit' },
  { stage: 'withdrawn', label: 'I stepped back', about: 'Moves it to Withdrawn' },
  { stage: 'closed', label: 'It closed', about: 'The job is gone, or nobody answered' },
];

/**
 * Where one application stands, as steps across the top. The later ones are buttons: a press
 * on a step moves it there, and one that Rolish sets by itself says so and is no button.
 * How it ended is a choice of its own under them. A move that can be taken back is made at once, with Undo; one that
 * cannot is asked about first, because it also stops the follow-ups that have not gone.
 */
export function StageSteps({
  pitchId,
  stages,
  current,
  names = STAGE_LABEL,
  reached = null,
  dates,
  canSet,
  isSelfSent,
  openFollowUps,
}: {
  pitchId: number;
  stages: TrackerStage[];
  current: TrackerStage;
  /** What each step is called for this application. */
  names?: Record<TrackerStage, string>;
  /** How far a hiring team on Rolish has taken it: no step up to there can be set. */
  reached?: TrackerStage | null;
  /** A day under a step, where one is known. */
  dates: Partial<Record<TrackerStage, string>>;
  canSet: boolean;
  isSelfSent: boolean;
  openFollowUps: number;
}) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [asking, setAsking] = useState<TrackerStage | null>(null);
  const [undo, setUndo] = useState<{ from: TrackerStage; to: TrackerStage } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isPast = (stage: TrackerStage) =>
    reached !== null &&
    !hasEnded(stage) &&
    TRACKER_STAGES.indexOf(stage) < TRACKER_STAGES.indexOf(reached);
  const settable: readonly TrackerStage[] = canSet
    ? (isSelfSent ? OUTREACH_STAGES : MANUAL_STAGES).filter((stage) => !isPast(stage))
    : [];
  const at = stages.indexOf(current);
  const isOver = ENDINGS.some(({ stage }) => stage === current);
  const endings = ENDINGS.filter(({ stage }) => stage !== current && settable.includes(stage));
  // Once it has ended the line shows only what happened: the way back is a choice too.
  const back = (['interview', 'offer'] as const).filter(
    (stage) => isOver && settable.includes(stage) && !stages.includes(stage),
  );

  const move = (to: TrackerStage, canUndo: boolean) => {
    setError(null);
    start(async () => {
      const result = await reach(() => setStageAction(pitchId, to));
      setAsking(null);
      if (!result.ok) setError(result.error);
      setUndo(result.ok && canUndo ? { from: current, to } : null);
      if (!isUnreached(result)) router.refresh();
    });
  };
  const press = (to: TrackerStage) => {
    if (settable.includes(current) && openFollowUps === 0) move(to, true);
    else setAsking(to);
  };

  return (
    <>
      {settable.length > 0 ? <TipSlot id="application-stage" isInset /> : null}
      <ol className={own.steps} aria-label="Stage" data-busy={isPending || undefined}>
        {stages.map((stage, index) => {
          const isNow = index === at;
          const canPress = !isNow && settable.includes(stage);
          const words = (
            <>
              <span className={own.dot} aria-hidden="true">
                {index < at ? <Icon name="check" size="sm" /> : null}
              </span>
              <span className={own.stepName} data-testid={isNow ? 'tracker-stage' : undefined}>
                {names[stage]}
              </span>
              {canPress && index > at ? (
                <span className={own.stepSet} aria-hidden="true">
                  Move<i> here</i>
                </span>
              ) : null}
            </>
          );
          return (
            <li
              key={stage}
              aria-current={isNow ? 'step' : undefined}
              data-state={index < at ? 'done' : isNow ? 'now' : 'next'}
              data-fixed={(canSet && index > at && !canPress) || undefined}
            >
              {canPress ? (
                <button
                  type="button"
                  disabled={isPending}
                  aria-label={`Move to ${names[stage]}`}
                  onClick={() => press(stage)}
                >
                  {words}
                </button>
              ) : (
                <div>{words}</div>
              )}
              {dates[stage] && index <= at ? (
                <span className={own.stepDate}>{dates[stage]}</span>
              ) : canSet && stage === 'replied' && index > at && !canPress ? (
                <span className={own.stepDate}>Sets itself</span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {endings.length > 0 ? (
        <details className={own.ending}>
          <summary data-testid="open-stage">
            {isOver ? 'It ended another way' : 'It ended'}
            <Icon name="down" size="sm" />
          </summary>
          <ul>
            {[
              ...endings,
              ...back.map((stage) => ({
                stage,
                label: 'It is on again',
                about: `Moves it to ${names[stage]}`,
              })),
            ].map(({ stage, label, about }) => (
              <li key={stage}>
                <button type="button" disabled={isPending} onClick={() => press(stage)}>
                  <b>{label}</b>
                  <span>{about}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {error ? (
        <p role="alert" className={`${styles.formError} ${own.stepError}`}>
          {error}
        </p>
      ) : null}
      <div role="status">
        {undo ? (
          <div className={own.undo} data-bottom-bar>
            <span>Moved to {names[undo.to]}.</span>
            <Button
              size="sm"
              variant="quiet"
              busy={isPending}
              onClick={() => move(undo.from, false)}
            >
              Undo
            </Button>
            <Button
              size="sm"
              variant="quiet"
              iconOnly
              aria-label="Close"
              onClick={() => setUndo(null)}
            >
              <Icon name="x" size="sm" />
            </Button>
          </div>
        ) : null}
      </div>
      <Dialog
        isAlert
        size="small"
        title={asking ? `Move to ${names[asking]}?` : ''}
        isOpen={asking !== null}
        isLocked={isPending}
        onClose={() => setAsking(null)}
        actions={
          <>
            <Button
              variant="primary"
              busy={isPending}
              onClick={() => asking && move(asking, false)}
            >
              Move it
            </Button>
            <Button variant="quiet" data-autofocus onClick={() => setAsking(null)}>
              Go back
            </Button>
          </>
        }
      >
        <p>
          {openFollowUps > 0
            ? `This stops ${openFollowUps === 1 ? 'the follow-up' : `the ${openFollowUps} follow-ups`} that ${openFollowUps === 1 ? 'has' : 'have'} not gone out. `
            : ''}
          {settable.includes(current) ? '' : `You cannot move it back to ${names[current]}.`}
        </p>
      </Dialog>
    </>
  );
}
