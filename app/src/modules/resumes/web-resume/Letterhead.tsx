import { Contact, Download, headings, Line, Lines, place, type DesignProps } from './parts';
import { cutFigure, type WebJob } from './read';

/** A letter on good paper: a crest from the initials, years as a ledger, results in the margin. */
export function Letterhead({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  return (
    <div className="le-page">
      <header className="le-head">
        <div className="le-crest" aria-hidden="true">
          <svg viewBox="0 0 100 100">
            <circle className="le-ring" cx="50" cy="50" r="48" pathLength="1" />
            <circle className="le-ring is-thin" cx="50" cy="50" r="43.5" pathLength="1" />
          </svg>
          <span>{doc.initials}</span>
        </div>
        <Name className={`le-name is-${doc.size}`}>{doc.name}</Name>
        {doc.headline ? <p className="le-headline">{doc.headline}</p> : null}
        <div className="le-reach">
          <Contact doc={doc} className="le-contact" />
          <Download href={downloadHref} className="le-button" />
        </div>
      </header>
      {opening ? (
        <section className="le-part le-letter">
          <Title className="le-title">{opening.title}</Title>
          <div className="le-body">
            <p className="le-first">{opening.first}</p>
            {opening.rest.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </div>
        </section>
      ) : null}
      {[jobs, projects].map((part, at) =>
        part ? (
          <section key={at} className="le-part is-ledger">
            <Title className="le-title">{part.title}</Title>
            {part.items.map((job, index) => (
              <Entry key={index} job={job} level={level} />
            ))}
          </section>
        ) : null,
      )}
      {studies ? (
        <section className="le-part">
          <Title className="le-title">{studies.title}</Title>
          <div className="le-body">
            {studies.items.map((study, index) => (
              <div key={index} className="le-study">
                <p className="le-strong">{study.title}</p>
                <p>{[study.place, study.dates, study.marks].filter(Boolean).join(', ')}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {lists.map((list, index) => (
        <section key={index} className="le-part">
          <Title className="le-title">{list.title}</Title>
          <Lines list={list} className="le-body le-lines" />
        </section>
      ))}
      {skills ? (
        <section className="le-part">
          <Title className="le-title">{skills.title}</Title>
          <ul className="le-body le-skills">
            {skills.names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {foot}
    </div>
  );
}

function Entry({ job, level }: { job: WebJob; level: 1 | 2 }) {
  const { Item } = headings(level);
  const year = job.start === null ? null : Math.floor(job.start);
  return (
    <article className="le-job">
      <p className="le-year" aria-hidden="true">
        {year}
      </p>
      <div className="le-jobhead">
        <Item className="le-jobtitle">{job.title}</Item>
        {place(job) ? <p className="le-place">{place(job)}</p> : null}
        {job.dates ? <p className="le-dates">{job.dates}</p> : null}
      </div>
      {job.points.length > 0 ? (
        <ul className="le-points">
          {job.points.map((text, index) => {
            const figure = cutFigure(text);
            return (
              <li key={index}>
                <span>
                  <Line text={text} />
                </span>
                {figure ? (
                  <span className="le-margin" aria-hidden="true">
                    {figure}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </article>
  );
}
