'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button, ButtonLink, Drawer, Icon, type IconName } from '@/components/ui';
import { DOC_KINDS, type DocKind } from '../schema';
import styles from './pitch.module.css';

/** Which of the documents under the email are open, and which panel is. */

export type PanelKey = 'proof' | 'files' | 'pay';

interface WorkspaceState {
  /** The email always is; the case study and the resume open under it. */
  open: DocKind[];
  setOpen: (kind: DocKind, isOpen: boolean) => void;
  /** Documents with an editor open: their words are not saved, so they cannot be approved. */
  editing: DocKind[];
  setEditing: (kind: DocKind, isEditing: boolean) => void;
  panel: PanelKey | null;
  setPanel: (key: PanelKey | null) => void;
  /** Open a panel and put the keyboard on one thing in it. */
  show: (hash: string) => void;
  /** The draft was finished while they watched. */
  hasArrived: boolean;
  arrive: () => void;
}

const WorkspaceContext = createContext<WorkspaceState>({
  open: ['email'],
  setOpen: () => undefined,
  editing: [],
  setEditing: () => undefined,
  panel: null,
  setPanel: () => undefined,
  show: () => undefined,
  hasArrived: false,
  arrive: () => undefined,
});

export const useWorkspace = () => useContext(WorkspaceContext);

/** Which panel holds the place a link on this page leads to. Null: it is in the page itself. */
function panelOf(hash: string): PanelKey | null {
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
  // The email way of a role that takes applications here is folded.
  place.closest('details')?.setAttribute('open', '');
  place.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'nearest' });
  const target = place.matches('a, button')
    ? place
    : place.querySelector<HTMLElement>('input:not([disabled]), a, button');
  target?.focus({ preventScroll: true });
}

export function PitchWorkspace({ children }: { children: ReactNode }) {
  const [open, setOpenList] = useState<DocKind[]>(['email']);
  const [editing, setEditingList] = useState<DocKind[]>([]);
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const [hasArrived, setHasArrived] = useState(false);
  const setOpen = useCallback(
    (kind: DocKind, isOpen: boolean) =>
      setOpenList((list) => [...list.filter((item) => item !== kind), ...(isOpen ? [kind] : [])]),
    [],
  );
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
      // A panel covers the page: it leaves before anything behind it is shown.
      setPanel(key);
      const kind = DOC_KINDS.find((each) =>
        document.getElementById(`doc-${each}`)?.querySelector(hash),
      );
      if (kind) setOpen(kind, true);
      setTimeout(() => goTo(hash), AFTER_PANEL_MS);
    },
    [setOpen],
  );
  const arrive = useCallback(() => setHasArrived(true), []);
  const value = useMemo(
    () => ({ open, setOpen, editing, setEditing, panel, setPanel, show, hasArrived, arrive }),
    [open, setOpen, editing, setEditing, panel, show, hasArrived, arrive],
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

export interface SidePanel {
  key: PanelKey;
  icon: IconName;
  label: string;
  title: string;
  /** Something in it needs the person. */
  isYours?: boolean;
  content: ReactNode;
}

/** Everything that is not one of the three steps, in one quiet row: each opens over the page. */
export function MoreAbout({ panels, children }: { panels: SidePanel[]; children?: ReactNode }) {
  const { panel, setPanel } = useWorkspace();
  return (
    <div className={styles.more}>
      <div role="group" aria-label="About this pitch">
        {panels.map((item) => (
          <Button
            key={item.key}
            variant="quiet"
            aria-expanded={panel === item.key}
            aria-haspopup="dialog"
            onClick={() => setPanel(item.key)}
          >
            <Icon name={item.icon} size="sm" />
            {item.label}
            {item.isYours ? (
              <span className={styles.yours}>
                <span className="visually-hidden">, needs you</span>
              </span>
            ) : null}
          </Button>
        ))}
      </div>
      {children}
      {panels.map((item) => (
        <Drawer
          key={item.key}
          title={item.title}
          isOpen={panel === item.key}
          onClose={() => setPanel(null)}
        >
          <div className={styles.sheet}>{item.content}</div>
        </Drawer>
      ))}
    </div>
  );
}

/** The three steps, one under the other. */
export function Steps({ children }: { children: ReactNode }) {
  const { hasArrived } = useWorkspace();
  return (
    <div className={styles.page} data-arrived={hasArrived || undefined}>
      {children}
    </div>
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
export function GoToQuestion({
  id,
  isQuiet,
  children,
}: {
  id: string;
  /** Another button beside it is the main one. */
  isQuiet?: boolean;
  children: ReactNode;
}) {
  const { show } = useWorkspace();
  return (
    <div className={styles.approve}>
      <Button variant={isQuiet ? 'quiet' : 'primary'} onClick={() => show(`#${id}`)}>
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
