import { Fragment, type ReactNode } from 'react';
import {
  chartOf,
  finderOf,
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

// --- ways to reach someone ---------------------------------------------------------

export function Download({
  href,
  className,
  children = 'Download PDF',
}: {
  href: string | null;
  className?: string;
  children?: ReactNode;
}) {
  return href ? (
    <a className={classes('wr-button', className)} href={href}>
      {children}
    </a>
  ) : (
    <span className={classes('wr-button', className)}>{children}</span>
  );
}

const WAY = { email: 'Email', phone: 'Call', link: 'Open link' } as const;

/** The best way to reach them: writing, then calling, then a link. */
const mainContact = (doc: WebDoc) =>
  (['email', 'phone', 'link'] as const)
    .map((kind) => doc.contact.find((item) => item.kind === kind && item.href))
    .find(Boolean) ?? null;

/** One button for the best way to reach them. The address itself stands in `Contact`. */
export function Reach({ doc, className }: { doc: WebDoc; className?: string }) {
  const main = mainContact(doc);
  if (!main?.href) return null;
  return (
    <a
      className={classes('wr-button wr-main', className)}
      href={main.href}
      rel="noopener noreferrer nofollow"
    >
      {WAY[main.kind as keyof typeof WAY]}
    </a>
  );
}

/** Every way to reach them, in full. The city is a place and not a way: it is left to the layout. */
export function Contact({ doc, className }: { doc: WebDoc; className?: string }) {
  const ways = doc.contact.filter((item) => item.kind !== 'city');
  if (ways.length === 0) return null;
  return (
    <ul className={classes('wr-contact', className)}>
      {ways.map((item, index) => (
        <li key={index}>
          {item.href ? (
            <a href={item.href} rel="noopener noreferrer nofollow">
              {item.text}
            </a>
          ) : (
            item.text
          )}
          {item.kind === 'email' ? (
            <button type="button" className="wr-copy" data-copy={item.text}>
              Copy
            </button>
          ) : null}
        </li>
      ))}
    </ul>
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
export const at = (value: number, name: 'f' | 'w'): string => {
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
  let end = 0;
  return (
    <>
      {spans
        .sort((a, b) => a.from - b.from)
        .map(({ from, to, draw }) => {
          const before = words.slice(end, from);
          end = to;
          return (
            <Fragment key={from}>
              {before}
              {draw(words.slice(from, to))}
            </Fragment>
          );
        })}
      {words.slice(end)}
    </>
  );
}

/** What a line is known by on the page: its address, and the skills it proves. */
export const lineOf = (line: WebLine, isPage: boolean) => ({
  ...(isPage ? { id: line.id } : {}),
  'data-line': line.id,
  ...(line.shows.length > 0 ? { 'data-shows': line.shows.join(' ') } : {}),
});

/** The lines of a job. With `hasCharts`, a before and after stands beside the line that says it. */
export function JobLines({
  job,
  isPage,
  skills,
  hasCharts = true,
}: {
  job: WebJob;
  isPage: boolean;
  skills?: WebSkill[];
  hasCharts?: boolean;
}) {
  if (job.lines.length === 0) return null;
  return (
    <ul className="wr-lines">
      {job.lines.map((line) => (
        <li key={line.id} {...lineOf(line, isPage)}>
          <p>
            <Words line={line} skills={skills} />
          </p>
          {hasCharts ? <Change line={line} /> : null}
        </li>
      ))}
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
export function Seen({ job }: { job: WebJob }) {
  return job.link ? (
    <a className="wr-seen" href={job.link.href} rel="noopener noreferrer nofollow">
      {job.link.text}
    </a>
  ) : null;
}

// --- a result ----------------------------------------------------------------------

/**
 * Before and after, as two bars drawn from the figures the person wrote. Nothing is drawn for a
 * figure that has no "before".
 */
export function Change({ line }: { line: WebLine }) {
  const chart = chartOf(line);
  if (!chart || !line.figure) return null;
  const [before, after] =
    chart.kind === 'change'
      ? [chart.from, chart.to]
      : chart.kind === 'times'
        ? [1, chart.by]
        : [100, chart.kind === 'grew' ? 100 + chart.by : 100 - chart.by];
  const [from, to] =
    chart.kind === 'change' ? writtenEnds(line.figure) : (['Before', 'After'] as const);
  const most = Math.max(before, after);
  return (
    <span className="wr-change" aria-hidden="true">
      <span>
        <i className={at(Math.max(1, (before / most) * 100), 'w')} />
        <small>{from}</small>
      </span>
      <span>
        <i className={at(Math.max(1, (after / most) * 100), 'w')} />
        <small>{to}</small>
      </span>
    </span>
  );
}
/** "4 lakh to 40 lakh" in its two ends, as they are written. */
const writtenEnds = (figure: string) => figure.split(/\sto\s/i) as [string, string];

/** A result in the person's own words, and the job it is from. Pressing it goes to that job. */
export function Result({
  result: { line, job },
  isPage,
  hasChart = false,
}: {
  result: WebResult;
  isPage: boolean;
  hasChart?: boolean;
}) {
  return (
    <Jump to={job.id} isPage={isPage} className="wr-result">
      {hasChart ? <Change line={line} /> : null}
      <span>
        <Words line={line} />
      </span>
      <small>{job.company ?? job.title}</small>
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

/** Each skill with the places it was used in; those that no line shows are named once, after them. */
export function Skills({
  skills,
  isPage,
  hasLines = true,
}: {
  skills: NonNullable<WebDoc['skills']>;
  isPage: boolean;
  /** The strongest line beside each skill, and not only where it was. */
  hasLines?: boolean;
}) {
  return (
    <div className="wr-proof">
      {skills.proven.length > 0 ? (
        <ul>
          {skills.proven.map((skill) => {
            const { line } = skill.proof[0] as WebResult;
            const where = [...new Set(skill.proof.map(({ job }) => job.company ?? job.title))].join(
              ', ',
            );
            return (
              <li key={skill.key} data-shows={skill.key}>
                <Lens skill={skill} isPage={isPage} />
                {hasLines ? (
                  <p>
                    <Words line={line} skills={skills.proven} />
                  </p>
                ) : null}
                <small>{where}</small>
              </li>
            );
          })}
        </ul>
      ) : null}
      {skills.others.length > 0 ? (
        <p className="wr-others">
          {skills.proven.length > 0 ? <span>Also</span> : null} {skills.others.join(', ')}
        </p>
      ) : null}
    </div>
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
