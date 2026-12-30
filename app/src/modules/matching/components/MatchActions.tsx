'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { setMatchStateAction } from '@/app/actions/matches';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';
import type { MatchState } from '../types';
import styles from './matches.module.css';

interface Actions {
  change: (roleId: number, title: string, next: MatchState) => void;
  /** The role whose change is on its way to the server. */
  pendingId: number | null;
}

const ActionsContext = createContext<Actions | null>(null);

/**
 * Wrap a screen that shows matches. Saving and "not for me" go through here, and the
 * last "not for me" can be taken back from a bar that stays until the next one or until it is closed.
 */
export function MatchActionsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const [undo, setUndo] = useState<{ roleId: number; title: string; previous: MatchState } | null>(
    null,
  );
  const [, startTransition] = useTransition();

  const change = useCallback(
    (roleId: number, title: string, next: MatchState) => {
      if (pending.current === roleId) return;
      pending.current = roleId;
      setPendingId(roleId);
      startTransition(async () => {
        const result = await reach(() => setMatchStateAction(roleId, next));
        setPendingId(null);
        pending.current = null;
        if (!result.ok) {
          toast(result.error);
          return;
        }
        setUndo(next === 'dismissed' ? { roleId, title, previous: result.previous } : null);
      });
    },
    [toast],
  );

  const value = useMemo(() => ({ change, pendingId }), [change, pendingId]);
  return (
    <ActionsContext.Provider value={value}>
      <div>
        <div role="status" aria-live="polite">
          {undo ? (
            <div className={styles.undo} data-bottom-bar>
              <span>Moved “{undo.title}” to Not for me.</span>
              <Button
                size="sm"
                variant="quiet"
                busy={pendingId === undo.roleId}
                onClick={() => change(undo.roleId, undo.title, undo.previous)}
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
        {children}
      </div>
    </ActionsContext.Provider>
  );
}

/** Save for one match, or put it back. Must sit inside `MatchActionsProvider`. */
export function SaveButton({
  roleId,
  title,
  state,
  iconOnly,
  isIconOnPhone,
}: {
  roleId: number;
  title: string;
  state: MatchState;
  /** In a list: the icon alone, with its name for screen readers and on hover. */
  iconOnly?: boolean;
  /** On a phone the icon stands alone in a corner. */
  isIconOnPhone?: boolean;
}) {
  const { change, pendingId } = useMatchActions();
  const isSaved = state === 'saved';
  // Saved by a click just now, and not on arrival: it says so with a small jump.
  const [wasClicked, setWasClicked] = useState(false);
  if (state === 'dismissed') {
    return (
      <Button
        data-corner="words"
        aria-busy={pendingId === roleId || undefined}
        aria-label={`Put back ${title}`}
        onClick={() => change(roleId, title, 'new')}
      >
        Put back
      </Button>
    );
  }
  const word = isSaved ? 'Saved' : 'Save';
  return (
    <Button
      iconOnly={iconOnly}
      data-corner={iconOnly ? 'icon' : undefined}
      data-just={(wasClicked && isSaved) || undefined}
      className={
        iconOnly
          ? undefined
          : [styles.save, isIconOnPhone && styles.corner].filter(Boolean).join(' ')
      }
      aria-busy={pendingId === roleId || undefined}
      aria-pressed={isSaved}
      title={iconOnly ? word : undefined}
      aria-label={`${word} ${title}`}
      onClick={() => {
        setWasClicked(true);
        change(roleId, title, isSaved ? 'new' : 'saved');
      }}
    >
      <Icon name="bookmark" size={iconOnly ? 'md' : 'sm'} />
      {iconOnly ? null : <span className={styles.word}>{word}</span>}
    </Button>
  );
}

/** "Not for me" for one match. Must sit inside `MatchActionsProvider`. */
export function NotForMeButton({
  roleId,
  title,
  iconOnly,
}: {
  roleId: number;
  title: string;
  iconOnly?: boolean;
}) {
  const { change, pendingId } = useMatchActions();
  return (
    <Button
      variant={iconOnly ? 'outline' : 'ghost'}
      iconOnly={iconOnly}
      data-corner={iconOnly ? 'icon' : undefined}
      data-closes
      aria-busy={pendingId === roleId || undefined}
      title={iconOnly ? 'Not for me' : undefined}
      aria-label={`Not for me: ${title}`}
      onClick={() => change(roleId, title, 'dismissed')}
    >
      {iconOnly ? <Icon name="x" /> : 'Not for me'}
    </Button>
  );
}

function useMatchActions(): Actions {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error('Match buttons must be inside MatchActionsProvider.');
  return actions;
}
