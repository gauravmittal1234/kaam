import { Fragment, type ReactNode } from 'react';
import { cutFigure, type WebDoc, type WebList } from './read';

/** The small pieces every design uses. No state and no script: they are the public page. */

export interface DesignProps {
  doc: WebDoc;
  /** 1 on the page itself. In the editor the screen has its own title. */
  level: 1 | 2;
  /** The page itself: its own links work and its parts can be jumped to. */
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

export function Download({ href, className }: { href: string | null; className: string }) {
  return href ? (
    <a className={`wr-button ${className}`} href={href}>
      Download PDF
    </a>
  ) : (
    <span className={`wr-button ${className}`}>Download PDF</span>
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
        <li key={index}>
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
/** How much room a figure needs, for its size. */
export const figureSize = (figure: string) =>
  figure.length <= 4 ? 'short' : figure.length <= 8 ? 'mid' : 'long';

export const place = (job: { company: string | null; location: string | null }) =>
  [job.company, job.location].filter(Boolean).join(', ');
