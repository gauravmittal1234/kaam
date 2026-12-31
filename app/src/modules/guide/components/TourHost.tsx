'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { endTourAction, startTourAction, tourStopAction } from '@/app/actions/guide';
import { reach } from '@/components/forms';
import { Button, Icon, useToast } from '@/components/ui';
import {
  LAST,
  minutesOf,
  TOUR_PARAM,
  tourHome,
  tourStops,
  WELCOME,
  type TourView,
} from '../tour/stops';
import type { TipView } from '../types';
import { TipHost } from './TipHost';
import { useTourPlace } from './TourPlace';
import { TourPicture, WelcomePicture } from './TourPictures';
import styles from './tour.module.css';
import { bringIntoView, findAnchor, isLoading, place, type Lit } from './tour-light';

/** The first card, a stop by its place, or the last card. */
type At = number | typeof WELCOME;
/**
 * off: nothing shows. offer: the first card, waiting on Home. on: under way. away: under way, and
 * they are on a page that is no part of it, so only a small card stands there.
 */
type Mode = 'off' | 'offer' | 'on' | 'away';

/** A page has this long to come before the stop is shown without its control. */
const PAGE_MS = 12_000;
/** Once the page is there, the real control has this long before the next best is lit. */
const CONTROL_MS = 900;
const LOOK_MS = 60;
const GLIDE_MS = 520;

const never = () => () => undefined;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const pathOf = (href: string) => href.split('?')[0] as string;

/** What Home asks for next, read from Home itself, so that the last card can never disagree. */
const NEXT_STEP = [
  '[data-testid="next-steps"]',
  '[data-testid="join-form"]',
  '[data-testid="verify-form"]',
  '[data-testid="code-form"]',
];
interface NextStep {
  title: string;
  label: string;
  control: HTMLElement;
  isForm: boolean;
}
function readNextStep(region: HTMLElement | null): NextStep | null {
  if (!region) return null;
  const isForm = region.matches('form');
  const control = region.querySelector<HTMLElement>(
    isForm ? 'input:not([type="hidden"])' : 'a[href], button',
  );
  if (!control) return null;
  const words = control.cloneNode(true) as HTMLElement;
  words.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());
  const label = words.textContent?.trim();
  const title = region.querySelector('h1, h2, h3')?.textContent?.trim();
  return isForm
    ? { title: 'Set up your company', label: 'Set it up now', control, isForm }
    : label
      ? { title: title ?? label, label, control, isForm }
      : null;
}

/**
 * The frame of a page, with the guided tour over it and its tips. Both are here so that no tip can
 * show during the tour.
 */
export function TourHost({
  tour,
  tips,
  children,
}: {
  /** Null where there is nothing to show around in. */
  tour: TourView | null;
  tips: TipView[];
  children: ReactNode;
}) {
  const [isUnderWay, setUnderWay] = useState(tour?.state === 'running');
  const [seen, setSeen] = useState<readonly string[]>([]);
  const onSeen = useCallback(
    (ids: readonly string[] = []) =>
      setSeen((now) => (ids.every((id) => now.includes(id)) ? now : [...now, ...ids])),
    [],
  );
  const left = useMemo(
    () => (isUnderWay ? [] : tips.filter((tip) => !seen.includes(tip.id))),
    [isUnderWay, tips, seen],
  );
  // Only in the browser: it stands over the page, at the end of the document.
  const isInBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <TipHost tips={left}>
      {children}
      {tour && isInBrowser ? <Tour tour={tour} onUnderWay={setUnderWay} onSeen={onSeen} /> : null}
    </TipHost>
  );
}

