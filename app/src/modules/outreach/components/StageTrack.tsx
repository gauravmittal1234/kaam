'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setStageAction } from '@/app/actions/outreach';
import { isUnreached, reach } from '@/components/forms';
import { Button, Dialog, Icon } from '@/components/ui';
import { MANUAL_STAGES, OUTREACH_STAGES } from '../constants';
import { STAGE_LABEL, type TrackerStage } from '../types';
import own from './application.module.css';
import styles from './outreach.module.css';

const TRACK = ['sent', 'replied', 'interview', 'offer'] as const;

/**
 * How far one application has got, small enough for a row. The current step says so in
 * words and in shape, so nothing rests on colour. An ended application shows only what
 * is known to have happened.
 */
export function StageTrack({ stage, replyCount }: { stage: TrackerStage; replyCount: number }) {
  const isEnded = ['closed', 'not_a_fit', 'withdrawn'].includes(stage);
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
            {STAGE_LABEL[step]}
            {isDone(index) ? <span className="visually-hidden"> (done)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Where one application stands, as steps across the top. The later ones are buttons: a press
 * on a step moves it there. A move that can be taken back is made at once, with Undo; one that
 * cannot is asked about first, because it also stops the follow-ups that have not gone.
 */
export function StageSteps({
  pitchId,
  stages,
  current,
  dates,
  canSet,
  isSelfSent,
  openFollowUps,
}: {
  pitchId: number;
  stages: TrackerStage[];
  current: TrackerStage;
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
  const settable: readonly string[] = canSet ? (isSelfSent ? OUTREACH_STAGES : MANUAL_STAGES) : [];
  const at = stages.indexOf(current);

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
      <ol className={own.steps} aria-label="Stage" data-busy={isPending || undefined}>
        {stages.map((stage, index) => {
          const isNow = index === at;
          const words = (
            <>
              <span className={own.dot} aria-hidden="true">
                {index < at ? <Icon name="check" size="sm" /> : null}
              </span>
              <span className={own.stepName} data-testid={isNow ? 'tracker-stage' : undefined}>
                {STAGE_LABEL[stage]}
              </span>
            </>
          );
          return (
            <li
              key={stage}
              aria-current={isNow ? 'step' : undefined}
              data-state={index < at ? 'done' : isNow ? 'now' : 'next'}
            >
              {!isNow && settable.includes(stage) ? (
                <button
                  type="button"
                  disabled={isPending}
                  aria-label={`Move to ${STAGE_LABEL[stage]}`}
                  onClick={() => press(stage)}
                >
                  {words}
                </button>
              ) : (
                <div>{words}</div>
              )}
              {dates[stage] && index <= at ? (
                <span className={own.stepDate}>{dates[stage]}</span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {error ? (
        <p role="alert" className={`${styles.formError} ${own.stepError}`}>
          {error}
        </p>
      ) : null}
      <div role="status">
        {undo ? (
          <div className={own.undo} data-bottom-bar>
            <span>Moved to {STAGE_LABEL[undo.to]}.</span>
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
        title={asking ? `Move to ${STAGE_LABEL[asking]}?` : ''}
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
          {settable.includes(current) ? '' : `You cannot move it back to ${STAGE_LABEL[current]}.`}
        </p>
      </Dialog>
    </>
  );
}
