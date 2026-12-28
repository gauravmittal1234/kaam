'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button, ButtonLink, Drawer, Icon, type IconName } from '@/components/ui';
import { DOC_KINDS, type DocKind } from '../schema';
import styles from './pitch.module.css';

/** Which of the three documents is open, and what stands open beside it. */

export type PanelKey = 'people' | 'proof' | 'files' | 'pay';

interface WorkspaceState {
  open: DocKind;
  setOpen: (kind: DocKind) => void;
  /** Documents with an editor open: their words are not saved, so they cannot be approved. */
  editing: DocKind[];
  setEditing: (kind: DocKind, isEditing: boolean) => void;
  /** Undefined: nobody has pressed anything yet, so the page decides. */
  panel: PanelKey | null | undefined;
  setPanel: (key: PanelKey | null) => void;
  /** Open a panel and put the keyboard on one thing in it. */
  show: (hash: string) => void;
  /** The draft was finished while they watched. */
  hasArrived: boolean;
  arrive: () => void;
}

const WorkspaceContext = createContext<WorkspaceState>({
  open: 'email',
  setOpen: () => undefined,
  editing: [],
  setEditing: () => undefined,
  panel: undefined,
  setPanel: () => undefined,
  show: () => undefined,
  hasArrived: false,
  arrive: () => undefined,
});

export const useWorkspace = () => useContext(WorkspaceContext);

/** Which panel holds the place a link on this page leads to. Null: it is in the page itself. */
function panelOf(hash: string): PanelKey | null {
  if (hash === '#recipients' || hash === '#company-size') return 'people';
  if (hash === '#claims' || hash.startsWith('#claim-')) return 'proof';
  return null;
}

const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** As long as a sheet takes to come up or go down, so that the place is there to go to. */
const AFTER_PANEL_MS = 260;

/** Lights up one place, brings it into view and puts the keyboard on it. */
function goTo(hash: string): void {
  const place = document.getElementById(hash.slice(1));
  if (!place) return;
  for (const old of document.querySelectorAll('[data-lit]')) old.removeAttribute('data-lit');
  place.setAttribute('data-lit', '');
  place.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'nearest' });
  const target = place.matches('a, button')
    ? place
    : place.querySelector<HTMLElement>('input:not([disabled]), a, button');
  target?.focus({ preventScroll: true });
}

export function PitchWorkspace({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<DocKind>('email');
  const [editing, setEditingList] = useState<DocKind[]>([]);
  const [panel, setPanel] = useState<PanelKey | null | undefined>(undefined);
  const [hasArrived, setHasArrived] = useState(false);
  const isWide = useIsWide();
  const setEditing = useCallback(
    (kind: DocKind, isEditing: boolean) =>
      setEditingList((list) => [
        ...list.filter((item) => item !== kind),
        ...(isEditing ? [kind] : []),
      ]),
    [],
  );
  const show = useCallback(
    (hash: string) => {
      const key = panelOf(hash);
      if (key) setPanel(key);
      // A sheet covers the page: it leaves before anything behind it is shown.
      else if (!isWide) setPanel(null);
      setTimeout(() => goTo(hash), isWide ? 30 : AFTER_PANEL_MS);
    },
    [isWide],
  );
  const arrive = useCallback(() => setHasArrived(true), []);
  const value = useMemo(
    () => ({ open, setOpen, editing, setEditing, panel, setPanel, show, hasArrived, arrive }),
    [open, editing, setEditing, panel, show, hasArrived, arrive],
  );
  // Between the words and what stands beside them, a link may lead into a closed panel.
  const follow = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = (event.target as Element).closest?.('a[href^="#"]');
    const hash = link?.getAttribute('href');
    if (!hash || !document.getElementById('pitch-workspace') || hash === `#${SENDING_ID}`) return;
    event.preventDefault();
    show(hash);
  };
  return (
    <WorkspaceContext.Provider value={value}>
      <div id="pitch-workspace" className={styles.workspace} onClickCapture={follow}>
        {children}
      </div>
    </WorkspaceContext.Provider>
  );
}

