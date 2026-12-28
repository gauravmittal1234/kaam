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

/** Widths out of twelve, so that every row of tiles is full. */
function widths(count: number): number[] {
  const rows: Record<number, number[]> = {
    0: [],
    1: [12],
    2: [7, 5],
    3: [4, 4, 4],
    4: [7, 5, 5, 7],
    5: [4, 4, 4, 7, 5],
  };
  return rows[count] ?? [4, 4, 4, ...widths(count - 3)];
}

/** A wall of tiles: a big number each, the career as bars, then every job on its own tile. */
export function Tiles({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const { opening, figures, jobs, projects, studies, skills, lists } = doc;
  const times = drawnTimes(doc);
  const span = times.length > 0 ? spanOf(times) : null;
  const figureWidths = widths(figures.length);
  const extras = (studies ? 1 : 0) + lists.length;
  const extraWidths = widths(extras);
  const hasBoth = opening !== null && skills !== null;
  return (
    <div className="ti-wall">
      <header className="ti-tile ti-hero">
        <Name className={`ti-name is-${doc.size}`}>{doc.name}</Name>
        {doc.headline ? <p className="ti-headline">{doc.headline}</p> : null}
        <div className="ti-reach">
          <Download href={downloadHref} className="ti-button" />
          <Contact doc={doc} className="ti-contact" />
        </div>
      </header>
      {span ? (
        <div className="ti-tile ti-years" aria-hidden="true">
          <p className="ti-span">
            {span.from}
            {span.to ? <small> to {span.to}</small> : null}
          </p>
          <Bars times={times.slice(0, 7)} />
        </div>
      ) : (
        <div className="ti-tile ti-years ti-mark" aria-hidden="true">
          {doc.initials}
        </div>
      )}
      {figures.map((item, index) => (
        <div
          key={index}
          className={`ti-tile ti-figure ti-w${figureWidths[index]} ti-tone${index % 4}`}
        >
          <strong className={`ti-big is-${figureSize(item.figure)}`} aria-hidden="true">
            <Big figure={item.figure} />
          </strong>
          <p>
            {item.text}
            {item.from ? <span className="wr-from"> {item.from}</span> : null}
          </p>
        </div>
      ))}
      {opening ? (
        <section className={`ti-tile ti-about ti-w${hasBoth ? 7 : 12}`}>
          <Title className="ti-title">{opening.title}</Title>
          <p className={`ti-first ${opening.first.length > 170 ? 'is-long' : ''}`}>
            {opening.first}
          </p>
          {opening.rest.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </section>
      ) : null}
      {skills ? (
        <section className={`ti-tile ti-skillbox ti-w${hasBoth ? 5 : 12}`}>
          <Title className="ti-title">{skills.title}</Title>
          <ul className={`ti-skills ${skills.names.length > 24 ? 'is-many' : ''}`}>
            {skills.names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {[jobs, projects].map((part, at) =>
        part ? (
          <section key={at} className="ti-group">
            <Title className="ti-group-title">{part.title}</Title>
            <div className="ti-jobs">
              {part.items.map((job, index) => (
                <article
                  key={index}
                  className={`ti-tile ti-job ${isWide(part.items, index) ? 'is-wide' : ''} ${job.isNow ? 'is-now' : ''}`}
                >
                  <div className="ti-jobhead">
                    <Item className="ti-jobtitle">{job.title}</Item>
                    {place(job) ? <p className="ti-place">{place(job)}</p> : null}
                    {job.dates ? <p className="ti-dates">{job.dates}</p> : null}
                  </div>
                  <Points points={job.points} className="ti-points" />
                </article>
              ))}
            </div>
          </section>
        ) : null,
      )}
      {studies ? (
        <section className={`ti-tile ti-more ti-w${extraWidths[0]}`}>
          <Title className="ti-title">{studies.title}</Title>
          {studies.items.map((study, index) => (
            <div key={index} className="ti-study">
              <p className="ti-strong">{study.title}</p>
              {study.place ? <p>{study.place}</p> : null}
              {study.dates || study.marks ? (
                <p className="ti-dates">{[study.dates, study.marks].filter(Boolean).join(', ')}</p>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
      {lists.map((list, index) => (
        <section
          key={index}
          className={`ti-tile ti-more ti-w${extraWidths[index + (studies ? 1 : 0)]}`}
        >
          <Title className="ti-title">{list.title}</Title>
          <Lines list={list} className="ti-lines" />
        </section>
      ))}
      {foot}
    </div>
  );
}

/** Two on a row; the first takes a whole row when their number is odd. */
const isWide = (jobs: WebJob[], index: number) => index === 0 && jobs.length % 2 === 1;

/** Each job as long as it lasted, on one scale. */
function Bars({ times }: { times: WebTime[] }) {
  const from = Math.min(...times.map((time) => time.start));
  const whole = Math.max(...times.map((time) => time.end)) - from || 1;
  return (
    <ul className="ti-bars">
      {times.map((time, index) => (
        <li key={index}>
          <span>{time.label}</span>
          <svg viewBox="0 0 100 4" preserveAspectRatio="none">
            <rect className="ti-rail" width="100" height="4" />
            <rect
              className={time.isNow ? 'ti-bar is-now' : 'ti-bar'}
              x={Math.min(((time.start - from) / whole) * 100, 97).toFixed(1)}
              width={Math.max(3, ((time.end - time.start) / whole) * 100).toFixed(1)}
              height="4"
            />
          </svg>
        </li>
      ))}
    </ul>
  );
}
