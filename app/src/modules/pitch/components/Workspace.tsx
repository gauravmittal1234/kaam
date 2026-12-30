'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button, Drawer, Icon, type IconName } from '@/components/ui';
import { useOpened } from '../read-marks';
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
  /** Who gets it, unfolded or not by the person. Null: as the page has it. */
  isChoosing: boolean | null;
  setChoosing: (isChoosing: boolean) => void;
  /** The two files that go with the email, and whether each was opened as it is now. */
  files: { kind: DocKind; isOpened: boolean | null }[];
  /** The draft was finished while they watched. */
  hasArrived: boolean;
  /** With what to say about it at the head of the draft, if anything. */
  arrive: (news?: string) => void;
  news: string | null;
}

const WorkspaceContext = createContext<WorkspaceState>({
  open: ['email'],
  setOpen: () => undefined,
  editing: [],
  setEditing: () => undefined,
  panel: null,
  setPanel: () => undefined,
  show: () => undefined,
  isChoosing: null,
  setChoosing: () => undefined,
  files: [],
  hasArrived: false,
  arrive: () => undefined,
  news: null,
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
  place.scrollIntoView({
    behavior: isCalm() ? 'auto' : 'smooth',
    block: hash.startsWith('#doc-') ? 'start' : 'nearest',
  });
  const target = place.matches('a, button')
    ? place
    : (place.querySelector(`#${CHOICES_ID}`) ?? place).querySelector<HTMLElement>(
        'input:not([disabled]), a, button',
      );
  target?.focus({ preventScroll: true });
}

/** Where the people it goes to are changed: folded away until it is asked for. */
export const CHOICES_ID = 'recipient-choices';
const PEOPLE_HASHES = ['#recipients'];

const NO_FILES: { kind: DocKind; versionNo: number }[] = [];

export function PitchWorkspace({
  pitchId,
  files: held = NO_FILES,
  children,
}: {
  pitchId: number;
  /** The case study and the resume, while they can still be read before sending. */
  files?: { kind: DocKind; versionNo: number }[];
  children: ReactNode;
}) {
  const [open, setOpenList] = useState<DocKind[]>(['email']);
  const [editing, setEditingList] = useState<DocKind[]>([]);
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const [hasArrived, setHasArrived] = useState(false);
  const [isChoosing, setChoosing] = useState<boolean | null>(null);
  const opened = useOpened(pitchId, held);
  const files = held.map(({ kind }) => ({ kind, isOpened: opened ? !!opened[kind] : null }));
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
      if (PEOPLE_HASHES.includes(hash)) setChoosing(true);
      const kind = DOC_KINDS.find(
        (each) =>
          hash === `#doc-${each}` || document.getElementById(`doc-${each}`)?.querySelector(hash),
      );
      if (kind) setOpen(kind, true);
      setTimeout(() => goTo(hash), AFTER_PANEL_MS);
    },
    [setOpen],
  );
  const [news, setNews] = useState<string | null>(null);
  const arrive = useCallback((text?: string) => {
    setHasArrived(true);
    // The page also finds out by itself that the draft is there: what was said first stays.
    if (text) setNews((said) => said ?? text);
  }, []);
  const value: WorkspaceState = {
    open,
    setOpen,
    editing,
    setEditing,
    panel,
    setPanel,
    show,
    isChoosing,
    setChoosing,
    files,
    hasArrived,
    arrive,
    news,
  };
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
  const [isOpen, setOpen] = useState(false);
  const restId = useId();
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
      {children ? (
        <>
          {/* A phone keeps the seldom ones for a press. With room they stand in the row. */}
          <button
            type="button"
            className={styles.moreRest}
            aria-expanded={isOpen}
            aria-controls={restId}
            onClick={() => setOpen(!isOpen)}
          >
            Other ways and more
            <Icon name="down" size="sm" />
          </button>
          <div id={restId} className={styles.rest} data-open={isOpen || undefined}>
            {children}
          </div>
        </>
      ) : null}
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

/**
 * First in the note above a draft that came in while they watched. In the page and not over it: on a
 * phone the notice at the foot would lie on the words that are to be read. The keyboard goes to it,
 * because what they pressed is gone.
 */
export function ArrivedNews() {
  const { news } = useWorkspace();
  const place = useRef<HTMLElement>(null);
  useEffect(() => {
    if (news) place.current?.focus();
  }, [news]);
  return news ? (
    <b ref={place} tabIndex={-1} className={styles.news} data-testid="draft-news">
      {news}{' '}
    </b>
  ) : null;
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
  label = 'Send this pitch',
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
      data-action-bar
      data-rest={isEditing || undefined}
      data-testid={testId}
      aria-label={label}
    >
      {children}
    </section>
  );
}

