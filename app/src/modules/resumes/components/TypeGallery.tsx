'use client';

import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Badge, Button, Dialog, Icon, SelectField } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { factsOf, layoutOf, pagesOf, type Layout, type Month } from '../layout';
import type { Node } from '../layout/types';
import { recommend } from '../recommend';
import type { AimJob } from '../review/types';
import { STORIES, STORY, TEMPLATE, type Story } from '../templates';
import {
  RESUME_FORMATS,
  type ResumeFormat,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { Sheet } from './Sheet';
import { isFilled, needLabel } from './SpecialFields';
import styles from './types.module.css';

export interface Drawn {
  source: ResumeSource;
  settings: ResumeSettings;
  aim: AimJob | null;
  now: Month;
  photo: string | null;
}
export function useLayoutOf(
  { source, settings, aim, now, photo }: Drawn,
  format: ResumeFormat,
): Layout {
  return useMemo(
    () => layoutOf(source, settings, { aim, now, hasPhoto: photo !== null }, format),
    [source, settings, aim, now, photo, format],
  );
}

/** One page as it would be, first page only. Drawn when it comes near the screen. */
export const Thumb = memo(function Thumb({ format, ...drawn }: Drawn & { format: ResumeFormat }) {
  const box = useRef<HTMLSpanElement>(null);
  const isNear = useNear(box);
  return (
    <span ref={box} className={styles.thumb} aria-hidden="true">
      {isNear ? <Page {...drawn} format={format} /> : null}
    </span>
  );
});
function Page({ format, ...drawn }: Drawn & { format: ResumeFormat }) {
  const layout = useLayoutOf(drawn, format);
  return <Sheet layout={layout} accent={drawn.settings.accent} photo={drawn.photo} />;
}
function useNear(box: RefObject<HTMLElement | null>) {
  const [isNear, setNear] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNear(true);
        watch.disconnect();
      },
      { rootMargin: '400px' },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [box]);
  return isNear;
}

/** The first headings of a page in the order they are read: what a type puts first, for this person. */
export function firstOf(layout: Layout, most = 3): string[] {
  const found: string[] = [];
  const read = (node: Node): void => {
    if (found.length >= most) return;
    if (node.t === 'text' && node.role === 'heading') {
      found.push(node.runs.map((run) => run.text).join(''));
    }
    if (node.t === 'stack') node.children.forEach(read);
    if (node.t === 'cols') node.cols.forEach((col) => read(col.node));
  };
  layout.sheets.forEach(read);
  return found;
}

export const FormSafe = ({ format }: { format: ResumeFormat }) =>
  TEMPLATE[format].isPlain ? (
    <Badge tone="green">Safe for online forms</Badge>
  ) : (
    <Badge>Best sent to a person</Badge>
  );

type Shelf = 'you' | Story | 'all';
const pageWords = (pages: number) => `About ${pages} ${pages === 1 ? 'page' : 'pages'}`;

