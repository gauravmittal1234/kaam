import type { ReactNode } from 'react';
import type { ResumeAccent, ResumeDocSection, ResumeDocument } from '../types';

/**
 * A resume as a page on the web. No script, no state and plain class names (`web-resume.css`):
 * the public page is made of this alone, and the preview shows the very same thing.
 */
export function WebResume({
  document,
  accent,
  download,
  level = 1,
}: {
  document: ResumeDocument;
  accent: ResumeAccent;
  /** The button, or what stands in its place. */
  download: ReactNode;
  /** 1 on the page itself. In the preview the screen has its own title. */
  level?: 1 | 2;
}) {
  const Name = level === 1 ? 'h1' : 'h2';
  const Title = level === 1 ? 'h2' : 'h3';
  return (
    <div className={`wr wr-${accent}`}>
      <article className="wr-sheet">
        <header className="wr-head">
          <div>
            <Name className="wr-name">{document.name}</Name>
            {document.headline ? <p className="wr-headline">{document.headline}</p> : null}
          </div>
          <div className="wr-download">{download}</div>
          {document.contact.length > 0 ? (
            <ul className="wr-contact">
              {document.contact.map((item) => (
                <li key={`${item.kind}-${item.text}`}>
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
          ) : null}
        </header>
        {document.sections.map((section) => (
          <section key={section.kind} className="wr-section">
            <Title className="wr-title">{section.title}</Title>
            <div className="wr-body">
              <Body section={section} level={level} />
            </div>
          </section>
        ))}
      </article>
    </div>
  );
}

function Body({ section, level }: { section: ResumeDocSection; level: 1 | 2 }) {
  const Item = level === 1 ? 'h3' : 'h4';
  switch (section.kind) {
    case 'summary':
      return section.paragraphs.map((text, index) => <p key={index}>{text}</p>);
    case 'text':
      return section.lines.map((text, index) => <p key={index}>{text}</p>);
    case 'results':
      return (
        <ul className="wr-points">
          {section.items.map((item, index) => (
            <li key={index}>
              {item.text} <span className="wr-where">{item.from}</span>
            </li>
          ))}
        </ul>
      );
    case 'experience':
      return section.jobs.map((job, index) => (
        <div key={index} className="wr-item">
          <div className="wr-row">
            <Item>{job.title}</Item>
            {job.dates ? <p className="wr-dates">{job.dates}</p> : null}
          </div>
          {job.company || job.location ? (
            <p className="wr-where">{[job.company, job.location].filter(Boolean).join(' · ')}</p>
          ) : null}
          {job.points.length > 0 ? (
            <ul className="wr-points">
              {job.points.map((text, at) => (
                <li key={at}>{text}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ));
    case 'education':
      return section.entries.map((entry, index) => (
        <div key={index} className="wr-item">
          <div className="wr-row">
            <Item>{entry.title}</Item>
            {entry.dates ? <p className="wr-dates">{entry.dates}</p> : null}
          </div>
          {entry.place ? <p className="wr-where">{entry.place}</p> : null}
        </div>
      ));
    case 'skills':
      return (
        <ul className="wr-skills">
          {section.skills.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      );
  }
}
