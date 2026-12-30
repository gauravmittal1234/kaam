import type { ReactNode } from 'react';
import type { ContactItem } from '../types';
import {
  bestLineOf,
  chartOf,
  highlightOf,
  isObjective,
  largeLineOf,
  shownOf,
  type WebDoc,
  type WebJob,
  type WebLine,
  type WebList,
  type WebPart,
  type WebResult,
  type WebStory,
  withoutKnown,
} from './read';

/**
 * The pieces every layout is made of: the person, the ways to reach them, a line of work, a story
 * that opens. Each is whole as it is written here. What `enhance.js` adds is asked for with data
 * attributes: `data-part` and `data-to` (a part of the page, and what leads to it), `data-story`
 * and `data-told` (what opens a story, and the story), and inside a `data-filter` the choices
 * `data-skill`, `data-job`, `data-numbers` and `data-search` for the lines in each `data-group`.
 */

export interface DesignProps {
  doc: WebDoc;
  /** 1 on the page itself. In the editor the screen has its own title. */
  level: 1 | 2;
  /** The page itself: its parts have names in the address. */
  isPage: boolean;
  /** Null in the editor: the button is drawn and does nothing. */
  downloadHref: string | null;
  foot: ReactNode;
}

/** Headings one step lower inside the editor. */
export const headings = (level: 1 | 2) =>
  level === 1
    ? ({ Name: 'h1', Title: 'h2', Item: 'h3' } as const)
    : ({ Name: 'h2', Title: 'h3', Item: 'h4' } as const);

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');

// --- the person --------------------------------------------------------------------

/**
 * Their photo when they chose to show one, and their initials when not. The two letters are two
 * things, so that each design sets them its own way.
 */
export function Person({
  doc,
  className,
}: {
  doc: Pick<WebDoc, 'photo' | 'name' | 'initials'>;
  className?: string;
}) {
  return doc.photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
    <img
      className={classes('wr-person wr-photo', className)}
      src={doc.photo}
      alt={doc.name}
      width={880}
      height={880}
    />
  ) : (
    <span
      className={classes('wr-person wr-mono', `wr-mono-${doc.initials.length}`, className)}
      aria-hidden="true"
    >
      <span>
        {doc.initials.map((letter, index) => (
          <b key={index}>{letter}</b>
        ))}
      </span>
    </span>
  );
}

/** The company's own logo where we hold it, and its first letter where we do not. */
export function CompanyMark({
  job,
  className,
}: {
  job: Pick<WebJob, 'company' | 'title' | 'logo'>;
  className?: string;
}) {
  const name = job.company ?? job.title;
  const [letter = ''] = /[\p{L}\p{N}]/u.exec(name) ?? [];
  return (
    <span className={classes('wr-company', job.logo && 'has-logo', className)} aria-hidden="true">
      {job.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
        <img src={job.logo} alt="" width={64} height={64} />
      ) : (
        letter.toLocaleUpperCase('en')
      )}
    </span>
  );
}

// --- ways to reach someone ---------------------------------------------------------

/** Drawn on a grid of 20 with one stroke. */
const ICONS = {
  email: 'M2.5 5.5h15v10h-15zM3 6l7 5.2L17 6',
  phone:
    'M6.8 3.2 8.6 7 6.9 8.7c.9 1.9 2.5 3.5 4.4 4.4l1.7-1.7 3.8 1.8c.1 2-1.3 3.6-3.2 3.6C8 16.8 3.2 12 3.2 6.4c0-1.9 1.6-3.3 3.6-3.2Z',
  linkedin:
    'M3 3h14v14H3zM6.5 9v5M6.5 6.3v.1M9.7 14V9m0 2.2c0-1.3.9-2.2 2-2.2 1.2 0 1.9.8 1.9 2.2V14',
  code: 'm7 6-4 4 4 4m6-8 4 4-4 4M11.3 4.5l-2.6 11',
  link: 'M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM3 10h14M10 3c2 2 2.9 4.4 2.9 7S12 15 10 17c-2-2-2.9-4.4-2.9-7S8 5 10 3Z',
  file: 'M10 3v9.5m-3.7-3.7L10 12.5l3.7-3.7M4 16.5h12',
  down: 'M10 3.5v13m-5-5 5 5 5-5',
  out: 'M6 14 14 6m-6.5 0H14v6.5',
} as const;
export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="wr-icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export const iconOf = ({ kind, text }: ContactItem): keyof typeof ICONS =>
  kind === 'email' || kind === 'phone'
    ? kind
    : /linkedin\./i.test(text)
      ? 'linkedin'
      : /(?:github|gitlab|bitbucket)\./i.test(text)
        ? 'code'
        : 'link';