/** Every type a resume comes in, by the story it tells, drawn with the person's own words. */
export function TypeGallery({
  drawn,
  onUse,
  onClose,
}: {
  drawn: Drawn;
  onUse: (format: ResumeFormat) => void;
  onClose: () => void;
}) {
  const { source, settings, aim, now } = drawn;
  const advice = useMemo(
    () => recommend(factsOf(source, settings, { aim, now })),
    [source, settings, aim, now],
  );
  const [shelf, setShelf] = useState<Shelf>('you');
  /** Pressed: it stays. Pointed at: it is shown while the pointer is on it. */
  const [held, setHeld] = useState<ResumeFormat>(advice[0]?.format ?? settings.format);
  const [peek, setPeek] = useState<ResumeFormat | null>(null);
  const shown = useDeferredValue(peek ?? held);
  const [against, setAgainst] = useState<ResumeFormat | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const formats =
    shelf === 'you'
      ? advice.map((one) => one.format)
      : shelf === 'all'
        ? RESUME_FORMATS
        : RESUME_FORMATS.filter((format) => TEMPLATE[format].stories.includes(shelf)).sort(
            // The types whose own story this is come first.
            (a, b) => TEMPLATE[a].stories.indexOf(shelf) - TEMPLATE[b].stories.indexOf(shelf),
          );
  const shelves: { value: Shelf; label: string }[] = [
    { value: 'you', label: 'Picked for you' },
    ...STORIES.map((story) => ({ value: story, label: STORY[story].label })),
    { value: 'all', label: `All ${RESUME_FORMATS.length} types` },
  ];
  const tip =
    shelf === 'you'
      ? 'Chosen by plain rules from your own profile. The reason is under each.'
      : shelf === 'all'
        ? 'Every type, drawn with your own words.'
        : STORY[shelf].tip;

  function open(next: Shelf) {
    setShelf(next);
    const [first] =
      next === 'you'
        ? advice.map((one) => one.format)
        : next === 'all'
          ? [settings.format]
          : RESUME_FORMATS.filter((format) => TEMPLATE[format].stories[0] === next);
    if (first) setHeld(first);
  }

  return (
    <section className={styles.gallery} aria-labelledby="types-title" data-testid="resume-types">
      <header className={styles.top}>
        <div>
          <h2 id="types-title" ref={title} tabIndex={-1}>
            What is your story?
          </h2>
          <p className={phone.wide}>
            Each type tells it in another order. These are your own words on every page.
          </p>
        </div>
        <Button onClick={onClose}>
          <Icon name="back" size="sm" />
          Back<span className={phone.wide}> to my resume</span>
        </Button>
      </header>
      <div className={styles.stories} role="group" aria-label="Your story">
        {shelves.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={shelf === value && against === null}
            onClick={() => {
              setAgainst(null);
              open(value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {against ? (
        <Compare
          drawn={drawn}
          first={against}
          second={held}
          onFirst={setAgainst}
          onSecond={setHeld}
          onUse={onUse}
          onClose={() => setAgainst(null)}
        />
      ) : (
        <div className={styles.browse}>
          <div>
            <p className={`${styles.tip} ${phone.wide}`}>{tip}</p>
            <ul className={styles.grid} key={shelf} data-shelf={shelf}>
              {formats.map((format) => {
                const reason =
                  shelf === 'you' ? advice.find((one) => one.format === format)?.reason : undefined;
                return (
                  <li key={format}>
                    <button
                      type="button"
                      className={styles.card}
                      aria-pressed={held === format}
                      aria-label={TEMPLATE[format].label}
                      aria-describedby={`type-${format}`}
                      onPointerEnter={(event) => {
                        if (event.pointerType === 'mouse') setPeek(format);
                      }}
                      onPointerLeave={() => setPeek(null)}
                      onClick={() => {
                        setHeld(format);
                        setPeek(null);
                        // Where there is no room for the large page beside them, it comes over them.
                        if (window.matchMedia('(max-width: 900px)').matches) setIsOpen(true);
                      }}
                    >
                      <Thumb {...drawn} format={format} />
                      <b>
                        {TEMPLATE[format].label}
                        {settings.format === format ? <small>In use</small> : null}
                      </b>
                      <span id={`type-${format}`} className={phone.wide}>
                        {reason ?? TEMPLATE[format].note}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <aside data-page-first className={styles.loupe} aria-label="The type you are looking at">
            <About
              drawn={drawn}
              format={shown}
              onUse={onUse}
              onCompare={() =>
                setAgainst(shown === settings.format ? secondOf(shown) : settings.format)
              }
            />
          </aside>
          <Dialog isOpen={isOpen} onClose={() => setIsOpen(false)} title={TEMPLATE[held].label}>
            <About
              drawn={drawn}
              format={held}
              isTitled={false}
              onUse={onUse}
              onCompare={() => {
                setIsOpen(false);
                setAgainst(held === settings.format ? secondOf(held) : settings.format);
              }}
            />
          </Dialog>
        </div>
      )}
    </section>
  );
}
const secondOf = (format: ResumeFormat): ResumeFormat =>
  format === 'classic' ? 'combination' : 'classic';

/** One type, large enough to read, with whom it suits and what it would ask for. */
function About({
  drawn,
  format,
  isTitled = true,
  onUse,
  onCompare,
}: {
  drawn: Drawn;
  format: ResumeFormat;
  isTitled?: boolean;
  onUse: (format: ResumeFormat) => void;
  onCompare: () => void;
}) {
  const template = TEMPLATE[format];
  const layout = useLayoutOf(drawn, format);
  const missing = template.needs.filter((need) => !isFilled(need, drawn.settings, drawn));
  const isUsed = drawn.settings.format === format;
  return (
    <div className={styles.about}>
      <div className={styles.aboutHead}>
        <div>
          {isTitled ? <h3>{template.label}</h3> : null}
          <p>
            <FormSafe format={format} /> {pageWords(pagesOf(layout))}
          </p>
        </div>
        <div className={styles.actions}>
          <Button variant="primary" onClick={() => onUse(format)}>
            {isUsed ? 'Keep this type' : 'Use this type'}
          </Button>
          <Button onClick={onCompare}>Compare</Button>
        </div>
      </div>
      <div className={styles.large} key={format}>
        <Sheet layout={layout} accent={drawn.settings.accent} photo={drawn.photo} />
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Suits</dt>
          <dd>{template.suits}</dd>
        </div>
        <div>
          <dt>Choose another when</dt>
          <dd>{template.avoid}</dd>
        </div>
        {missing.length > 0 ? (
          <div>
            <dt>Better with</dt>
            <dd>
              {missing.map(needLabel).join(', ')}. You can add{' '}
              {missing.length === 1 ? 'it' : 'them'} next.
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

function Compare({
  drawn,
  first,
  second,
  onFirst,
  onSecond,
  onUse,
  onClose,
}: {
  drawn: Drawn;
  first: ResumeFormat;
  second: ResumeFormat;
  onFirst: (format: ResumeFormat) => void;
  onSecond: (format: ResumeFormat) => void;
  onUse: (format: ResumeFormat) => void;
  onClose: () => void;
}) {
  const left = useLayoutOf(drawn, first);
  const right = useLayoutOf(drawn, second);
  const sides = [
    { format: first, layout: left, onPick: onFirst, name: 'First type' },
    { format: second, layout: right, onPick: onSecond, name: 'Second type' },
  ];
  const rows: { label: string; of: (format: ResumeFormat, layout: Layout) => string }[] = [
    { label: 'Comes first', of: (_, layout) => firstOf(layout).join(', then ') || 'Your words' },
    { label: 'Length', of: (_, layout) => pageWords(pagesOf(layout)) },
    {
      label: 'Online forms',
      of: (format) => (TEMPLATE[format].isPlain ? 'Safe' : 'Can be misread. Best sent to a person'),
    },
    { label: 'Suits', of: (format) => TEMPLATE[format].suits },
    { label: 'Not when', of: (format) => TEMPLATE[format].avoid },
  ];
  return (
    <div className={styles.compare} data-testid="resume-compare">
      <div className={styles.pair}>
        {sides.map(({ format, onPick, name }) => (
          <div key={name} className={styles.pick}>
            <SelectField
              name={name}
              label={name}
              value={format}
              onChange={(event) => {
                const next = RESUME_FORMATS.find((one) => one === event.target.value);
                if (next) onPick(next);
              }}
            >
              {RESUME_FORMATS.map((one) => (
                <option key={one} value={one}>
                  {TEMPLATE[one].label}
                </option>
              ))}
            </SelectField>
            <Button onClick={() => onUse(format)} aria-label={`Use ${TEMPLATE[format].label}`}>
              Use it
            </Button>
          </div>
        ))}
      </div>
      <div className={styles.pair}>
        {sides.map(({ format, layout, name }) => (
          <div key={name} className={styles.large}>
            <Sheet layout={layout} accent={drawn.settings.accent} photo={drawn.photo} />
            <span className="visually-hidden">{TEMPLATE[format].label}</span>
          </div>
        ))}
      </div>
      <dl className={styles.table}>
        {rows.map(({ label, of }) => (
          <div key={label}>
            <dt>{label}</dt>
            {sides.map(({ format, layout, name }) => (
              <dd key={name} data-differs={of(first, left) !== of(second, right) || undefined}>
                {of(format, layout)}
              </dd>
            ))}
          </div>
        ))}
      </dl>
      <Button onClick={onClose}>
        <Icon name="back" size="sm" />
        Back to the types
      </Button>
    </div>
  );
}