function Tour({
  tour,
  onUnderWay,
  onSeen,
}: {
  tour: TourView;
  onUnderWay: (isUnderWay: boolean) => void;
  onSeen: (tips?: readonly string[]) => void;
}) {
  const { side } = tour;
  const stops = tourStops(side);
  const home = tourHome(side);
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  const saved = stops.findIndex((stop) => stop.id === tour.stop);
  const [mode, setMode] = useState<Mode>(
    tour.state === 'offer' ? 'offer' : tour.state === 'running' ? 'on' : 'off',
  );
  /** Where they are going, and what the card shows: the same once the page has come. */
  const [to, setTo] = useState<At>(
    tour.state === 'running' ? (tour.stop === LAST ? stops.length : Math.max(0, saved)) : WELCOME,
  );
  const [shown, setShown] = useState<{ at: At; lit: Lit | null; next: NextStep | null } | null>(
    null,
  );
  /** They pressed "Show me around": the first card stays until the first stop is there. */
  const [isFromWelcome, setFromWelcome] = useState(false);
  /** Pressing a button brought them: the page is asked for. A reload or Back asks for nothing. */
  const isLed = useRef(false);
  const job = useRef<Promise<number | null>>(Promise.resolve(tour.jobId));

  /** What the server knows. After a reload there is nothing new to tell it. */
  const known = useRef(tour.stop);

  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  const hrefOf = useCallback(
    (at: At, jobId: number | null) =>
      typeof at === 'number' && at < stops.length ? stops[at]!.href(jobId) : home,
    [home, stops],
  );
  const start = useCallback(() => {
    known.current = stops[0]!.id;
    job.current = reach(startTourAction).then((result) =>
      result.ok ? (result.jobId ?? null) : null,
    );
    isLed.current = true;
    setTo(0);
    setMode('on');
    onUnderWay(true);
  }, [onUnderWay, stops]);

  // "Take the tour", on the page that Help opens: the address asks for it.
  const isAsked = query.get(TOUR_PARAM) === '1';
  useEffect(() => {
    if (!isAsked) return;
    const frame = requestAnimationFrame(() => {
      window.history.replaceState(null, '', pathname);
      start();
    });
    return () => cancelAnimationFrame(frame);
  }, [isAsked, pathname, start]);

  // Bring the page of the stop, wait for its control, and only then change the card.
  useEffect(() => {
    if (mode !== 'on' || shown?.at === to) return;
    let isOver = false;
    const go = async () => {
      // The first page needs no job, and does not wait for it.
      const jobId = to === 0 || to === stops.length ? null : await job.current;
      if (isOver) return;
      const href = hrefOf(to, jobId);
      const wanted = pathOf(href);
      const from = here.current;
      if (from !== wanted) {
        if (!isLed.current) {
          setMode('away');
          return;
        }
        router.push(href);
      }
      isLed.current = false;
      const began = performance.now();
      let cameAt: number | null = null;
      const anchors = to === stops.length ? NEXT_STEP : stops[to as number]!.anchors;
      for (;;) {
        await pause(LOOK_MS);
        if (isOver) return;
        const now = performance.now();
        // A page can send them on to another one. That is where they are, then.
        if ((here.current === wanted || here.current !== from) && !isLoading()) cameAt ??= now;
        else cameAt = null;
        const best = cameAt === null ? null : findAnchor(anchors);
        const isWaitOver = cameAt !== null && now - cameAt > CONTROL_MS;
        if (best?.isBest || isWaitOver || now - began > PAGE_MS) {
          setShown({
            at: to,
            lit: best,
            next: readNextStep(isLast(to) ? (best?.element ?? null) : null),
          });
          const id = isLast(to) ? LAST : stops[to as number]!.id;
          if (!isLast(to)) onSeen(stops[to as number]!.tips);
          if (known.current !== id) {
            known.current = id;
            void job.current.then(() => reach(() => tourStopAction(id)));
          }
          const after = hrefOf(typeof to === 'number' ? to + 1 : 0, await job.current);
          if (!isLast(to)) router.prefetch(after);
          return;
        }
      }
    };
    const isLast = (at: At) => at === stops.length;
    void go();
    return () => {
      isOver = true;
    };
  }, [mode, to, shown, stops, hrefOf, router, onSeen]);

  // The browser's own Back: the stop that belongs to that page, or the small card.
  useEffect(() => {
    if (mode !== 'on') return;
    const onPop = () => {
      void job.current.then((jobId) => {
        const path = window.location.pathname;
        const isAt = (index: number) => pathOf(hrefOf(index, jobId)) === path;
        const at = typeof to === 'number' ? to : 0;
        const order = [
          ...Array.from({ length: at }, (_, index) => at - 1 - index),
          ...Array.from({ length: stops.length - at }, (_, index) => at + index),
        ];
        const found = order.find(isAt);
        if (found === undefined) {
          if (at === stops.length && path === home) return;
          setShown(null);
          setMode('away');
        } else setTo(found);
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [mode, to, stops, home, hrefOf]);

  const goTo = (at: number) => {
    isLed.current = true;
    setTo(at);
  };
  const leave = (at: string) => {
    setMode('off');
    setShown(null);
    setTo(WELCOME);
    setFromWelcome(false);
    onUnderWay(false);
    void job.current.then(() => reach(() => endTourAction(at)));
  };
  /** Closed before its end, in any way. It says where to find it again. */
  const close = () => {
    const at = to === WELCOME ? WELCOME : to === stops.length ? LAST : stops[to]!.id;
    leave(at);
    if (at !== LAST) {
      toast('You can start it again: press your picture, then Help.', { duration: 6000 });
    }
  };
  const isBusy = mode === 'on' && shown !== null && shown.at !== to;
  const tourPlace = useTourPlace();
  const [isRoomy] = useState(() => window.matchMedia('(min-width: 961px)').matches);

  const isOffered = mode === 'offer' && pathname === home && !isAsked;
  if (isOffered || (mode === 'on' && !shown && isFromWelcome)) {
    const isQuiet = !tour.isSetUp;
    const slot = isQuiet && isRoomy ? tourPlace : null;
    if (isQuiet && isRoomy && !slot) return null;
    return (
      <TourDialog
        key="tour"
        isModal={!isQuiet}
        slot={slot}
        lit={null}
        stop={WELCOME}
        onClose={close}
      >
        <Welcome
          tour={tour}
          isQuiet={isQuiet}
          isBusy={mode === 'on'}
          onStart={() => {
            setFromWelcome(true);
            start();
          }}
          onClose={close}
        />
      </TourDialog>
    );
  }
  if (mode === 'away') {
    const at = typeof to === 'number' ? to : 0;
    return (
      <TourDialog key="tour" isModal={false} lit={null} onClose={close}>
        <Paused
          text={
            at < stops.length
              ? `You were at stop ${at + 1} of ${stops.length}: ${stops[at]!.title}.`
              : 'Only the last card is left.'
          }
          onGo={() => {
            isLed.current = true;
            setMode('on');
          }}
          onClose={close}
        />
      </TourDialog>
    );
  }
  if (mode !== 'on' || !shown) return null;
  if (shown.at === stops.length) {
    return (
      <TourDialog
        key="tour"
        isModal
        lit={shown.lit}
        stop={LAST}
        onClose={() => leave(LAST)}
        onBack={() => goTo(stops.length - 1)}
      >
        <Last
          side={side}
          next={shown.next}
          onBack={() => goTo(stops.length - 1)}
          isBusy={isBusy}
          onClose={() => leave(LAST)}
          onGo={() => {
            const control = shown.next?.control;
            leave(LAST);
            // Once the page can be used again.
            setTimeout(() => {
              if (!control?.isConnected) return;
              control.focus();
              if (!shown.next?.isForm) control.click();
            }, 0);
          }}
        />
      </TourDialog>
    );
  }
  const index = shown.at as number;
  const stop = stops[index]!;
  const goOn = () => {
    if (!isBusy) goTo(index + 1);
  };
  const goBack = () => {
    if (!isBusy && index > 0) goTo(index - 1);
  };
  /** The real thing is lit. A tab of the bar is not it: the picture says what is behind it. */
  const isRealLit = shown.lit?.isBest === true && stop.anchors.length > 1;
  const hasPicture = stop.picture && !(stop.isPictureSpare && shown.lit?.isBest);
  return (
    <TourDialog
      key="tour"
      isModal
      lit={shown.lit}
      stop={stop.id}
      onClose={close}
      onNext={goOn}
      onBack={goBack}
    >
      <Card
        key={stop.id}
        title={stop.title}
        said={`Stop ${index + 1} of ${stops.length}. ${stop.title}. ${stop.text}`}
        onClose={close}
        isPictureBeside={isRealLit}
        picture={hasPicture ? <TourPicture kind={stop.picture!} name={tour.name} /> : null}
        foot={
          <>
            <Progress at={index} of={stops.length} />
            {index > 0 ? (
              <Button variant="ghost" onClick={goBack}>
                Back
              </Button>
            ) : null}
            <Button variant="primary" data-autofocus busy={isBusy} onClick={goOn}>
              Next
            </Button>
          </>
        }
      >
        {stop.text}
      </Card>
    </TourDialog>
  );
}

// --- the layer: what is lit, what is dimmed, where the card stands ------------------------------

function TourDialog({
  isModal,
  slot = null,
  lit,
  stop,
  onClose,
  onNext,
  onBack,
  children,
}: {
  /** False: a small card at the foot, with the page free to use. */
  isModal: boolean;
  /** A place in the page itself to stand in, as one line of it. */
  slot?: HTMLElement | null;
  lit: Lit | null;
  stop?: string;
  onClose: () => void;
  onNext?: () => void;
  onBack?: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const title = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (isModal) element.showModal();
    // Not show(): that would take the keyboard away from the page.
    else element.setAttribute('open', '');
    return () => element.close();
  }, [isModal]);

  // The keyboard is on the button that leads on, at each stop.
  useEffect(() => {
    if (!isModal) return;
    dialog.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  }, [isModal, stop]);

  // Glide to the new place, then stay with the lit thing while the page moves or changes size.
  useLayoutEffect(() => {
    const [layer, box] = [dialog.current, card.current];
    if (!layer || !box || !isModal) return;
    const scrolled = lit ? bringIntoView(lit, box) : 0;
    place(layer, box, lit, scrolled);
    const glideTo = performance.now() + (layer.dataset.placed ? GLIDE_MS : 0);
    layer.dataset.placed = '';
    let frame = 0;
    const follow = (now: number) => {
      const isGliding = now < glideTo;
      layer.toggleAttribute('data-glide', isGliding);
      if (!isGliding) place(layer, box, lit, 0);
      frame = requestAnimationFrame(follow);
    };
    layer.toggleAttribute('data-glide', glideTo > performance.now());
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [isModal, lit]);

  // With the page free to use, Escape is the page's own while something else is open.
  useEffect(() => {
    if (isModal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const other = 'dialog[open]:not([data-tour-dialog]), [popover]:popover-open';
      if (document.querySelector(`${other}, #account-menu:not([hidden])`)) return;
      close.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [isModal]);

  return createPortal(
    <dialog
      ref={dialog}
      className={styles.layer}
      data-tour-dialog=""
      data-testid="tour"
      data-stop={stop}
      data-quiet={(!isModal && !slot) || undefined}
      data-in-page={slot ? true : undefined}
      data-lit={lit ? true : undefined}
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        // A browser may close it on a second Escape without asking.
        if (event.target === dialog.current && dialog.current.isConnected && isModal) {
          if (!dialog.current.open) onClose();
        }
      }}
      onKeyDown={(event) => {
        const isInPicture = (event.target as Element).closest('[data-picture]');
        if (isInPicture || event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === 'ArrowRight') onNext?.();
        if (event.key === 'ArrowLeft') onBack?.();
      }}
    >
      {/* The lit part. Pressing it goes on: the next stop is what pressing it would lead to. */}
      {isModal ? <div className={styles.light} aria-hidden="true" onClick={onNext} /> : null}
      <div ref={card} className={styles.place}>
        <TitleId.Provider value={title}>{children}</TitleId.Provider>
      </div>
    </dialog>,
    slot ?? document.body,
  );
}

// --- the cards --------------------------------------------------------------------------------

/** The heading of the card is the name of the layer. */
const TitleId = createContext('');

function Close({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className={styles.close} aria-label="Close the tour" onClick={onClose}>
      <Icon name="x" />
    </button>
  );
}

function Card({
  title,
  said,
  picture,
  isPictureBeside,
  foot,
  onClose,
  children,
}: {
  title: string;
  /** Read out when the card changes: the keyboard stays on its button. */
  said: string;
  picture: ReactNode;
  /** The real thing shows as well. A small screen then leaves the picture out. */
  isPictureBeside?: boolean;
  foot: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.card}>
      <div className={styles.in}>
        <div className={styles.words}>
          <h2 id={useContext(TitleId)}>{title}</h2>
          <p>{children}</p>
        </div>
        {picture ? <div data-picture={isPictureBeside ? 'beside' : ''}>{picture}</div> : null}
      </div>
      <div className={styles.foot}>{foot}</div>
      <Close onClose={onClose} />
      <Said>{said}</Said>
    </div>
  );
}

/** Set a moment after it is there: a line that comes with its words already in it is not read. */
function Said({ children }: { children: string }) {
  const [words, setWords] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setWords(children), 120);
    return () => clearTimeout(timer);
  }, [children]);
  return (
    <p className="visually-hidden" aria-live="polite">
      {words}
    </p>
  );
}