/** Who to write to, and how. */
export type Contact = Pick<WebDoc, 'contact' | 'firstName'>;
export const waysOf = (doc: Contact) => doc.contact.filter((item) => item.kind !== 'city');

export function Download({
  href,
  className,
  children = 'Resume PDF',
}: {
  href: string | null;
  className?: string;
  children?: ReactNode;
}) {
  const inside = (
    <>
      <Icon name="file" />
      {children}
    </>
  );
  return href ? (
    <a className={classes('wr-button', className)} href={href}>
      {inside}
    </a>
  ) : (
    <span className={classes('wr-button', className)}>{inside}</span>
  );
}

const WAY = { email: 'Email', phone: 'Call', link: 'Open link' } as const;

/** The best way to reach them: writing, then calling, then a link. */
export const mainContact = (doc: Contact) =>
  (['email', 'phone', 'link'] as const)
    .map((kind) => doc.contact.find((item) => item.kind === kind && item.href))
    .find(Boolean) ?? null;

/** "Email Rohan" */
export const asked = (doc: Contact, { kind }: ContactItem) =>
  [WAY[kind as keyof typeof WAY], kind === 'link' ? null : doc.firstName].filter(Boolean).join(' ');

/** One button for the best way to reach them. The address itself stands in the `Ending`. */
export function Reach({ doc, className }: { doc: Contact; className?: string }) {
  const main = mainContact(doc);
  if (!main?.href) return null;
  return (
    <a
      className={classes('wr-button wr-main', className)}
      href={main.href}
      rel="noopener noreferrer nofollow"
    >
      <Icon name={iconOf(main)} />
      {asked(doc, main)}
    </a>
  );
}

/** Every way written out, and with it whatever else is to stand in the same row. */
export function Ways({ doc, children }: { doc: Contact; children?: ReactNode }) {
  const ways = waysOf(doc);
  if (ways.length === 0) return null;
  return (
    <ul className="wr-ways">
      {ways.map((item, index) => (
        <li key={index}>
          {item.href ? (
            <a href={item.href} rel="noopener noreferrer nofollow">
              <Icon name={iconOf(item)} />
              <span>{item.text}</span>
            </a>
          ) : (
            <p>
              <Icon name={iconOf(item)} />
              <span>{item.text}</span>
            </p>
          )}
        </li>
      ))}
      {children ? <li>{children}</li> : null}
    </ul>
  );
}

/** On a phone the two things to do stay at the foot of the screen. */
export function FootBar({ doc, downloadHref }: { doc: WebDoc; downloadHref: string | null }) {
  return (
    <div className="wr-dock">
      <Reach doc={doc} />
      <Download href={downloadHref}>{mainContact(doc) ? 'PDF' : 'Resume PDF'}</Download>
    </div>
  );
}

/** Nobody to write to, so no closing band: the last line of the page on white. */
export function PlainFoot({ children }: { children: ReactNode }) {
  return children ? <footer className="wr-plain">{children}</footer> : null;
}

export const cityOf = (doc: WebDoc): string | null =>
  doc.contact.find((item) => item.kind === 'city')?.text ?? null;

// --- finding the way ---------------------------------------------------------------

/** A way to a part of the page. In the editor it scrolls the preview and leaves the address be. */
export function Jump({
  to,
  isPage,
  className,
  children,
  ...more
}: {
  to: string;
  isPage: boolean;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
  'data-shows'?: string;
}) {
  return isPage ? (
    <a href={`#${to}`} data-to={to} className={className} {...more}>
      {children}
    </a>
  ) : (
    <button type="button" data-to={to} className={className} {...more}>
      {children}
    </button>
  );
}
/** What marks a part, so that a `Jump` finds it. */
export const part = (name: string, isPage: boolean) => ({
  'data-part': name,
  ...(isPage ? { id: name } : {}),
});

