'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import {
  asked,
  CompanyMark,
  Drawn,
  Figure,
  Icon,
  iconOf,
  mainContact,
  Person,
  Reach,
  waysOf,
} from '@/modules/resumes/web-resume/parts';
import {
  capital,
  companyKey,
  cutFigure,
  nameOf as readName,
  shownOf,
} from '@/modules/resumes/web-resume/read';
import { answeredBy, countLine, largest, moreWork, workSoFar } from '../build';
import type { Answer, FitAsk, FitPage, FitPlace } from '../types';
import styles from './fit-page.module.css';

/** What is chosen: a thing asked for, or a place in the person's history. Never both. */
export type Pick = { ask: number } | { place: number } | null;

const never = () => () => {};
/** False on the server and without script, where everything has to stand on its own. */
const useIsReady = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

const nameOf = (place: FitPlace) =>
  place.kind === 'job' || place.kind === 'study' ? (place.org ?? place.title) : place.title;
const underOf = (place: FitPlace) =>
  place.kind === 'project' ? (place.dates ?? 'Project') : (place.dates ?? null);
const lineOf = (text: string) => ({ id: '', text, figure: cutFigure(text), shows: [] });

/**
 * One job's requirements, each beside the work that answers it. The three that say most stand large
 * with their numbers drawn, the others are a row each that opens, and what is not there yet is said
 * at the end. Choosing a place in the person's history leaves lit what was shown there. Every word
 * can be read without the script, and on paper.
 */