/** Who gets it, on one line. Everything that changes it is behind the button. */
export function RecipientFold({
  line,
  label,
  openLabel = 'Done',
  openTitle,
  isNeeded = false,
  aside,
  hint,
  testId,
  children,
}: {
  line: ReactNode;
  /** The button that unfolds it. */
  label: string;
  openLabel?: string;
  /** Stands in for the line while it is unfolded, where what is unfolded says the same. */
  openTitle?: string;
  /** Something is missing: it stands open, with nothing to press first. */
  isNeeded?: boolean;
  /** One thing to do beside the line, while it is folded. */
  aside?: ReactNode;
  /** What would make it better, said while it is folded. */
  hint?: ReactNode;
  testId?: string;
  children: ReactNode;
}) {
  const { isChoosing, setChoosing } = useWorkspace();
  const isOpen = isNeeded || (isChoosing ?? false);
  return (
    <div className={styles.to} id="recipients" data-testid="recipients">
      <div className={styles.toLine} data-under={label.length > 12 || undefined}>
        {isOpen && !isNeeded && openTitle ? <b>{openTitle}</b> : line}
        {!isOpen && aside ? <div className={styles.toAside}>{aside}</div> : null}
        {isNeeded ? null : (
          <Button
            size="sm"
            variant="quiet"
            aria-expanded={isOpen}
            aria-controls={CHOICES_ID}
            data-testid="change-recipient"
            onClick={() => setChoosing(!isOpen)}
          >
            {isOpen ? openLabel : label}
          </Button>
        )}
      </div>
      {!isOpen && hint ? (
        <p className={styles.toHint} data-testid="recipient-hint">
          <Icon name="idea" size="sm" />
          <span>{hint}</span>
        </p>
      ) : null}
      <div id={CHOICES_ID} data-testid={testId} hidden={!isOpen}>
        {children}
      </div>
    </div>
  );
}

const FILE_NAME: Partial<Record<DocKind, string>> = {
  case_study: 'Case study',
  resume: 'Resume',
};

/** Whether a file was opened, in words and in shape. */
export function OpenedMark({ kind }: { kind: DocKind }) {
  const file = useWorkspace().files.find((one) => one.kind === kind);
  if (!file || file.isOpened === null) return null;
  return (
    <span className={styles.openedMark} data-opened={file.isOpened || undefined}>
      {file.isOpened ? <Icon name="check" size="sm" /> : null}
      {file.isOpened ? 'Opened' : 'Not opened'}
    </span>
  );
}

/** The two files are part of what is read: named beside the step, each a press away. */
export function FilesToRead() {
  const { files, show } = useWorkspace();
  if (files.length === 0) return null;
  return (
    <div className={styles.toRead} role="group" aria-label="Goes with the email">
      {files.map(({ kind }) => (
        <button key={kind} type="button" onClick={() => show(`#doc-${kind}`)}>
          <Icon name="file" size="sm" />
          {FILE_NAME[kind]}
          <OpenedMark kind={kind} />
        </button>
      ))}
    </div>
  );
}

/**
 * Said once, calmly, before it goes: which files they have not looked at, and which words are
 * not checked. One note for both. It stops nothing.
 */
export function UnopenedNote({
  onOpen,
  unchecked,
}: {
  onOpen: () => void;
  /** "This pitch has 2 sentences not checked.", where there are any. */
  unchecked: string | null;
}) {
  const { files, show } = useWorkspace();
  const unopened = files.filter((file) => file.isOpened === false);
  if (unopened.length === 0 && !unchecked) return null;
  const names = unopened.map(({ kind }) => `the ${FILE_NAME[kind]?.toLowerCase()}`).join(' or ');
  return (
    <p className={styles.unopened} data-testid="before-it-goes">
      <Icon name={unchecked ? 'alert' : 'file'} size="sm" />
      <span>
        {unchecked ? <span data-testid="send-unchecked">{unchecked} </span> : null}
        {unopened[0] ? (
          <span data-testid="unopened">
            You have not opened {names} yet.{' '}
            <button
              type="button"
              onClick={() => {
                onOpen();
                show(`#doc-${unopened[0]!.kind}`);
              }}
            >
              Open the {FILE_NAME[unopened[0].kind]?.toLowerCase()}
            </button>
          </span>
        ) : null}
      </span>
    </p>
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
 * Sending changes the top of the page, far from the button that was pressed. This brings the
 * person to it: that it is on its way, that it has gone, or why it did not.
 */
export function BringToSending({ stage }: { stage: 'review' | 'sending' | 'failed' | 'sent' }) {
  const before = useRef(stage);
  useEffect(() => {
    const hasMovedOn = before.current !== stage && stage !== 'review';
    before.current = stage;
    if (!hasMovedOn) return;
    const card = document.getElementById(SENDING_ID);
    if (!card) return;
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ behavior: isCalm() ? 'auto' : 'smooth', block: 'center' });
  }, [stage]);
  return null;
}