/** A place from 0 to 100 as class names, since the page allows no style of its own on a thing. */
export const at = (value: number, name: 'f' | 'w' | 'h'): string => {
  const whole = Math.min(100, Math.max(0, Math.round(value)));
  return `wr-${name}${Math.floor(whole / 10)}0 wr-${name}${whole % 10}`;
};

// --- a line of work ----------------------------------------------------------------

/** The words of a line, its figure stronger than the rest. */
export function Words({ line }: { line: WebLine }) {
  const from = line.figure ? line.text.indexOf(line.figure) : -1;
  if (!line.figure || from < 0) return line.text;
  return (
    <>
      {line.text.slice(0, from)}
      <strong className="wr-fig">{line.figure}</strong>
      {line.text.slice(from + line.figure.length)}
    </>
  );
}

export function JobLines({
  job,
  isPage,
  best,
}: {
  job: WebJob;
  isPage: boolean;
  /** The one that stays when the others are folded. */
  best?: WebLine | null;
}) {
  if (job.lines.length === 0) return null;
  return (
    <ul className="wr-lines">
      {job.lines.map((line) => (
        <li
          key={line.id}
          className={line === best ? 'is-best' : undefined}
          {...(isPage ? { id: line.id } : {})}
          data-line=""
          data-shows={line.shows.join(' ') || undefined}
          data-number={line.figure ? '' : undefined}
        >
          <Words line={line} />
        </li>
      ))}
    </ul>
  );
}

/** The company's own logo, where we hold it. */
export function Logo({ job }: { job: Pick<WebJob, 'logo'> }) {
  return job.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
    <img className="wr-logo" src={job.logo} alt="" width={64} height={64} />
  ) : null;
}

export const place = (job: { company: string | null; location: string | null }) =>
  [job.company, job.location].filter(Boolean).join(', ');

/** "2019 to 2022", "2022 to now": only the years, where there is little room. */
export const yearsOf = ({ start, end, isNow }: Pick<WebJob, 'start' | 'end' | 'isNow'>) => {
  if (start === null) return null;
  const [from, to] = [Math.floor(start), end === null ? null : Math.floor(end)];
  return isNow ? `${from} to now` : to === null || to === from ? String(from) : `${from} to ${to}`;
};

/** The address of a project or a piece of work, when there is one. */
export function Seen({ job }: { job: WebJob }) {
  return job.link ? (
    <a className="wr-seen" href={job.link.href} rel="noopener noreferrer nofollow">
      <span>{job.link.text}</span>
      <Icon name="out" />
    </a>
  ) : null;
}

// --- a figure ----------------------------------------------------------------------

/** A figure in large type: "900 → 140 ms". Read out as the person wrote it. */
export function Figure({ line, className }: { line: WebLine; className?: string }) {
  const shown = shownOf(line);
  if (!shown) return null;
  const { from, main, unit, length } = shown;
  const size = length <= 6 ? 's' : length <= 11 ? 'm' : length <= 17 ? 'l' : 'xl';
  return (
    <span className={classes('wr-figure', `wr-figure-${size}`, className)}>
      <span className="wr-said">{line.figure}</span>
      <span aria-hidden="true">
        {from ? (
          <>
            <s>{from}</s>
            <i> → </i>
          </>
        ) : null}
        <b>{main}</b>
        {unit ? <small> {unit}</small> : null}
      </span>
    </span>
  );
}

/**
 * What a figure says, drawn to scale: before and after with both values on them, or a whole with
 * the part that went or came. Nothing is drawn for a figure that has no "before".
 */
export function Drawn({ line }: { line: WebLine }) {
  const chart = chartOf(line);
  if (!chart || !line.figure) return null;
  if (chart.kind === 'change') {
    const most = Math.max(chart.from, chart.to);
    const ends = line.figure.split(/\sto\s/i);
    // "4 to 9 days" names its unit once, and each bar says it.
    const unit = /[\d,.]\s?(\D+)$/.exec(ends[1] ?? '')?.[1]?.trim() ?? '';
    const first = /\d$/.test(ends[0] ?? '') && unit ? `${ends[0]} ${unit}` : ends[0];
    return (
      <span className="wr-drawn wr-pair" aria-hidden="true">
        {[
          [chart.from, first],
          [chart.to, ends[1]],
        ].map(([value, text], index) => {
          const share = (Number(value) / most) * 100;
          return (
            <span key={index} className={share < 45 ? 'is-short' : undefined}>
              <i className={at(Math.max(1, share), 'w')} />
              <small>{text}</small>
            </span>
          );
        })}
      </span>
    );
  }
  const change = chart.kind === 'times' ? (chart.by - 1) * 100 : chart.by;
  const isLess = chart.kind === 'fell' || change < 0;
  const share = isLess ? Math.abs(change) : (change / (100 + change)) * 100;
  return (
    <span className={`wr-drawn wr-whole ${isLess ? 'is-less' : 'is-more'}`} aria-hidden="true">
      <i className={at(100 - share, 'w')} />
      <i className={at(share, 'w')} />
    </span>
  );
}