export function FitPageView({
  page,
  logos = {},
  casePath = null,
  filePath = null,
  picked: chosen,
  onPick,
  isPreview,
}: {
  page: FitPage;
  /** By the name of the company, as `companyKey` writes it. */
  logos?: Readonly<Record<string, string>>;
  casePath?: string | null;
  filePath?: string | null;
  /** The editor holds what is chosen itself. */
  picked?: Pick;
  onPick?: (pick: Pick) => void;
  isPreview?: boolean;
}) {
  const [own, setOwn] = useState<Pick>(null);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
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
  /** A row that is chosen is open, and closing it lets go of it. */
  const isOpen = (index: number) => opened.has(index) || (picked !== null && litAsks.has(index));
  const setOpen = (index: number, isOpen: boolean) =>
    setOpened((all) => {
      const next = new Set(all);
      if (isOpen) next.add(index);
      else next.delete(index);
      return next;
    });
  const press = (index: number) => {
    const isPicked = picked !== null && 'ask' in picked && picked.ask === index;
    if (isPicked || (picked === null && opened.has(index))) {
      setOpen(index, false);
      if (isPicked) pick(null);
    } else {
      setOpen(index, true);
      toggle({ ask: index });
    }
  };
  // On paper everything is open.
  useEffect(() => {
    const open = () => setOpened(new Set(page.asks.keys()));
    window.addEventListener('beforeprint', open);
    return () => window.removeEventListener('beforeprint', open);
  }, [page]);

  const pairs = useMemo(() => largest(page), [page]);
  const others = page.asks
    .map((ask, index) => ({ ask, index }))
    .filter(({ index }) => !pairs.some(({ ask }) => ask === index));
  const answered = others.filter(({ ask }) => ask.answer !== 'gap');
  const musts = answered.filter(({ ask }) => ask.isMust);
  const nice = answered.filter(({ ask }) => !ask.isMust);
  const mustTitle = musts.every(({ ask }) => ask.answer === 'partly')
    ? 'Answered in part'
    : pairs.length > 0
      ? 'Also asked for, and answered'
      : 'Answered';
  const gaps = others.filter(({ ask }) => ask.answer === 'gap');
  const shown = page.places.flatMap((place, index) => {
    const count = answers.places[index]?.length ?? 0;
    return place.kind === 'job' || count > 0 ? [{ place, index, count }] : [];
  });
  const stateOf = (index: number) =>
    lit === null ? undefined : litAsks.has(index) ? 'lit' : picked ? 'dim' : undefined;
  const row = ({ ask, index }: { ask: FitAsk; index: number }) => (
    <Row
      key={index}
      ask={ask}
      page={page}
      index={index}
      state={stateOf(index)}
      isOpen={isOpen(index)}
      onPress={() => press(index)}
      onOpen={() => setOpen(index, true)}
    />
  );

  // Where nothing is answered the page opens with what they did, and does not say it again.
  const sofar = answers.places.some((asks) => asks.length > 0) ? [] : workSoFar(page);
  const said = sofar.map(({ text }) => text);

  return (
    <div className={styles.frame} data-preview={isPreview || undefined}>
      <article className={styles.page} data-testid="fit-page">
        <Hero page={page} proofs={sofar} casePath={casePath} filePath={filePath} />

        <section ref={section} aria-label="What you ask for and what shows it" onKeyDown={onKey}>
          <div className={styles.strip} data-strip>
            <div className={styles.inner}>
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
                      logos={logos}
                      first={answers.places[index]?.[0] ?? 0}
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
            </div>
          </div>

          {pairs.length > 0 ? (
            <ul className={styles.pairs}>
              {pairs.map(({ ask, proof }) => (
                <Pair
                  key={ask}
                  page={page}
                  logos={logos}
                  index={ask}
                  lead={proof}
                  isReady={isReady}
                  isPicked={picked !== null && 'ask' in picked && picked.ask === ask}
                  state={stateOf(ask)}
                  onPick={() => toggle({ ask })}
                />
              ))}
            </ul>
          ) : null}

          {answered.length > 0 ? (
            <div className={`${styles.inner} ${styles.rest}`}>
              {musts.length > 0 ? (
                <>
                  <h2>{mustTitle}</h2>
                  <ul>{musts.map(row)}</ul>
                </>
              ) : null}
              {nice.length > 0 ? (
                <>
                  <h2>Nice to have</h2>
                  <ul>{nice.map(row)}</ul>
                </>
              ) : null}
            </div>
          ) : null}

          {gaps.length > 0 ? (
            <div className={`${styles.inner} ${styles.gaps}`}>
              <h2>Not there yet</h2>
              <ul>
                {gaps.map(({ ask, index }) => (
                  <li
                    key={index}
                    id={`ask-${index + 1}`}
                    data-ask={index}
                    data-state={stateOf(index)}
                    data-answer="gap"
                    data-testid="fit-row"
                  >
                    <h3>{ask.text}</h3>
                    {ask.note ? <p>{ask.note}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <More page={page} logos={logos} said={said} />
        <Ending page={page} casePath={casePath} filePath={filePath} isReady={isReady} />
        {isPreview ? null : (
          <div className={styles.bar}>
            <Reach doc={reachOf(page)} className={styles.write} />
            {filePath ? (
              <a className={styles.quiet} href={filePath}>
                <Icon name="file" />
                PDF
              </a>
            ) : null}
          </div>
        )}
      </article>
    </div>
  );
}

const reachOf = ({ name, contact }: FitPage) => ({ contact, firstName: readName(name).firstName });

/** Who, for what, and how much of what is asked they answer: one piece of the bar for each thing. */
function Hero({
  page,
  proofs,
  casePath,
  filePath,
}: {
  page: FitPage;
  proofs: { text: string; where: string | null }[];
  casePath: string | null;
  filePath: string | null;
}) {
  const { initials, size } = readName(page.name);
  return (
    <header className={styles.hero}>
      <div className={styles.inner}>
        <div className={styles.who}>
          <Person doc={{ name: page.name, initials, photo: null }} className={styles.mark} />
          <h1 data-size={size}>
            <strong>{page.name}</strong>{' '}
            <span>
              for {page.roleTitle} at {page.companyName}
            </span>
          </h1>
        </div>
        {proofs.length > 0 ? (
          <div className={styles.best}>
            <h2>Work so far</h2>
            {proofs.map((proof) => (
              <Proof key={proof.text} {...proof} />
            ))}
          </div>
        ) : null}
        <div className={styles.lead}>
          <div className={styles.score}>
            <p className={styles.count} data-testid="fit-count">
              {/* The second sentence, what is missing, has a line of its own. */}
              {countLine(page)
                .split(/(?<=\.) /)
                .map((sentence) => (
                  <span key={sentence}>{sentence} </span>
                ))}
            </p>
            <ol className={styles.pieces} aria-label="What you ask for, in order">
              {page.asks.map(({ text, answer }, index) => (
                <li key={index} data-mark={answer}>
                  <a href={`#ask-${index + 1}`}>
                    <span>
                      {capital(text)}
                      <span className="visually-hidden">, {KIND_WORD[answer].toLowerCase()}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.reach}>
            <Reach doc={reachOf(page)} className={styles.write} />
            {filePath ? (
              <a className={styles.quiet} href={filePath}>
                <Icon name="file" />
                Resume PDF
              </a>
            ) : null}
            {casePath ? (
              <a className={styles.quiet} href={casePath}>
                Case study
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}

/** One thing they did: its figure large where it has one, and the line in their words. */
function Proof({ text, where }: { text: string; where: string | null }) {
  const line = lineOf(text);
  const shown = shownOf(line);
  return (
    <figure data-plain={shown ? undefined : true}>
      <Figure line={line} />
      <blockquote>{shown?.words ?? text}</blockquote>
      {where ? <figcaption>{where}</figcaption> : null}
    </figure>
  );
}

/** Every way to reach them, written out, where the page ends. */
function Ending({
  page,
  casePath,
  filePath,
  isReady,
}: {
  page: FitPage;
  casePath: string | null;
  filePath: string | null;
  isReady: boolean;
}) {
  const doc = reachOf(page);
  const main = mainContact(doc);
  const [isCopied, setCopied] = useState(false);
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <section className={styles.end} aria-label="Get in touch">
      <div className={styles.inner}>
        <h2>
          {main ? (
            <a href={main.href ?? undefined} rel="noopener noreferrer nofollow">
              {asked(doc, main)}
              <Icon name="out" />
            </a>
          ) : (
            'Reply to the message this link came in.'
          )}
        </h2>
        <ul>
          {[...waysOf(doc)]
            .sort((a, b) => Number(b === main) - Number(a === main))
            .map((item) => (
              <li key={item.text}>
                <Icon name={iconOf(item)} />
                {item.href ? (
                  <a href={item.href} rel="noopener noreferrer nofollow">
                    {item.text}
                  </a>
                ) : (
                  item.text
                )}
                {item.kind === 'email' && isReady ? (
                  <button type="button" onClick={() => void copy(item.text)}>
                    <span role="status">{isCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                ) : null}
              </li>
            ))}
          {casePath ? (
            <li>
              <Icon name="link" />
              <a href={casePath}>Read the case study</a>
            </li>
          ) : null}
          {filePath ? (
            <li>
              <Icon name="file" />
              <a href={filePath}>Download the resume, PDF</a>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}

/** The company's mark beside its name. Only where there is a company. */
function Mark({ place, logos }: { place: FitPlace; logos: Readonly<Record<string, string>> }) {
  if (place.kind !== 'job') return null;
  const logo = (place.org && logos[companyKey(place.org)]) || null;
  return <CompanyMark job={{ company: place.org, title: place.title, logo }} />;
}

const KIND_WORD = { proven: 'Shown', partly: 'In part', gap: 'Not yet' } as const;

/** What is asked, large, and the one line that shows it as large beside it. */
function Pair({
  page,
  logos,
  index,
  lead,
  isReady,
  isPicked,
  state,
  onPick,
}: {
  page: FitPage;
  logos: Readonly<Record<string, string>>;
  index: number;
  /** Which of its proofs is the large one. */
  lead: number;
  isReady: boolean;
  isPicked: boolean;
  state: 'lit' | 'dim' | undefined;
  onPick: () => void;
}) {
  const ask = page.asks[index]!;
  const proof = ask.proofs[lead]!;
  const place = page.places[proof.place];
  const line = lineOf(proof.text);
  const shown = shownOf(line);
  return (
    <li
      id={`ask-${index + 1}`}
      className={styles.pair}
      data-ask={index}
      data-state={state}
      data-answer={ask.answer}
      data-testid="fit-row"
    >
      <div>
        <h3>
          {isReady ? (
            <button type="button" aria-pressed={isPicked} onClick={onPick}>
              {ask.text}
            </button>
          ) : (
            ask.text
          )}
        </h3>
        {place ? (
          <div className={styles.from}>
            <Mark place={place} logos={logos} />
            <p>
              <b>{place.title}</b>
              {[place.org, place.dates].filter(Boolean).join(', ')}
            </p>
          </div>
        ) : null}
      </div>
      <div className={styles.shows} data-plain={shown ? undefined : true}>
        <span className="visually-hidden">{KIND_WORD.proven}: </span>
        <Figure line={line} />
        <Drawn line={line} />
        <p>{shown?.words ?? proof.text}</p>
        {ask.proofs
          .filter((_, at) => at !== lead)
          .map(({ text, where, place: at, line: own }) => (
            <p key={`${at}-${own}`} className={styles.second}>
              {text}
              {where && own !== null ? <small>{where}</small> : null}
            </p>
          ))}
        {ask.note ? <p className={styles.second}>{ask.note}</p> : null}
      </div>
    </li>
  );
}

/** An answer in one row: what is asked, its number or where it was done, and the rest on a press. */
function Row({
  ask,
  page,
  index,
  state,
  isOpen,
  onPress,
  onOpen,
}: {
  ask: FitAsk;
  page: FitPage;
  index: number;
  state: 'lit' | 'dim' | undefined;
  isOpen: boolean;
  onPress: () => void;
  /** The browser opened it by itself, to show a word that was looked for. */
  onOpen: () => void;
}) {
  const figure = ask.proofs.map(({ text }) => lineOf(text)).find((line) => shownOf(line) !== null);
  const names = [
    ...new Set(
      ask.proofs.flatMap(({ place }) => (page.places[place] ? [nameOf(page.places[place])] : [])),
    ),
  ];
  return (
    <li
      id={`ask-${index + 1}`}
      className={styles.row}
      data-ask={index}
      data-state={state}
      data-answer={ask.answer}
      data-testid="fit-row"
    >
      <details
        open={isOpen}
        onToggle={({ currentTarget }) => {
          if (currentTarget.open && !isOpen) onOpen();
        }}
      >
        <summary
          onClick={(event) => {
            event.preventDefault();
            onPress();
          }}
        >
          <h3>{ask.text}</h3>
          <span className={styles.glimpse}>
            {figure ? <Figure line={figure} /> : null}
            <span>
              {ask.answer === 'partly' ? 'In part' : null}
              {ask.answer === 'partly' && names.length > 0 ? ', ' : null}
              {names.join(', ')}
            </span>
          </span>
        </summary>
        <div className={styles.proof}>
          {ask.proofs.map(({ text, where, place, line }) => (
            <p key={`${place}-${line}`}>
              {text}
              {where ? <small>{where}</small> : null}
            </p>
          ))}
          {ask.note ? <p>{ask.note}</p> : null}
        </div>
      </details>
    </li>
  );
}

function PlaceTab({
  place,
  logos,
  first,
  marks,
  isReady,
  isPressed,
  onPick,
}: {
  place: FitPlace;
  logos: Readonly<Record<string, string>>;
  /** The first thing it answers. Without the script its name leads there. */
  first: number;
  /** One for each thing it answers. */
  marks: Answer[];
  isReady: boolean;
  isPressed: boolean;
  onPick: () => void;
}) {
  const under = underOf(place);
  const words = (
    <>
      <Mark place={place} logos={logos} />
      <b>{nameOf(place)}</b>
      {under ? <span>{under}</span> : null}
      {marks.length > 0 ? (
        <small>
          <span className="visually-hidden">Answers {marks.length}</span>
          {marks.map((answer, at) => (
            <i key={at} data-mark={answer} aria-hidden="true" />
          ))}
        </small>
      ) : null}
    </>
  );
  if (marks.length === 0) return <div className={styles.tab}>{words}</div>;
  if (!isReady) {
    return (
      <a className={styles.tab} href={`#ask-${first + 1}`}>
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

/** The work that answers nothing in the posting and is worth reading. No line stands here twice. */
function More({
  page,
  logos,
  said,
}: {
  page: FitPage;
  logos: Readonly<Record<string, string>>;
  said: string[];
}) {
  const more = moreWork(page, said);
  if (more.length === 0) return null;
  return (
    <section className={`${styles.inner} ${styles.more}`} aria-labelledby="fit-more">
      <h2 id="fit-more">More of the work</h2>
      {more.map(({ place, index, lines }) => (
        <section key={index} className={styles.place}>
          <header>
            <Mark place={place} logos={logos} />
            <div>
              <h3>{place.title}</h3>
              {lines.length > 0 && (place.org || place.dates) ? (
                <p>{[place.org, place.dates].filter(Boolean).join(', ')}</p>
              ) : null}
              {place.link ? (
                <p>
                  <a href={place.link.href} rel="noopener noreferrer nofollow">
                    {place.link.text}
                  </a>
                </p>
              ) : null}
            </div>
          </header>
          {place.kind === 'skills' ? (
            <p>{lines.join(', ')}</p>
          ) : lines.length > 0 ? (
            <ul>
              {lines.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          ) : (
            <p>{[place.org, place.dates].filter(Boolean).join(', ')}</p>
          )}
        </section>
      ))}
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
