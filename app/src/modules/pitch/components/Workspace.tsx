'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { DOC_KINDS, type DocKind } from '../schema';
import styles from './pitch.module.css';

/** Which of the three documents is open. The evidence beside it follows. */

interface WorkspaceState {
  open: DocKind;
  setOpen: (kind: DocKind) => void;
  /** Documents with an editor open: their words are not saved, so they cannot be approved. */
  editing: DocKind[];
  setEditing: (kind: DocKind, isEditing: boolean) => void;
}

const WorkspaceContext = createContext<WorkspaceState>({
  open: 'email',
  setOpen: () => undefined,
  editing: [],
  setEditing: () => undefined,
});

export const useWorkspace = () => useContext(WorkspaceContext);

export function PitchWorkspace({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<DocKind>('email');
  const [editing, setEditingList] = useState<DocKind[]>([]);
  const setEditing = useCallback(
    (kind: DocKind, isEditing: boolean) =>
      setEditingList((list) => [
        ...list.filter((item) => item !== kind),
        ...(isEditing ? [kind] : []),
      ]),
    [],
  );
  const value = useMemo(
    () => ({ open, setOpen, editing, setEditing }),
    [open, editing, setEditing],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

const TAB_LABEL: Record<DocKind, string> = {
  email: 'Email',
  case_study: 'Case study',
  resume: 'Resume',
};

/** The three documents as tabs. `toCheck`: sentences in each that are not backed or not checked. */
export function DocumentTabs({ toCheck }: { toCheck: Record<DocKind, number> }) {
  const { open, setOpen } = useWorkspace();
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const at = DOC_KINDS.indexOf(open);
    const next = {
      ArrowRight: (at + 1) % DOC_KINDS.length,
      ArrowLeft: (at + DOC_KINDS.length - 1) % DOC_KINDS.length,
      Home: 0,
      End: DOC_KINDS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const kind = DOC_KINDS[next] as DocKind;
    setOpen(kind);
    list.current?.querySelector<HTMLElement>(`#tab-${kind}`)?.focus();
  };
  return (
    <div
      ref={list}
      className={styles.tabs}
      role="tablist"
      aria-label="Your pitch"
      onKeyDown={onKeyDown}
    >
      {DOC_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          role="tab"
          id={`tab-${kind}`}
          aria-controls={`panel-${kind}`}
          aria-selected={open === kind}
          tabIndex={open === kind ? 0 : -1}
          onClick={() => setOpen(kind)}
        >
          {TAB_LABEL[kind]}
          {toCheck[kind] > 0 ? (
            <span className={styles.tabCount}>
              {toCheck[kind]}
              <span className="visually-hidden"> to check</span>
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/** Shown only while its document is open. Kept in the page, so an open editor is not lost. */
export function WithDocument({ kind, children }: { kind: DocKind; children: ReactNode }) {
  return <div hidden={useWorkspace().open !== kind}>{children}</div>;
}

/** An attachment of the email: opens the document it stands for. */
export function OpenDocument({ kind, children }: { kind: DocKind; children: ReactNode }) {
  const { setOpen } = useWorkspace();
  return (
    <button
      type="button"
      className={styles.file}
      onClick={() => {
        setOpen(kind);
        document.getElementById(`tab-${kind}`)?.focus();
      }}
    >
      {children}
    </button>
  );
}

/** The approval bar. It leaves the bottom of the window while an editor is open. */
export function ApprovalRegion({ children }: { children: ReactNode }) {
  const isEditing = useWorkspace().editing.length > 0;
  return (
    <section
      className={isEditing ? `${styles.bar} ${styles.barAtRest}` : styles.bar}
      data-testid="approval"
      aria-label="Approval"
    >
      {children}
    </section>
  );
}
