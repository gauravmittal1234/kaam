'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { setStageAction } from '@/app/actions/outreach';
import { Problem, useRun } from '@/components/forms';
import { Button, Dialog, Icon, useToast } from '@/components/ui';
import { canMoveBack, ENDINGS, settableStages, type Standpoint } from '../stage-moves';
import type { TrackerStage } from '../types';
import own from './application.module.css';

const STEPS = ['sent', 'replied', 'interview', 'offer'] as const;

/**
 * On a card of the board: a small button that lists where the application can be moved. The
 * same stages, and the same rules, as the steps on its own page.
 */
export function MoveCard({
  pitchId,
  about,
  names,
  word,
  ...from
}: Standpoint & {
  pitchId: number;
  /** "Product Manager, Acme". */
  about: string;
  names: Record<TrackerStage, string>;
  /** In a list there is room for what it does: a pill with these words. */
  word?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, run, setError } = useRun();
  const [isOpen, setOpen] = useState(false);
  const settable = settableStages(from).filter((stage) => stage !== from.current);
  if (settable.length === 0) return null;
  const isUndoable = canMoveBack(from);
  const close = () => {
    setOpen(false);
    setError(null);
  };
  const undo = async () => {
    const result = await setStageAction(pitchId, from.current);
    toast(result.ok ? `Back at ${names[from.current]}.` : result.error);
    router.refresh();
  };
  const move = (to: TrackerStage) =>
    run(
      () => setStageAction(pitchId, to),
      () => {
        close();
        toast(
          `Moved to ${names[to]}.`,
          isUndoable
            ? { duration: 8000, action: { label: 'Undo', onPress: () => void undo() } }
            : undefined,
        );
      },
    );
  const choices = [
    ...STEPS.filter((stage) => settable.includes(stage)).map((stage) => ({
      stage: stage as TrackerStage,
      label: names[stage],
      about: null as string | null,
    })),
    ...ENDINGS.filter(({ stage }) => settable.includes(stage)),
  ];
  return (
    <>
      <Button
        size="sm"
        variant={word ? 'outline' : 'ghost'}
        iconOnly={!word}
        className={word ? own.stagePill : undefined}
        aria-haspopup="dialog"
        aria-label={word ? undefined : `Move ${about}`}
        data-testid="move-card"
        onClick={() => setOpen(true)}
      >
        {word}
        {word ? <span className="visually-hidden">: {about}</span> : null}
        <Icon name={word ? 'down' : 'more'} size={word ? 'sm' : undefined} />
      </Button>
      <Dialog
        size="small"
        title="Move it to"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <Button variant="quiet" disabled={pending} onClick={close}>
            Cancel
          </Button>
        }
      >
        <p className={own.moveAbout}>
          {about}, now at {names[from.current]}.
          {isUndoable ? '' : ' You cannot move it back there afterwards.'}
        </p>
        <ul className={own.moves}>
          {choices.map(({ stage, label, about: means }) => (
            <li key={stage}>
              <button type="button" disabled={pending} onClick={() => move(stage)}>
                <b>{label}</b>
                {means ? <span>{means}</span> : null}
              </button>
            </li>
          ))}
        </ul>
        <Problem error={error} />
      </Dialog>
    </>
  );
}
