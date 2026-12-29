'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { answeredBy, countLine, strongest, workSoFar } from '../build';
import type { Answer, FitAsk, FitPage, FitPlace } from '../types';
import styles from './fit-page.module.css';

/** What is chosen: a thing asked for, or a place in the person's history. Never both. */
export type Pick = { ask: number } | { place: number } | null;

const useIsoEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const SHOWN_FOR_MS = 1800;
const never = () => () => {};
/** False on the server and without script, where everything has to stand on its own. */
const useIsReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const isBare = (ask: FitAsk) => ask.answer === 'gap' && !ask.note;
const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const nameOf = (place: FitPlace) =>
  place.kind === 'job' || place.kind === 'study' ? (place.org ?? place.title) : place.title;
const underOf = (place: FitPlace) =>
  place.kind === 'project' ? (place.dates ?? 'Project') : (place.dates ?? null);

/**
 * One job's requirements beside the work that answers them. The two halves share a rail: choose a
 * requirement and it runs up to the place in the person's history where that was done; choose a
 * place and it runs down to everything it answers. Every word stands without it, in print too.
 */
export function FitPageView({
  page,
  casePath = null,
  filePath = null,
  picked: chosen,
  onPick,
  isPreview,
}: {
  page: FitPage;
  casePath?: string | null;
  filePath?: string | null;
  /** The editor holds what is chosen itself. */
  picked?: Pick;
  onPick?: (pick: Pick) => void;
  isPreview?: boolean;
}) {
  const [own, setOwn] = useState<Pick>(null);
  const [under, setUnder] = useState<Pick>(null);
  const isReady = useIsReady();
  const picked = chosen === undefined ? own : chosen;
  const pick = useCallback((next: Pick) => (onPick ? onPick(next) : setOwn(next)), [onPick]);
  const answers = useMemo(() => answeredBy(page), [page]);
  const lit = picked ?? under;
  const litAsks = useMemo(() => {
    if (!lit) return new Set<number>();
    return new Set('ask' in lit ? [lit.ask] : (answers.places[lit.place] ?? []));
  }, [lit, answers]);
  const litPlaces = useMemo(() => {
    if (!lit) return new Set<number>();
    return new Set(
      'place' in lit ? [lit.place] : (page.asks[lit.ask]?.proofs.map(({ place }) => place) ?? []),
    );
  }, [lit, page]);

  const section = useRef<HTMLElement>(null);
  useThread(section, litAsks, litPlaces, page);

  // Once, as it comes into view, the place that answers most shows what the rail is for.
  const most = answers.places.reduce(
    (best, asks, index) => (asks.length > (answers.places[best]?.length ?? 0) ? index : best),
    0,
  );
  const hasMost = (answers.places[most]?.length ?? 0) > 1;
  useEffect(() => {
    const rows = section.current?.querySelector('[data-rows]');
    if (!rows || isPreview || !hasMost || smooth() === 'auto') return;
    let timer: ReturnType<typeof setTimeout>;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watch.disconnect();
        setUnder({ place: most });
        timer = setTimeout(() => setUnder(null), SHOWN_FOR_MS);
      },
      { rootMargin: '0px 0px -25% 0px' },
    );
    watch.observe(rows);
    return () => {
      watch.disconnect();
      clearTimeout(timer);
    };
  }, [isPreview, hasMost, most]);

  // In the editor, what is opened beside the page is brought into view on it.
  const chosenAsk = isPreview && picked && 'ask' in picked ? picked.ask : null;
  useEffect(() => {
    if (chosenAsk === null) return;
    // After the list beside it has settled: two scrolls at once would stop each other.
    const frame = requestAnimationFrame(() => bringAsk(section.current, [chosenAsk]));
    return () => cancelAnimationFrame(frame);
  }, [chosenAsk]);

  const toggle = (next: NonNullable<Pick>) => {
    const isSame = picked !== null && JSON.stringify(picked) === JSON.stringify(next);
    pick(isSame ? null : next);
    setUnder(null);
    if (isSame) return;
    if ('place' in next) bringAsk(section.current, answers.places[next.place] ?? []);
    else bringPlace(section.current, page.asks[next.ask]?.proofs[0]?.place);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && picked) {
      event.stopPropagation();
      pick(null);
    }
  };
  const over = (next: Pick) => ({
    onPointerEnter: (event: { pointerType: string }) =>
      event.pointerType === 'mouse' && setUnder(next),
    onPointerLeave: () => setUnder(null),
  });
  /** In the history a line leads back to what it answers. */
  const goToAsk = (index: number) => (event: MouseEvent) => {
    event.preventDefault();
    pick({ ask: index });
    section.current
      ?.querySelector(`[data-ask="${index}"]`)
      ?.scrollIntoView({ block: 'center', behavior: smooth() });
  };

  const numbered = page.asks.map((ask, index) => ({ ask, index }));
  // What is missing and has nothing said about it is told once, briefly, after the answers.
  const partOf = (isMust: boolean) => {
    const own = numbered.filter(({ ask }) => ask.isMust === isMust);
    return [...own.filter(({ ask }) => !isBare(ask)), ...own.filter(({ ask }) => isBare(ask))];
  };
  const musts = partOf(true);
  const nice = partOf(false);
  const shown = page.places.flatMap((place, index) => {
    const count = answers.places[index]?.length ?? 0;
    return place.kind === 'job' || count > 0 ? [{ place, index, count }] : [];
  });
  const row = ({ ask, index }: { ask: FitAsk; index: number }) => (
    <Row
      key={index}
      ask={ask}
      index={index}
      isReady={isReady}
      isPicked={picked !== null && 'ask' in picked && picked.ask === index}
      state={lit === null ? undefined : litAsks.has(index) ? 'lit' : picked ? 'dim' : undefined}
      place={lit && 'place' in lit ? lit.place : null}
      onPick={() => toggle({ ask: index })}
      over={over({ ask: index })}
    />
  );

  return (
    <div className={styles.frame} data-preview={isPreview || undefined}>
      <article className={styles.page} data-testid="fit-page">
        <Hero page={page} casePath={casePath} filePath={filePath} />

        <section
          ref={section}
          className={styles.answers}
          aria-label="What you ask for and what shows it"
          onKeyDown={onKey}
        >
          <div className={styles.strip} data-strip>
            <div className={styles.asking}>
              <h2>What you ask for</h2>
              <p className={styles.hint} role="status">
                {picked ? (
                  <>
                    <span>{sayPicked(page, picked, answers.places)}</span>
                    <button type="button" onClick={() => pick(null)}>
                      Show all
                    </button>
                  </>
                ) : (
                  <span>
                    {!answers.places.some((asks) => asks.length > 0)
                      ? 'Beside the work so far.'
                      : isReady
                        ? 'Choose a job to see what it answers.'
                        : 'Where the proof comes from.'}
                  </span>
                )}
              </p>
            </div>
            <ul className={styles.places} aria-label="Where it was done">
              {shown.map(({ place, index, count }) => (
                <li
                  key={index}
                  data-place={index}
                  data-state={litPlaces.has(index) ? 'lit' : picked ? 'dim' : undefined}
                  {...(count > 0 ? over({ place: index }) : {})}
                >
                  <PlaceTab
                    place={place}
                    index={index}
                    marks={(answers.places[index] ?? []).flatMap(
                      (ask) => page.asks[ask]?.answer ?? [],
                    )}
                    isReady={isReady}
                    isPressed={picked !== null && 'place' in picked && picked.place === index}
                    onPick={() => toggle({ place: index })}
                  />
                </li>
              ))}
            </ul>
            <i className={styles.arm} data-arm aria-hidden="true" />
          </div>

          <div className={styles.rows} data-rows>
            <i className={styles.stem} data-stem aria-hidden="true" />
            {musts.length > 0 ? <ul>{musts.map(row)}</ul> : null}
            {nice.length > 0 ? (
              <>
                <h2 className={styles.head}>{musts.length > 0 ? 'Nice to have' : null}</h2>
                <ul>{nice.map(row)}</ul>
              </>
            ) : null}
          </div>
        </section>

        <History page={page} answers={answers} lit={picked ? litAsks : null} onAsk={goToAsk} />
      </article>
    </div>
  );
}