// --- a story -----------------------------------------------------------------------

/** What opens a story. Without the script it leads down to it, and in the editor it is a button. */
export function StoryLink({
  story,
  isPage,
  className,
  children,
}: {
  story: WebStory;
  isPage: boolean;
  className?: string;
  children: ReactNode;
}) {
  return isPage ? (
    <a href={`#${story.id}`} data-story={story.id} className={className}>
      {children}
    </a>
  ) : (
    <button type="button" data-story={story.id} className={className}>
      {children}
    </button>
  );
}

/** "34 days to 21 days, to sell a vehicle", or the sentence that says what changed. */
export const cameOf = ({ result, changed }: WebStory): string | null => {
  if (!result?.measure) return changed[0] && changed[0].length <= 110 ? changed[0] : null;
  const move = result.before ? `${result.before} to ${result.after}` : result.after;
  return `${move} ${result.measure}`;
};

function Move({ result }: { result: NonNullable<WebStory['result']> }) {
  return (
    <span className="wr-move">
      {result.before ? (
        <>
          <s>{result.before}</s> <span className="wr-said">to</span>{' '}
        </>
      ) : null}
      <b>{result.after}</b>
    </span>
  );
}

/** The face of a story on its card: its first picture, its result in large type, or nothing. */
export function StoryFace({ story }: { story: WebStory }) {
  const [picture] = story.pictures;
  if (picture)
    return (
      <span className={classes('wr-face', picture.isTall && 'is-tall')}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the page is one plain document */}
        <img src={picture.src} alt={picture.caption} loading="lazy" />
      </span>
    );
  return story.result ? (
    <span className="wr-face is-words">
      <Move result={story.result} />
    </span>
  ) : null;
}

function Picture({ picture, name }: { picture: WebStory['pictures'][number]; name: string }) {
  return (
    <figure className={picture.isTall ? 'is-tall' : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the page is one plain document */}
      <img src={picture.src} alt={picture.caption || name} loading="lazy" />
      {picture.caption ? <figcaption>{picture.caption}</figcaption> : null}
    </figure>
  );
}

/**
 * Every story in full. Without the script they stand one after another on the page; with it, one at
 * a time over the page.
 */
