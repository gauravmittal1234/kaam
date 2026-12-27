'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { setMatchStateAction } from '@/app/actions/matches';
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
 * Wrap a screen that shows matches. Saving and dismissing go through here, and the last
 * dismissal can be taken back from a bar that stays until the next one.
 */
export function MatchActionsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [undo, setUndo] = useState<{ roleId: number; title: string; previous: MatchState } | null>(
    null,
  );
  const [, startTransition] = useTransition();

  const change = useCallback(
    (roleId: number, title: string, next: MatchState) => {
      setPendingId(roleId);
      startTransition(async () => {
        const result = await setMatchStateAction(roleId, next);
        setPendingId(null);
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
            <div className={styles.undo}>
              <span>Dismissed “{undo.title}”. It will not show in your matches.</span>
              <Button
                size="sm"
                variant="quiet"
                busy={pendingId === undo.roleId}
                onClick={() => change(undo.roleId, undo.title, undo.previous)}
              >
                Undo
              </Button>
            </div>
          ) : null}
        </div>
        {children}
      </div>
    </ActionsContext.Provider>
  );
}

/** Save and dismiss for one match. Must sit inside `MatchActionsProvider`. */
export function MatchButtons({
  roleId,
  title,
  state,
  size = 'sm',
}: {
  roleId: number;
  title: string;
  state: MatchState;
  size?: 'sm' | 'md';
}) {
  const actions = useContext(ActionsContext);
  if (!actions) throw new Error('MatchButtons must be inside MatchActionsProvider.');
  const busy = actions.pendingId === roleId;
  const isSaved = state === 'saved';
  return (
    <div className={styles.buttons}>
      {state === 'dismissed' ? (
        <Button
          size={size}
          variant="quiet"
          disabled={busy}
          aria-label={`Put back ${title}`}
          onClick={() => actions.change(roleId, title, 'new')}
        >
          Put back
        </Button>
      ) : (
        <>
          <Button
            size={size}
            variant="outline"
            disabled={busy}
            aria-pressed={isSaved}
            aria-label={`${isSaved ? 'Saved' : 'Save'} ${title}`}
            onClick={() => actions.change(roleId, title, isSaved ? 'new' : 'saved')}
          >
            <Icon name="bookmark" size="sm" />
            {isSaved ? 'Saved' : 'Save'}
          </Button>
          <Button
            size={size}
            variant="ghost"
            iconOnly
            className={styles.dismiss}
            disabled={busy}
            title="Dismiss"
            aria-label={`Dismiss ${title}`}
            onClick={() => actions.change(roleId, title, 'dismissed')}
          >
            <Icon name="x" size="sm" />
          </Button>
        </>
      )}
    </div>
  );
}