function Progress({ at, of }: { at: number; of: number }) {
  return (
    <p className={styles.progress}>
      <span aria-hidden="true">
        {Array.from({ length: of }, (_, index) => (
          <i key={index} data-done={index <= at || undefined} />
        ))}
      </span>
      {at + 1} of {of}
    </p>
  );
}

const DOES = {
  candidate:
    'Rolish finds jobs that fit you, drafts a pitch for each one, and sends nothing without your yes.',
  hiring: 'On Rolish, everybody who applies shows you how they would do the job.',
} as const;

function Welcome({
  tour,
  isQuiet,
  isBusy,
  onStart,
  onClose,
}: {
  tour: TourView;
  isQuiet: boolean;
  isBusy: boolean;
  onStart: () => void;
  onClose: () => void;
}) {
  const count = tourStops(tour.side).length;
  const minutes = minutesOf(count);
  return (
    <div className={styles.card} data-welcome="">
      {isQuiet ? null : <WelcomePicture side={tour.side} />}
      <div className={styles.in}>
        <div className={styles.words}>
          <h2 id={useContext(TitleId)}>Welcome to Rolish{tour.name ? `, ${tour.name}` : ''}</h2>
          <p>{DOES[tour.side]}</p>
        </div>
      </div>
      <div className={styles.foot}>
        <Button
          // Beside the first step of Home, which is the one filled button there.
          variant={isQuiet ? 'quiet' : 'primary'}
          data-autofocus={isQuiet ? undefined : true}
          busy={isBusy}
          onClick={onStart}
        >
          Show me around
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Not now
        </Button>
        <p className={styles.length}>
          {isQuiet ? 'About' : `${count} stops, about`} {minutes}{' '}
          {minutes === 1 ? 'minute' : 'minutes'}
        </p>
      </div>
      {isQuiet ? <Said>A short tour is ready on this page.</Said> : null}
    </div>
  );
}