export function Stories({ doc, isPage, level }: Pick<DesignProps, 'doc' | 'isPage' | 'level'>) {
  const { Title, Item } = headings(level);
  const { stories } = doc;
  if (stories.length === 0) return null;
  return (
    <div className="wr-stories">
      {stories.map((story, at) => {
        const next = stories[(at + 1) % stories.length] as WebStory;
        const [main, ...pictures] = story.pictures;
        const row = (title: string, inside: ReactNode) => (
          <div className="wr-story-row">
            <Item>{title}</Item>
            <div>{inside}</div>
          </div>
        );
        const told = (title: string, texts: string[]) =>
          texts.length > 0
            ? row(
                title,
                texts.map((text, index) => <p key={index}>{text}</p>),
              )
            : null;
        return (
          <dialog
            key={story.id}
            open
            className="wr-story"
            data-told={story.id}
            aria-label={story.title}
            {...(isPage ? { id: story.id } : {})}
          >
            <div className="wr-story-bar">
              <p>
                {at + 1} of {stories.length}
              </p>
              {stories.length > 1 ? (
                <button type="button" data-story={next.id}>
                  Next story
                </button>
              ) : null}
              <button type="button" data-close="">
                Close
              </button>
            </div>
            <article>
              <Title>{story.title}</Title>
              {story.line && !story.isLineTaken ? (
                <p className="wr-story-lead">{story.line}</p>
              ) : null}
              {story.role || story.when ? (
                <dl className="wr-story-facts">
                  {story.role ? (
                    <div>
                      <dt>Role</dt>
                      <dd>{story.role}</dd>
                    </div>
                  ) : null}
                  {story.when ? (
                    <div>
                      <dt>When</dt>
                      <dd>{story.when}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
              {main ? (
                <div className="wr-story-main">
                  <Picture picture={main} name={story.title} />
                </div>
              ) : null}
              {told('The problem', story.problem)}
              {told('What I did', story.did)}
              {pictures.length > 0 ? (
                <div className={`wr-story-pictures is-${pictures.length}`}>
                  {pictures.map((picture, index) => (
                    <Picture key={index} picture={picture} name={story.title} />
                  ))}
                </div>
              ) : null}
              {story.result || story.changed.length > 0
                ? row(
                    'What changed',
                    <>
                      {story.result ? (
                        <p className="wr-story-result">
                          <Move result={story.result} />
                          {story.result.measure ? <small>{story.result.measure}</small> : null}
                        </p>
                      ) : null}
                      {story.changed.map((text, index) => (
                        <p key={index}>{text}</p>
                      ))}
                    </>,
                  )
                : null}
              {told('What I would do differently', story.next)}
              {story.links.length > 0
                ? row(
                    'See the work',
                    <ul className="wr-story-links">
                      {story.links.map((link, index) => (
                        <li key={index}>
                          <a href={link.href} target="_blank" rel="noopener noreferrer nofollow">
                            <Icon name={link.kind === 'Link' ? 'link' : 'file'} />
                            <span>{link.text}</span>
                            <small>{link.kind}</small>
                          </a>
                        </li>
                      ))}
                    </ul>,
                  )
                : null}
            </article>
          </dialog>
        );
      })}
    </div>
  );
}

/** One video on another site. It opens there: nothing of that site is on this page. */
export function Video({ doc, className }: { doc: WebDoc; className?: string }) {
  if (!doc.video) return null;
  return (
    <a
      className={classes('wr-video', className)}
      href={doc.video.href}
      target="_blank"
      rel="noopener noreferrer nofollow"
    >
      Watch {doc.firstName ? `${doc.firstName} ` : ''}on {doc.video.site}
    </a>
  );
}

// --- study, and everything else ----------------------------------------------------

/** Certificates, languages and whatever else a resume holds: a list, or plain lines. */
export function Lines({ list, className }: { list: WebList; className?: string }) {
  const Whole = list.isList ? 'ul' : 'div';
  const One = list.isList ? 'li' : 'p';
  return (
    <Whole className={classes('wr-list', className)}>
      {list.lines.map((line, index) => (
        <One key={index}>
          {line.text}
          {line.from ? <small> {line.from}</small> : null}
        </One>
      ))}
    </Whole>
  );
}

export const isWork = (name: WebPart) => name === 'jobs' || name === 'projects';

/** The parts in the person's order, with what is about them and not about work kept together. */
export function groupsOf(order: readonly WebPart[]): WebPart[][] {
  const groups: WebPart[][] = [];
  for (const name of order) {
    const last = groups.at(-1);
    if (last?.[0] && !isWork(name) && !isWork(last[0])) last.push(name);
    else groups.push([name]);
  }
  return groups;
}

/** The list a part stands for, or null. */
export const listAt = (doc: WebDoc, name: WebPart): WebList | null =>
  name.startsWith('list') ? (doc.lists[Number(name.slice(4))] ?? null) : null;

/** What stands in the first lines beside the name. Only what is there. */
export function briefOf(
  doc: WebDoc,
  { hasPast = false, hasCity = true }: { hasPast?: boolean; hasCity?: boolean } = {},
): [title: string, text: string][] {
  const past = [
    ...new Set(
      (doc.jobs?.items ?? []).flatMap((job) =>
        job !== doc.now && job.company && job.company !== doc.now?.company ? [job.company] : [],
      ),
    ),
  ].slice(0, 3);
  const [study] = doc.studies?.items ?? [];
  const city = cityOf(doc);
  const rows: [string, string | null][] = [
    ['Experience', doc.worked],
    ['Previously', hasPast ? past.join(', ') : null],
    ['Education', study ? [study.title, study.place].filter(Boolean).join(', ') : null],
    ['Based in', hasCity ? city : null],
    ['Looking for', doc.note],
  ];
  return rows.flatMap(([title, text]) => (text ? [[title, text]] : []));
}

/** What they do, in one line: their introduction, or the headline where the job does not say it. */
const leadOf = (doc: WebDoc, hasYears: boolean): string | null =>
  doc.intro ??
  (doc.now && doc.headline && doc.headline.toLowerCase() !== doc.now.title.toLowerCase()
    ? hasYears
      ? withoutKnown(doc, doc.headline)
      : doc.headline
    : null);
/** Longer than this no line is set large beside a name. */
const LONGEST_SAID = 170;
/** The one sentence to set large where they have no figure, without what stands beside it already. */
export function saidOf(doc: WebDoc, hasYears = true) {
  const line = largeLineOf(doc, LONGEST_SAID, doc.top?.line);
  return line && line.from !== 'work' && hasYears
    ? { ...line, text: withoutKnown(doc, line.text) }
    : line;
}
/** The lines under the role. What is set large beside them is not said again. */
export function leadsOf(
  doc: WebDoc,
  said: { text: string; from: string } | null,
  hasYears = true,
): string[] {
  const { lead } = summaryOf(doc);
  const isOwn = lead.length > 0 && said?.from === 'opening';
  return [leadOf(doc, hasYears), ...(isOwn ? (doc.opening?.rest ?? []) : lead)].filter(
    (text): text is string => text !== null && text !== said?.text,
  );
}

/** A summary this short is read under the name, and needs no part of its own. */
const SHORT = 160;
/**
 * Where the summary stands: under the name when it is short, after their work when it says what they
 * look for, and else where they put it.
 */
export function summaryOf(doc: WebDoc): {
  lead: string[];
  order: readonly WebPart[];
  /** It says what they look for, and follows their work. */
  isAfter: boolean;
} {
  const whole = doc.opening?.whole ?? [];
  const text = whole.join(' ');
  const last = doc.order.findLastIndex(isWork);
  if (!text || text.length >= SHORT) return { lead: [], order: doc.order, isAfter: false };
  const order: WebPart[] = doc.order.filter((name) => name !== 'opening');
  if (!isObjective(text)) return { lead: whole, order, isAfter: false };
  if (doc.order.indexOf('opening') > last)
    return { lead: [], order: doc.order, isAfter: last >= 0 };
  order.splice(last, 0, 'opening');
  return { lead: [], order, isAfter: true };
}

/** Where they were and when, the latest first. Before a first job: their projects, then study. */
export function pathOf(doc: WebDoc, most: number) {
  const jobs = doc.jobs?.items ?? [];
  const rows: { when: string | null; name: string; under: string | null }[] =
    jobs.length > 0
      ? jobs.map((job) => ({
          when: yearsOf(job),
          name: job.company ?? job.title,
          under: job.company ? job.title : null,
        }))
      : [
          ...(doc.projects?.items ?? []).map((job) => ({
            when: job.dates,
            name: job.title,
            // What came of it says more than nothing.
            under: job.company ?? bestLineOf(job)?.text ?? null,
          })),
          ...(doc.studies?.items ?? []).map((study) => ({
            when: study.dates,
            name: study.title,
            under: study.place,
          })),
        ];
  return rows.slice(0, most);
}

/**
 * How many rows of jobs an opening list shows, and how many jobs are left for the row after them.
 * That row takes the place of one, so a single job left over is shown itself.
 */
export function earlierOf(doc: WebDoc, most: number): { most: number; left: number } {
  const count = doc.jobs?.items.length ?? 0;
  return count <= most + 1
    ? { most: Math.max(most, count), left: 0 }
    : { most, left: count - most };
}
export function Earlier({ left, isPage }: { left: number; isPage: boolean }) {
  return left > 0 ? (
    <li className="is-more">
      <Jump to="jobs" isPage={isPage}>
        {left} earlier jobs
        <Icon name="down" />
      </Jump>
    </li>
  ) : null;
}

/** One figure alone, large, with what it is under it. */
export function Highlight({ result, className }: { result: WebResult; className: string }) {
  const one = highlightOf(result);
  if (!one) return null;
  return (
    <div className={className}>
      <p>
        {one.was ? <s>{one.was}</s> : null}
        <b>
          {one.figure}
          {one.unit ? <small> {one.unit}</small> : null}
        </b>
      </p>
      <p>{one.label}</p>
      {one.by ? <p>{one.by}</p> : null}
    </div>
  );
}