function Hero({
  page,
  casePath,
  filePath,
}: {
  page: FitPage;
  casePath: string | null;
  filePath: string | null;
}) {
  const answers = strongest(page);
  const proofs = answers.length > 0 ? answers : workSoFar(page);
  const email = page.contact.find(({ kind }) => kind === 'email');
  const others = page.contact.filter((item) => item !== email);
  return (
    <header className={styles.hero}>
      <h1>
        <strong>{page.name}</strong> for {page.roleTitle} at {page.companyName}
      </h1>
      <div className={styles.lead}>
        <p className={styles.count} data-testid="fit-count">
          {/* The second sentence, what is missing, has a line of its own. */}
          {countLine(page)
            .split(/(?<=\.) /)
            .map((sentence) => (
              <span key={sentence}>{sentence} </span>
            ))}
        </p>
        <div className={styles.reach}>
          {email ? (
            <a className={styles.write} href={email.href ?? undefined}>
              Write to {firstOf(page.name)}
            </a>
          ) : null}
          <ul>
            {email ? <li className={styles.address}>{email.text}</li> : null}
            {others.map(({ text, href }) => (
              <li key={text}>
                {href ? (
                  <a href={href} rel="noopener noreferrer nofollow">
                    {text}
                  </a>
                ) : (
                  text
                )}
              </li>
            ))}
            {page.contact.some(({ kind }) => kind !== 'city') ? null : (
              <li>Reply to the message this link came in.</li>
            )}
            {casePath ? (
              <li>
                <a href={casePath}>Read the case study</a>
              </li>
            ) : null}
            {filePath ? (
              <li>
                <a href={filePath}>Download the resume, PDF</a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
      <div className={styles.best}>
        {answers.length === 0 && proofs.length > 0 ? <h2>Work so far</h2> : null}
        {proofs.map(({ text, where }) => (
          <figure key={text}>
            <blockquote>{text}</blockquote>
            {where ? <figcaption>{where}</figcaption> : null}
          </figure>
        ))}
      </div>
    </header>
  );
}

const KIND_WORD = { proven: 'Shown', partly: 'In part', gap: 'Not yet' } as const;

function Row({
  ask,
  index,
  isReady,
  isPicked,
  state,
  place: from,
  onPick,
  over,
}: {
  ask: FitAsk;
  index: number;
  isReady: boolean;
  isPicked: boolean;
  state: 'lit' | 'dim' | undefined;
  /** A place is chosen: of several proofs, only those from there light up. */
  place: number | null;
  onPick: () => void;
  over: object;
}) {
  const hasProof = ask.proofs.length > 0;
  return (
    <li
      id={`ask-${index + 1}`}
      className={styles.row}
      data-ask={index}
      data-state={state}
      data-answer={ask.answer}
      data-bare={isBare(ask) || undefined}
      data-testid="fit-row"
      {...(hasProof ? over : {})}
    >
      <h3>
        {isReady && hasProof ? (
          <button type="button" aria-pressed={isPicked} onClick={onPick}>
            {ask.text}
          </button>
        ) : (
          ask.text
        )}
      </h3>
      <i className={styles.dot} data-dot aria-hidden="true" />
      <div className={styles.proof}>
        {ask.answer === 'proven' ? (
          <span className="visually-hidden">{KIND_WORD.proven}: </span>
        ) : (
          <p className={styles.kind}>{KIND_WORD[ask.answer]}</p>
        )}
        {ask.proofs.map(({ text, where, place, line }) => (
          <p key={`${place}-${line}`}>
            <span
              className={styles.words}
              data-other={(from !== null && place !== from) || undefined}
            >
              {text}
            </span>
            {where ? <small>{where}</small> : null}
          </p>
        ))}
        {ask.note ? <p className={hasProof ? styles.note : undefined}>{ask.note}</p> : null}
      </div>
    </li>
  );
}

function PlaceTab({
  place,
  index,
  marks,
  isReady,
  isPressed,
  onPick,
}: {
  place: FitPlace;
  index: number;
  /** One for each thing it answers, the same mark as on the rail. */
  marks: Answer[];
  isReady: boolean;
  isPressed: boolean;
  onPick: () => void;
}) {
  const under = underOf(place);
  const words = (
    <>
      <b>{nameOf(place)}</b>
      {under ? <span>{under}</span> : null}
      {marks.length > 0 ? (
        <small>
          <span className="visually-hidden">Answers {marks.length}</span>
          {marks.map((answer, at) => (
            <i key={at} className={styles.dot} data-mark={answer} aria-hidden="true" />
          ))}
        </small>
      ) : null}
    </>
  );
  if (marks.length === 0) return <div className={styles.tab}>{words}</div>;
  if (!isReady) {
    return (
      <a className={styles.tab} href={`#place-${index + 1}`}>
        {words}
      </a>
    );
  }
  return (
    <button type="button" className={styles.tab} aria-pressed={isPressed} onClick={onPick}>
      {words}
    </button>
  );
}

/** Everything they did, compact. A line that answers something says what. */
function History({
  page,
  answers,
  lit,
  onAsk,
}: {
  page: FitPage;
  answers: ReturnType<typeof answeredBy>;
  lit: Set<number> | null;
  onAsk: (index: number) => (event: MouseEvent) => void;
}) {
  const asksOf = (all: number[]) =>
    all.map((ask, at) => (
      <span key={ask}>
        {at > 0 ? ' and ' : null}
        <a href={`#ask-${ask + 1}`} onClick={onAsk(ask)}>
          “{page.asks[ask]?.text}”
        </a>
      </span>
    ));
  return (
    <section className={styles.history} aria-label="The whole history">
      <h2>All of the work</h2>
      {page.places.map((place, index) => {
        const whole = page.asks.flatMap((ask, at) =>
          ask.proofs.some((proof) => proof.place === index && proof.line === null) ? [at] : [],
        );
        const isQuiet = place.kind === 'skills' || place.kind === 'more';
        // A degree is one line: where and when stand opposite it, not under an empty space.
        const isShort = place.lines.length === 0;
        const when = [place.org, place.dates].filter(Boolean).join(', ');
        return (
          <section key={index} id={`place-${index + 1}`} className={styles.place}>
            <header>
              <h3>{place.title}</h3>
              {place.org && !isShort ? <p>{place.org}</p> : null}
              {place.dates && !isShort ? <p>{place.dates}</p> : null}
              {place.link ? (
                <p>
                  <a href={place.link.href} rel="noopener noreferrer nofollow">
                    {place.link.text}
                  </a>
                </p>
              ) : null}
              {whole.length > 0 ? <p className={styles.back}>Answers {asksOf(whole)}</p> : null}
            </header>
            <div className={styles.did}>
              {isShort && when ? <p>{when}</p> : null}
              {place.kind === 'skills' ? (
                <p className={styles.skills}>{place.lines.join(', ')}</p>
              ) : place.lines.length > 0 ? (
                <ul>
                  {place.lines.map((text, line) => {
                    const own = answers.lines[index]?.[line] ?? [];
                    return (
                      <li
                        key={line}
                        data-proof={own.length > 0 || undefined}
                        data-state={own.some((ask) => lit?.has(ask)) ? 'lit' : undefined}
                      >
                        <span className={styles.words}>{text}</span>
                        {own.length > 0 && !isQuiet ? (
                          <span className={styles.back}>Answers {asksOf(own)}</span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </section>
        );
      })}
    </section>
  );
}

function sayPicked(page: FitPage, picked: NonNullable<Pick>, places: number[][]): string {
  if ('place' in picked) {
    const place = page.places[picked.place];
    const count = places[picked.place]?.length ?? 0;
    return place ? `Answers ${count} of ${page.asks.length}.` : '';
  }
  const all = [
    ...new Set(
      page.asks[picked.ask]?.proofs.flatMap(({ place }) => {
        const found = page.places[place];
        return found ? [nameOf(found)] : [];
      }),
    ),
  ];
  return all.length > 0 ? `From ${all.join(' and ')}.` : '';
}

const smooth = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

/** What a place answers may be out of sight: the first of it comes into view, and only if so. */
function bringAsk(section: HTMLElement | null, asks: number[]) {
  const strip = section?.querySelector('[data-strip]')?.getBoundingClientRect();
  const rows = asks.flatMap(
    (index) => section?.querySelector<HTMLElement>(`[data-ask="${index}"]`) ?? [],
  );
  const isSeen = rows.some((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return top >= (strip?.bottom ?? 0) - 8 && bottom <= window.innerHeight;
  });
  if (!isSeen) rows[0]?.scrollIntoView({ block: 'center', behavior: smooth() });
}
/** On a phone the places are a row to swipe: the one that lights up is brought into it. */
function bringPlace(section: HTMLElement | null, place: number | undefined) {
  const tab = section?.querySelector<HTMLElement>(`[data-place="${place}"]`);
  const row = tab?.parentElement;
  if (!tab || !row || row.scrollWidth <= row.clientWidth) return;
  row.scrollTo({
    left: tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2,
    behavior: smooth(),
  });
}

/**
 * The line between the two halves: along the foot of the strip from the place to the rail, then
 * down the rail to the last thing it reaches. Sizes are set here, as the page allows no `style`.
 */
function useThread(
  section: React.RefObject<HTMLElement | null>,
  asks: Set<number>,
  places: Set<number>,
  page: FitPage,
) {
  useIsoEffect(() => {
    const root = section.current;
    const stem = root?.querySelector<HTMLElement>('[data-stem]');
    const arm = root?.querySelector<HTMLElement>('[data-arm]');
    const strip = root?.querySelector<HTMLElement>('[data-strip]');
    const row = strip?.querySelector<HTMLElement>('ul');
    if (!root || !stem || !arm || !strip || !row) return;
    const draw = () => {
      const dot = [...asks]
        .flatMap(
          (ask) =>
            root.querySelector(`[data-ask="${ask}"] [data-dot]`)?.getBoundingClientRect() ?? [],
        )
        .sort((a, b) => b.top - a.top)[0];
      const top = stem.parentElement!.getBoundingClientRect().top;
      stem.style.height = dot ? `${dot.top + dot.height / 2 - top}px` : '0px';
      const box = strip.getBoundingClientRect();
      const rail = stem.getBoundingClientRect().left - box.left + 1;
      const shown = row.getBoundingClientRect();
      const ends = [...places].flatMap((index) => {
        const tab = strip.querySelector(`[data-place="${index}"]`)?.getBoundingClientRect();
        if (!tab) return [];
        // One that is swiped out of sight is pointed at, not past.
        const middle = Math.min(Math.max(tab.left + 16, shown.left), shown.right);
        return [middle - box.left];
      });
      const from = Math.min(rail, ...ends);
      const to = Math.max(rail, ...ends);
      arm.style.left = `${from - 1}px`;
      arm.style.width = ends.length > 0 && dot ? `${to - from + 2}px` : '0px';
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(root);
    row.addEventListener('scroll', draw, { passive: true });
    return () => {
      watch.disconnect();
      row.removeEventListener('scroll', draw);
    };
  }, [section, asks, places, page]);
}