function Paused({ text, onGo, onClose }: { text: string; onGo: () => void; onClose: () => void }) {
  return (
    <div className={styles.card}>
      <div className={styles.in}>
        <div className={styles.words}>
          <h2 id={useContext(TitleId)}>Go on with the tour?</h2>
          <p>{text}</p>
        </div>
      </div>
      <div className={styles.foot}>
        <Button variant="primary" onClick={onGo}>
          Go on
        </Button>
        <Button variant="ghost" onClick={onClose}>
          End the tour
        </Button>
      </div>
      <Said>{`Go on with the tour? ${text}`}</Said>
    </div>
  );
}

function Last({
  side,
  next,
  isBusy,
  onGo,
  onBack,
  onClose,
}: {
  side: TourView['side'];
  /** What Home asks for. Null when it asks for nothing. */
  next: NextStep | null;
  isBusy: boolean;
  onGo: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const title = next ? 'Now you. This is your next step' : 'You know your way around';
  const text = next
    ? `${/[.?!]$/.test(next.title) ? next.title : `${next.title}.`} Home always shows what comes next, one step at a time.`
    : side === 'candidate'
      ? 'Whatever waits for you shows up here first.'
      : 'Whoever waits for you shows up here first.';
  return (
    <Card
      title={title}
      said={`${title}. ${text}`}
      picture={null}
      onClose={onClose}
      foot={
        <>
          <span className={styles.spacer} />
          <Button variant="ghost" busy={isBusy} onClick={onBack}>
            Back
          </Button>
          <Button variant="primary" data-autofocus onClick={next ? onGo : onClose}>
            {next?.label ?? 'Done'}
          </Button>
        </>
      }
    >
      {text}
    </Card>
  );
}
