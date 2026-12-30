import { Fragment, type ReactNode } from 'react';
import type { ContactItem } from '../types';
import {
  chartOf,
  finderOf,
  shownOf,
  type WebDoc,
  type WebJob,
  type WebLine,
  type WebList,
  type WebPart,
  type WebResult,
  type WebSkill,
  type WebStudy,
} from './read';

/**
 * The pieces every layout is made of: a line of work, a result and its small chart, a skill and
 * the lines that prove it, the ways to reach someone. Each stands on its own and is whole as it is
 * written here. What `enhance.js` adds is asked for with data attributes: `data-lens` (a skill to
 * look for) and `data-shows` (the skills a thing shows), `data-part` and `data-to` (a part of the
 * page, and what leads to it), `data-copy`.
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

/** The other ways as small signs. Each is written out in the `Ending`. */
export function Ways({ doc }: { doc: WebDoc }) {
  const main = mainContact(doc);
  const ways = waysOf(doc).filter((item) => item !== main && item.href);
  if (ways.length === 0) return null;
  return (
    <ul className="wr-ways">
      {ways.map((item, index) => (
        <li key={index}>
          <a
            href={item.href ?? undefined}
            title={item.text}
            aria-label={item.kind === 'phone' ? `Call ${item.text}` : item.text}
            rel="noopener noreferrer nofollow"
          >
            <Icon name={iconOf(item)} />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The end of the page: how to reach them, large, and every way written out. */
export function Ending({
  doc,
  downloadHref,
  Title,
  isPage,
  foot,
}: {
  doc: WebDoc;
  downloadHref: string | null;
  Title: 'h2' | 'h3';
  isPage: boolean;
  foot: ReactNode;
}) {
  const main = mainContact(doc);
  const rest = waysOf(doc).filter((item) => item !== main);
  if (!main) return <footer className="wr-end is-bare">{foot}</footer>;
  return (
    <footer className="wr-end" {...part('contact', isPage)}>
      <div className="wr-end-in">
        <Title className="wr-ask">
          <a href={main.href ?? undefined} rel="noopener noreferrer nofollow">
            {asked(doc, main)}
            <Icon name="out" />
          </a>
        </Title>
        <ul className="wr-contact">
          {[main, ...rest].map((item, index) => (
            <li key={index}>
              <Icon name={iconOf(item)} />
              {item.href ? (
                <a href={item.href} rel="noopener noreferrer nofollow">
                  {item.text}
                </a>
              ) : (
                <span>{item.text}</span>
              )}
              {item.kind === 'email' ? (
                <button type="button" className="wr-copy" data-copy={item.text}>
                  Copy
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        <Download href={downloadHref} />
      </div>
      {foot}
    </footer>
  );
}

/** On a phone the two things to do stay at the foot of the screen. */
export function FootBar({ doc, downloadHref }: { doc: WebDoc; downloadHref: string | null }) {
  return (
    <div className="wr-bar">
      <Reach doc={doc} />
      <Download href={downloadHref}>{mainContact(doc) ? 'PDF' : 'Resume PDF'}</Download>
    </div>
  );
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

/**
 * The words of a line: its figure stronger than the rest, and the skills it names marked, so that
 * they light up when someone looks for them.
 */
export function Words({
  text,
  line,
  skills = [],
}: {
  /** All of the line or a piece of it. */
  text?: string;
  line: WebLine;
  skills?: WebSkill[];
}) {
  const words = text ?? line.text;
  const spans: { from: number; to: number; draw: (words: string) => ReactNode }[] = [];
  const add = (from: number, to: number, draw: (words: string) => ReactNode) => {
    if (from >= 0 && !spans.some((span) => from < span.to && span.from < to))
      spans.push({ from, to, draw });
  };
  for (const key of line.shows) {
    const skill = skills.find((each) => each.key === key);
    const found = skill && finderOf(skill.name)(words);
    if (found) add(...found, (name) => <span data-term={key}>{name}</span>);
  }
  if (line.figure) {
    const from = words.indexOf(line.figure);
    add(from, from + line.figure.length, (figure) => <strong className="wr-fig">{figure}</strong>);
  }
  spans.sort((a, b) => a.from - b.from);
  return (
    <>
      {spans.map(({ from, to, draw }, index) => (
        <Fragment key={from}>
          {words.slice(spans[index - 1]?.to ?? 0, from)}
          {draw(words.slice(from, to))}
        </Fragment>
      ))}
      {words.slice(spans.at(-1)?.to ?? 0)}
    </>
  );
}

/** What a line is known by on the page: its address, and the skills it proves. */
export const lineOf = (line: WebLine, isPage: boolean) => ({
  ...(isPage ? { id: line.id } : {}),
  'data-line': line.id,
  ...(line.shows.length > 0 ? { 'data-shows': line.shows.join(' ') } : {}),
});

/**
 * The lines of a job. With `hasCharts`, a change stands drawn beside the line that says it, unless
 * it is already drawn elsewhere on the page (`drawn`).
 */
export function JobLines({
  job,
  isPage,
  skills,
  hasCharts = true,
  drawn = [],
  without = [],
}: {
  job: WebJob;
  isPage: boolean;
  skills?: WebSkill[];
  hasCharts?: boolean;
  drawn?: WebResult[];
  /** Lines that stand in full somewhere else on the page. */
  without?: WebLine[];
}) {
  const lines = job.lines.filter((line) => !without.includes(line));
  if (lines.length === 0) return null;
  return (
    <ul className="wr-lines">
      {lines.map((line) => {
        const chart =
          hasCharts && !drawn.some((result) => result.line === line) ? <Drawn line={line} /> : null;
        return (
          <li
            key={line.id}
            className={chart && chartOf(line) ? 'has-chart' : undefined}
            {...lineOf(line, isPage)}
          >
            <p>
              <Words line={line} skills={skills} />
            </p>
            {chart}
          </li>
        );
      })}
    </ul>
  );
}

/** The skills a job's own lines name. Pressing one shows every line that names it. */
export function Used({
  job,
  skills,
  isPage,
  label = 'Skills used here',
}: {
  job: WebJob;
  skills: WebSkill[];
  isPage: boolean;
  label?: string;
}) {
  const used = skills.filter((skill) => job.lines.some((line) => line.shows.includes(skill.key)));
  if (used.length === 0) return null;
  return (
    <p className="wr-used">
      <span>{label}</span>
      {used.map((skill) => (
        <Lens key={skill.key} skill={skill} isPage={isPage} />
      ))}
    </p>
  );
}

/** "2022 to present" and "4 yrs 10 mos": when a job was, and how long. */
export function When({ job, className }: { job: WebJob; className?: string }) {
  if (!job.dates) return null;
  return (
    <p className={classes('wr-when', className)}>
      <span>{job.dates}</span>
      {job.length ? <small>{job.length}</small> : null}
    </p>
  );
}

export const place = (job: { company: string | null; location: string | null }) =>
  [job.company, job.location].filter(Boolean).join(', ');

/** The address of a project or a piece of work, when there is one. */
export function Seen({ job, isButton }: { job: WebJob; isButton?: boolean }) {
  return job.link ? (
    <a
      className={isButton ? 'wr-button wr-visit' : 'wr-seen'}
      href={job.link.href}
      rel="noopener noreferrer nofollow"
    >
      <span>{job.link.text}</span>
      {isButton ? <Icon name="out" /> : null}
    </a>
  ) : null;
}

// --- a result ----------------------------------------------------------------------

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

/** A result: its figure large, the rest of the line short, and the job it is from. */
export function Result({
  result: { line, job },
  isPage,
  hasChart = true,
  className,
}: {
  result: WebResult;
  isPage: boolean;
  hasChart?: boolean;
  className?: string;
}) {
  const shown = shownOf(line);
  return (
    <Jump
      to={job.id}
      isPage={isPage}
      className={classes('wr-result', chartOf(line) && 'is-drawn', className)}
    >
      <Figure line={line} />
      {hasChart ? <Drawn line={line} /> : null}
      <span className="wr-result-words">{shown?.words ?? line.text}</span>
      <small className="wr-result-from">{job.company ?? job.title}</small>
    </Jump>
  );
}

// --- a skill, and what proves it ---------------------------------------------------

/** Pressing it lights up every line that names the skill. Without the script it goes to the first. */
export function Lens({ skill, isPage }: { skill: WebSkill; isPage: boolean }) {
  const first = skill.proof[0]?.line.id;
  return isPage && first ? (
    <a className="wr-skill" href={`#${first}`} data-lens={skill.key}>
      {skill.name}
    </a>
  ) : (
    <button type="button" className="wr-skill" data-lens={skill.key}>
      {skill.name}
    </button>
  );
}

/** What is being looked for, how many lines show it, and the way to the next one. */
export function LensBar({ doc }: { doc: WebDoc }) {
  const skills = doc.skills?.proven ?? [];
  if (skills.length === 0) return null;
  return (
    <div className="wr-lens wr-live" role="status" hidden>
      {skills.map((skill) => (
        <p key={skill.key} data-of={skill.key} hidden>
          <b>{skill.name}</b> <span data-place="" /> of {skill.proof.length}
        </p>
      ))}
      <button type="button" data-next="">
        Next line
      </button>
      <button type="button" data-clear="">
        Clear
      </button>
    </div>
  );
}

/** Where a skill was used: every job and project whose own lines name it, once. */
export const jobsOf = (skill: WebSkill): WebJob[] => [
  ...new Set(skill.proof.map(({ job }) => job)),
];
/** The companies these skills were used at, each once however many jobs were held there. */
export const placesOf = (skills: WebSkill[]): WebJob[] => [
  ...new Map(
    skills.flatMap(jobsOf).map((job) => [(job.company ?? job.title).toLowerCase(), job] as const),
  ).values(),
];
/** The skills that are only on their list, in one line under those that their work shows. */
export function OtherSkills({ doc }: { doc: WebDoc }) {
  const others = doc.skills?.others ?? [];
  if (others.length === 0) return null;
  return (
    <p className="wr-others">
      {(doc.skills?.proven.length ?? 0) > 0 ? <span>Also</span> : null} {others.join(', ')}
    </p>
  );
}

// --- a project ---------------------------------------------------------------------

/** A piece of work of their own: its name large, its best figure drawn, and a button to see it. */
export function Project({
  job,
  isPage,
  skills,
  Item,
  className,
  without = [],
}: {
  job: WebJob;
  isPage: boolean;
  skills: WebSkill[];
  Item: 'h3' | 'h4';
  className?: string;
  without?: WebLine[];
}) {
  const best = job.lines.find((line) => shownOf(line) !== null && !without.includes(line));
  const from = place(job);
  return (
    <article
      className={classes('wr-project', best && 'has-number', className)}
      data-holds=""
      {...part(job.id, isPage)}
    >
      <header>
        <Item>{job.title}</Item>
        {from && from !== job.link?.text ? <p>{from}</p> : null}
        <When job={job} />
      </header>
      {best ? (
        <div className="wr-project-number" {...lineOf(best, isPage)}>
          <Figure line={best} />
          <Drawn line={best} />
          <p>
            <Words line={best} skills={skills} />
          </p>
        </div>
      ) : null}
      <JobLines
        job={job}
        isPage={isPage}
        skills={skills}
        hasCharts={false}
        without={best ? [...without, best] : without}
      />
      <Seen job={job} isButton />
    </article>
  );
}

// --- study, and everything else ----------------------------------------------------

export function Study({ study, Item }: { study: WebStudy; Item: 'h3' | 'h4' }) {
  return (
    <>
      <Item>{study.title}</Item>
      {study.place ? <p>{study.place}</p> : null}
      {study.marks ? <p className="wr-marks">{study.marks}</p> : null}
    </>
  );
}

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

/** The parts of a page in the person's own order. */
export function inOrder(doc: WebDoc, draw: (part: WebPart) => ReactNode): ReactNode {
  return doc.order.map((name) => <Fragment key={name}>{draw(name)}</Fragment>);
}
/** The list a part stands for, or null. */
export const listAt = (doc: WebDoc, name: WebPart): WebList | null =>
  name.startsWith('list') ? (doc.lists[Number(name.slice(4))] ?? null) : null;

/** What a part of the page is called. */
export const titleOf = (doc: WebDoc, name: WebPart): string =>
  (name === 'opening'
    ? doc.opening
    : name === 'jobs' || name === 'projects' || name === 'skills' || name === 'studies'
      ? doc[name]
      : listAt(doc, name)
  )?.title ?? '';
