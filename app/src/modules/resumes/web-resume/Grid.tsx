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
import { drawnTimes, spanOf, type WebJob, type WebTime } from './read';

/** Swiss order: twelve columns, one typeface, years as numerals, and the career drawn as rings. */
export function Grid({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  const times = drawnTimes(doc);
  const span = times.length > 0 ? spanOf(times) : null;
  return (
    <div className="gr-page">
      <header className={`gr-head ${span ? '' : 'no-rings'}`}>
        <Name className={`gr-name is-${doc.size}`}>{doc.name}</Name>
        {doc.headline ? <p className="gr-headline">{doc.headline}</p> : null}
        {span ? (
          <div className="gr-rings" aria-hidden="true">
            <Rings times={times} />
            <p>{[span.from, span.to].filter(Boolean).join(' to ')}</p>
          </div>
        ) : null}
        <div className="gr-reach">
          <Contact doc={doc} className="gr-contact" />
          <Download href={downloadHref} className="gr-button" />
        </div>
      </header>
      {opening ? (
        <section className="gr-row gr-about">
          <Title className="gr-title">{opening.title}</Title>
          <p className={`gr-first ${opening.first.length > 170 ? 'is-long' : ''}`}>
            {opening.first}
          </p>
          {opening.rest.length > 0 ? (
            <div className="gr-rest">
              {opening.rest.map((text, index) => (
                <p key={index}>{text}</p>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      {[jobs, projects].map((part, at) =>
        part ? (
          <section key={at} className="gr-part">
            <Title className="gr-title">{part.title}</Title>
            {part.items.map((job, index) => (
              <Entry key={index} job={job} level={level} />
            ))}
          </section>
        ) : null,
      )}
      {skills ? (
        <section className="gr-row">
          <Title className="gr-title">{skills.title}</Title>
          <ul className={`gr-skills ${skills.names.length > 20 ? 'is-many' : ''}`}>
            {skills.names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {studies ? (
        <section className="gr-row">
          <Title className="gr-title">{studies.title}</Title>
          <div className="gr-list">
            {studies.items.map((study, index) => (
              <div key={index} className="gr-study">
                <p className="gr-strong">{study.title}</p>
                <p>{study.place}</p>
                <p>{[study.dates, study.marks].filter(Boolean).join(', ')}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {lists.map((list, index) => (
        <section key={index} className="gr-row">
          <Title className="gr-title">{list.title}</Title>
          <Lines list={list} className="gr-list gr-lines" />
        </section>
      ))}
      {foot}
    </div>
  );
}

function Entry({ job, level }: { job: WebJob; level: 1 | 2 }) {
  const { Item } = headings(level);
  return (
    <article className="gr-job">
      <p className="gr-year" aria-hidden="true">
        {job.start === null ? null : Math.floor(job.start)}
      </p>
      <div className="gr-what">
        <Item className="gr-jobtitle">{job.title}</Item>
        {place(job) ? <p>{place(job)}</p> : null}
        {job.dates ? <p>{job.dates}</p> : null}
      </div>
      <div className="gr-done">
        {job.lead ? (
          <div className="gr-lead">
            <strong className={`gr-big is-${figureSize(job.lead.figure)}`} aria-hidden="true">
              <Big figure={job.lead.figure} />
            </strong>
            <p>{job.lead.text}</p>
          </div>
        ) : null}
        <Points points={job.points} className="gr-points" />
      </div>
    </article>
  );
}

/** Time goes round like a clock, from the first job to today. Each job is a ring of its own. */
function Rings({ times }: { times: WebTime[] }) {
  const from = Math.min(...times.map((time) => time.start));
  const whole = Math.max(...times.map((time) => time.end)) - from || 1;
  const step = Math.min(17, 74 / times.length);
  const at = (time: number, radius: number) => {
    const angle = ((time - from) / whole) * 1.5 * Math.PI - Math.PI / 2;
    return `${(Math.cos(angle) * radius).toFixed(2)} ${(Math.sin(angle) * radius).toFixed(2)}`;
  };
  return (
    <svg viewBox="-100 -100 200 200">
      {times.map((time, index) => {
        const radius = 99 - step * (index + 0.5);
        const end = Math.max(time.end, time.start + whole * 0.02);
        const isLarge = (end - time.start) / whole > 2 / 3 ? 1 : 0;
        return (
          <path
            key={index}
            className={`gr-ring gr-ring${index % 3}`}
            pathLength="1"
            strokeWidth={(step + 0.3).toFixed(2)}
            d={`M${at(time.start, radius)}A${radius} ${radius} 0 ${isLarge} 1 ${at(end, radius)}`}
          />
        );
      })}
    </svg>
  );
}
