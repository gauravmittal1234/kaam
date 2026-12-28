import {
  Big,
  Contact,
  Download,
  figureSize,
  headings,
  Lines,
  place,
  Points,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** A line on the metro map: today is the first station, and the line runs back to where it began. */
export function Metro({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  // Oldest first, as a map is read; the studies are where the line begins while there is room.
  const whole = [...doc.times.studies, ...doc.times.jobs].sort((a, b) => a.start - b.start);
  const strip = whole.length < 8 ? whole : [...doc.times.jobs].reverse();
  return (
    <div className="me-page">
      <header className="me-sign">
        <div className="me-board">
          <span className="me-round" aria-hidden="true">
            {doc.initials}
          </span>
          <div>
            <Name className={`me-name is-${doc.size}`}>{doc.name}</Name>
            {doc.headline ? <p className="me-headline">{doc.headline}</p> : null}
          </div>
        </div>
        <div className="me-info">
          <Contact doc={doc} className="me-contact" />
          <Download href={downloadHref} className="me-button" />
        </div>
      </header>
      {strip.length > 1 && strip.length < 8 ? (
        <ol className="me-strip" aria-hidden="true">
          {strip.map((time, index) => (
            <li key={index} className={time.isNow ? 'is-now' : ''}>
              <b>{Math.floor(time.start)}</b>
              <span>{time.label}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {opening ? (
        <section className="me-about">
          <Title className="me-title">{opening.title}</Title>
          <div>
            <p className="me-first">{opening.first}</p>
            {opening.rest.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </div>
        </section>
      ) : null}
      {[jobs, projects].map((part, at) =>
        part ? (
          <section key={at} className={`me-line ${at === 1 ? 'is-branch' : ''}`}>
            <Title className="me-title">{part.title}</Title>
            <div className="me-stops">
              {part.items.map((job, index) => (
                <Stop key={index} job={job} level={level} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {studies ? (
        <section className="me-line is-study">
          <Title className="me-title">{studies.title}</Title>
          <div className="me-stops">
            {studies.items.map((study, index) => (
              <article key={index} className="me-stop">
                <div className="me-stophead">
                  <Item className="me-job">{study.title}</Item>
                  {study.place ? <p className="me-place">{study.place}</p> : null}
                  {study.dates || study.marks ? (
                    <p className="me-dates">
                      {study.dates ? <span>{study.dates}</span> : null}
                      {study.marks ? <span>{study.marks}</span> : null}
                    </p>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      {skills || lists.length > 0 ? (
        <div className="me-exits">
          {skills ? (
            <section className={skills.names.length > 14 || lists.length === 0 ? 'is-wide' : ''}>
              <Title className="me-exit">{skills.title}</Title>
              <ul className="me-skills">
                {skills.names.map((name, index) => (
                  <li key={index}>{name}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {lists.map((list, index) => (
            <section key={index}>
              <Title className="me-exit">{list.title}</Title>
              <Lines list={list} className="me-lines" />
            </section>
          ))}
        </div>
      ) : null}
      {foot}
    </div>
  );
}

function Stop({ job, level }: { job: WebJob; level: 1 | 2 }) {
  const { Item } = headings(level);
  return (
    <article className={`me-stop ${job.isNow ? 'is-now' : ''}`}>
      <div className="me-stophead">
        <Item className="me-job">{job.title}</Item>
        {place(job) ? <p className="me-place">{place(job)}</p> : null}
        {job.dates ? (
          <p className="me-dates">
            <span>{job.dates}</span>
            {job.length ? <span>{job.length}</span> : null}
          </p>
        ) : null}
      </div>
      <div className="me-what">
        {job.lead ? (
          <div className="me-lead">
            <strong className={`me-big is-${figureSize(job.lead.figure)}`} aria-hidden="true">
              <Big figure={job.lead.figure} />
            </strong>
            <p>{job.lead.text}</p>
          </div>
        ) : null}
        <Points points={job.points} className="me-points" />
      </div>
    </article>
  );
}
