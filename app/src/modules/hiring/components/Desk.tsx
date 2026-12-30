'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button, Card, type ButtonProps } from '@/components/ui';
import { DESK_EVENT, OFFER_TIMES, openDeskPart, type DeskKey } from '@/lib/desk-part';
import styles from './application.module.css';

export type { DeskKey };

export interface DeskPart {
  key: DeskKey;
  label: string;
  count?: number;
  /** Something here waits for the reader. */
  isYours?: boolean;
  children: ReactNode;
  /** Put on the page only while this part is open, such as what marks it as read. */
  whenOpen?: ReactNode;
}

const DESK_ID = 'desk';

const onHash = (changed: () => void) => {
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
};

/** Scrolls only when it is not in the upper half of the window already. */
function bringIn(place: HTMLElement | null): void {
  if (!place) return;
  const { top } = place.getBoundingClientRect();
  if (top < 0 || top > window.innerHeight / 2) place.scrollIntoView({ block: 'start' });
}

/** A button elsewhere on the page that opens one part and brings it into view. */
export function DeskButton({ to, children, ...rest }: ButtonProps & { to: DeskKey }) {
  return (
    <Button {...rest} onClick={() => openDeskPart(to)}>
      {children}
    </Button>
  );
}

/**
 * What the team does with an application, one part at a time. Every part stays on the page, so
 * nothing typed is lost between them. An address such as `#offer` opens that part.
 */
export function Desk({ parts, first }: { parts: DeskPart[]; first: DeskKey }) {
  const id = useId();
  const place = useRef<HTMLDivElement>(null);
  const hash = useSyncExternalStore(
    onHash,
    () => window.location.hash.slice(1),
    () => '',
  );
  // Kept from the first look: an answer that changes whose turn it is does not turn the page.
  const [start] = useState(first);
  const [chosen, setChosen] = useState<DeskKey | null>(null);
  const wanted = hash === OFFER_TIMES ? 'interviews' : hash;
  const linked = parts.find(({ key }) => key === wanted)?.key;
  const open = chosen ?? linked ?? start;

  useEffect(() => {
    const show = (event: Event) => {
      const to = (event as CustomEvent<DeskKey>).detail;
      setChosen(to);
      bringIn(place.current);
      requestAnimationFrame(() =>
        document
          .getElementById(`${DESK_ID}-${to}`)
          ?.querySelector<HTMLElement>('textarea')
          ?.focus({ preventScroll: true }),
      );
    };
    window.addEventListener(DESK_EVENT, show);
    return () => window.removeEventListener(DESK_EVENT, show);
  }, []);
  useEffect(() => {
    if (linked) bringIn(place.current);
  }, [linked]);

  const onKeyDown = (event: KeyboardEvent) => {
    const at = parts.findIndex(({ key }) => key === open);
    const next = {
      ArrowRight: (at + 1) % parts.length,
      ArrowLeft: (at + parts.length - 1) % parts.length,
      Home: 0,
      End: parts.length - 1,
    }[event.key];
    const part = next === undefined ? undefined : parts[next];
    if (!part) return;
    event.preventDefault();
    setChosen(part.key);
    document.getElementById(`${id}-${part.key}`)?.focus();
  };
  return (
    <div ref={place} className={styles.anchor}>
      <Card data-testid="desk">
        <div
          className={styles.deskTabs}
          role="tablist"
          aria-label="Work on this application"
          onKeyDown={onKeyDown}
        >
          {parts.map(({ key, label, count, isYours }) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`${id}-${key}`}
              aria-controls={`${DESK_ID}-${key}`}
              aria-selected={key === open}
              tabIndex={key === open ? 0 : -1}
              data-yours={isYours || undefined}
              onClick={() => setChosen(key)}
            >
              {label}
              {count ? <span>{count.toLocaleString('en-IN')}</span> : null}
              {isYours ? <b className="visually-hidden">, waiting for you</b> : null}
            </button>
          ))}
        </div>
        {parts.map(({ key, children, whenOpen }) => (
          <div
            key={key}
            role="tabpanel"
            id={`${DESK_ID}-${key}`}
            aria-labelledby={`${id}-${key}`}
            hidden={key !== open}
          >
            {children}
            {key === open ? whenOpen : null}
          </div>
        ))}
      </Card>
    </div>
  );
}
