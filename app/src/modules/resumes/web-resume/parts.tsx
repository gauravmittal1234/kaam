import { Fragment, type ReactNode } from 'react';
import { cutFigure, type WebDoc, type WebJob, type WebList, type WebPart } from './read';

/**
 * The small pieces every design uses. A page is whole as it is written here. What `enhance.js`
 * adds is asked for with data attributes: `data-in` (arrives), `data-count` (counts up),
 * `data-track` and `data-pass` (how far it has been scrolled), `data-part` and `data-to` (a part,
 * and what leads to it).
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

export function Download({
  href,
  className,
  children = 'Download PDF',
}: {
  href: string | null;
  className: string;
  children?: ReactNode;
}) {
  return href ? (
    <a className={`wr-button ${className}`} href={href}>
      {children}
    </a>
  ) : (
    <span className={`wr-button ${className}`}>{children}</span>
  );
}

export function Contact({ doc, className }: { doc: WebDoc; className: string }) {
  if (doc.contact.length === 0) return null;
  return (
    <ul className={`wr-contact ${className}`}>
      {doc.contact.map((item, index) => (
        <li key={index} data-kind={item.kind}>
          {item.href ? (
            <a href={item.href} rel="noopener noreferrer nofollow">
              {item.text}
            </a>
          ) : (
            item.text
          )}
        </li>
      ))}
    </ul>
  );
}

/** The best way to reach them: writing, then calling, then a link. */
export const mainContact = (doc: WebDoc) =>
  (['email', 'phone', 'link'] as const)
    .map((kind) => doc.contact.find((item) => item.kind === kind && item.href))
    .find(Boolean) ?? null;

/** Copies the address. Drawn only once the page can do it. */
export function Copy({ text, className = '' }: { text: string; className?: string }) {
  return (
    <button type="button" className={`wr-copy ${className}`} data-copy={text}>
      Copy
    </button>
  );
}

/** A way to a part of the page. In the editor it scrolls the preview and leaves the address be. */
export function Jump({
  to,
  isPage,
  className,
  children,
}: {
  to: string;
  isPage: boolean;
  className?: string;
  children: ReactNode;
}) {
  return isPage ? (
    <a href={`#${to}`} data-to={to} className={className}>
      {children}
    </a>
  ) : (
    <span data-to={to} className={className}>
      {children}
    </span>
  );
}
/** What marks a part, so that a `Jump` finds it. */
export const part = (name: string, isPage: boolean) => ({
  'data-part': name,
  ...(isPage ? { id: name } : {}),
});

/** A line of the resume, with its figure a little stronger than the rest. */
export function Line({ text }: { text: string }) {
  const figure = cutFigure(text);
  const at = figure ? text.indexOf(figure) : -1;
  if (!figure || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <strong className="wr-fig">{figure}</strong>
      {text.slice(at + figure.length)}
    </>
  );
}

export function Points({ points, className }: { points: string[]; className: string }) {
  if (points.length === 0) return null;
  return (
    <ul className={className}>
      {points.map((text, index) => (
        <li key={index} data-in="">
          <Line text={text} />
        </li>
      ))}
    </ul>
  );
}

/** Certificates, languages and whatever else a resume holds: a list, or plain lines. */
export function Lines({ list, className }: { list: WebList; className: string }) {
  const Whole = list.isList ? 'ul' : 'div';
  const One = list.isList ? 'li' : 'p';
  return (
    <Whole className={`${className} ${list.isList ? 'is-list' : 'is-text'}`}>
      {list.lines.map((line, index) => (
        <One key={index}>
          {line.text}
          {line.from ? <span className="wr-from"> {line.from}</span> : null}
        </One>
      ))}
    </Whole>
  );
}

/** The figure set large. "31% to 22%" is set as two figures with a small "to" between them. */
export function Big({ figure }: { figure: string }) {
  const [from, to] = figure.split(/\sto\s/i);
  return from && to ? (
    <>
      <Amount text={from} /> <small>to</small> <Amount text={to} />
    </>
  ) : (
    <Amount text={figure} />
  );
}
/** The unit in words is smaller than the number, so that the number is what is seen. */
function Amount({ text }: { text: string }) {
  const unit = /^([^\p{L}]*\d[^\p{L}]*?)(\s?\p{L}[\p{L}\s]*)$/u.exec(text);
  return unit ? (
    <>
      {unit[1]}
      <small>{unit[2]}</small>
    </>
  ) : (
    text
  );
}
/** The number of letters as a class name, for a line set as large as its column takes. */
export const lettersOf = (text: string) =>
  `wr-n${Math.min(44, Math.max(8, Math.ceil([...text].length / 2) * 2))}`;

/** How much room a figure needs, for its size. */
export const figureSize = (figure: string) =>
  figure.length <= 4 ? 'short' : figure.length <= 8 ? 'mid' : 'long';

export const place = (job: { company: string | null; location: string | null }) =>
  [job.company, job.location].filter(Boolean).join(', ');

/** The address of a project or a piece of work, when there is one. */
export function Seen({ job, className }: { job: WebJob; className: string }) {
  return job.link ? (
    <a className={className} href={job.link.href} rel="noopener noreferrer nofollow">
      {job.link.text}
    </a>
  ) : null;
}

/** The parts of a page in the person's own order. */
export function inOrder(doc: WebDoc, draw: (part: WebPart) => ReactNode): ReactNode {
  return doc.order.map((name) => <Fragment key={name}>{draw(name)}</Fragment>);
}
/** The list a part stands for, or null. */
export const listAt = (doc: WebDoc, name: WebPart): WebList | null =>
  name.startsWith('list') ? (doc.lists[Number(name.slice(4))] ?? null) : null;