const WIDE = '(min-width: 1100px)';
const watchWidth = (changed: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};
const useIsWide = () =>
  useSyncExternalStore(
    watchWidth,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

export interface SidePanel {
  key: PanelKey;
  icon: IconName;
  label: string;
  title: string;
  count?: number;
  /** Something in it needs the person. */
  isYours?: boolean;
  content: ReactNode;
}

/**
 * The document in the middle, and what belongs to it behind a few buttons at the side. With room
 * for both, a panel stands beside the words, so that a sentence and its proof are read together.
 * Without it, the panel comes in as a sheet.
 */
export function Desk({
  panels,
  first,
  children,
}: {
  panels: SidePanel[];
  /** Open from the start where there is room beside the document. */
  first: PanelKey | null;
  children: ReactNode;
}) {
  const { panel, setPanel, hasArrived } = useWorkspace();
  const isWide = useIsWide();
  const open = panel === undefined ? (isWide ? first : null) : panel;
  return (
    <div className={styles.bench} data-panel={open && isWide ? '' : undefined}>
      <div className={styles.rail} role="group" aria-label="About this pitch">
        {panels.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-expanded={open === item.key}
            aria-controls={isWide ? `side-${item.key}` : undefined}
            aria-haspopup={isWide ? undefined : 'dialog'}
            onClick={() => setPanel(open === item.key ? null : item.key)}
          >
            <span className={styles.railIcon} data-yours={item.isYours || undefined}>
              <Icon name={item.icon} />
            </span>
            <span>
              {item.label}
              {item.count ? <b> {item.count}</b> : null}
              {item.isYours ? <span className="visually-hidden">, needs you</span> : null}
            </span>
          </button>
        ))}
      </div>
      <div className={styles.page} data-arrived={hasArrived || undefined}>
        {children}
      </div>
      {isWide ? (
        <div className={styles.side} hidden={open === null} data-opened={panel ? '' : undefined}>
          {panels.map((item) => (
            <section
              key={item.key}
              id={`side-${item.key}`}
              aria-label={item.title}
              hidden={open !== item.key}
            >
              <header className={styles.sideHead}>
                <h2>{item.title}</h2>
                <button
                  type="button"
                  aria-label={`Close ${item.label.toLowerCase()}`}
                  onClick={() => setPanel(null)}
                >
                  <Icon name="x" size="sm" />
                </button>
              </header>
              {item.content}
            </section>
          ))}
        </div>
      ) : (
        panels.map((item) => (
          <Drawer
            key={item.key}
            title={item.title}
            isOpen={open === item.key}
            onClose={() => setPanel(null)}
          >
            <div className={styles.sheet}>{item.content}</div>
          </Drawer>
        ))
      )}
    </div>
  );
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
export function ApprovalRegion({
  children,
  label = 'Approval',
  testId = 'approval',
}: {
  children: ReactNode;
  label?: string;
  testId?: string;
}) {
  const isEditing = useWorkspace().editing.length > 0;
  return (
    <section
      className={styles.bar}
      data-rest={isEditing || undefined}
      data-testid={testId}
      aria-label={label}
    >
      {children}
    </section>
  );
}

/** On to the page where they read it once more and apply. Not while words here are unsaved. */
export function ApplyLink({ pitchId }: { pitchId: number }) {
  const isEditing = useWorkspace().editing.length > 0;
  return (
    <div className={styles.approve}>
      {isEditing ? (
        <>
          <Button variant="primary" disabled>
            Review and apply
          </Button>
          <p className={styles.small}>Save or cancel your edit first.</p>
        </>
      ) : (
        <ButtonLink href={`/apply/${pitchId}`} variant="primary">
          Review and apply
        </ButtonLink>
      )}
    </div>
  );
}

/** From the approval bar to what is in the way, with the keyboard on it. */
export function GoToQuestion({ id, children }: { id: string; children: ReactNode }) {
  const { show } = useWorkspace();
  return (
    <div className={styles.approve}>
      <Button variant="primary" onClick={() => show(`#${id}`)}>
        {children}
      </Button>
    </div>
  );
}

export const SENDING_ID = 'sending';

/**
 * Approving and sending both change what is on the screen, on a phone far from the button
 * that was pressed. This brings the person to it: what to do next, or that it has gone.
 */
export function BringToSending({ stage }: { stage: 'review' | 'approved' | 'sent' }) {
  const before = useRef(stage);
  useEffect(() => {
    const hasMovedOn =
      (before.current === 'review' && stage !== 'review') ||
      (before.current === 'approved' && stage === 'sent');
    before.current = stage;
    if (!hasMovedOn) return;
    const card = document.getElementById(SENDING_ID);
    if (!card) return;
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'start' });
  }, [stage]);
  return null;
}

/** The way to Send while its card is out of sight. It leaves once the card it leads to is on the screen. */
export function SendBar() {
  const [isThere, setIsThere] = useState(false);
  useEffect(() => {
    const card = document.getElementById(SENDING_ID);
    if (!card) return;
    const watcher = new IntersectionObserver(([entry]) => setIsThere(!!entry?.isIntersecting));
    watcher.observe(card);
    return () => watcher.disconnect();
  }, []);
  if (isThere) return null;
  return (
    <div className={styles.bar} data-testid="send-bar">
      <p className={styles.barText}>
        <b>Approved, not sent yet.</b>
      </p>
      <ButtonLink href={`#${SENDING_ID}`} variant="primary">
        Review and send
      </ButtonLink>
    </div>
  );
}
