import {
  Big,
  Contact,
  Copy,
  Download,
  figureSize,
  headings,
  inOrder,
  lettersOf,
  Line,
  Lines,
  listAt,
  mainContact,
  part,
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** Tiles that have a job to do each, and one dot for every month worked. */
export function Bento({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const months = doc.jobs ? monthsOf(doc.jobs.items) : null;
  const now = doc.now;
  const study = doc.jobs ? null : doc.studies?.items[0];
  const figures =
    doc.figures.length > 0 ? (
      <ul className={`be-row be-figures is-${doc.figures.length}`}>
        {doc.figures.map((item, index) => (
          <li key={index} className={`be-tile be-figure be-f${index % 3}`} data-in="">
            <p className={`be-big is-${figureSize(item.figure)}`} aria-hidden="true" data-count="">
              <Big figure={item.figure} />
            </p>
            <div>
              <p className="be-said">
                <Line text={item.text} />
              </p>
              {item.from ? <p className="be-from">{item.from}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    ) : null;
  const figuresAt = doc.jobs ? 'jobs' : doc.order[0];
  return (
    <div className="be-all">
      <header className="be-row be-top">
        <div className="be-tile be-hello">
          <Field />
          <div className="be-who">
            <Name className={`be-name ${lettersOf(longestOf(doc.words))}`}>{doc.name}</Name>
            {doc.headline ? <p className="be-headline">{doc.headline}</p> : null}
          </div>
          <Download href={downloadHref} className="be-button" />
        </div>
        {now || study || doc.note || doc.contact.length > 0 ? (
          <div className="be-side">
            {now ? (
              <div className="be-tile be-now">
                {now.length ? (
                  <p className="be-length" aria-hidden="true" data-count="">
                    {now.length
                      .split(' ')
                      .map((bit, index) =>
                        index % 2 ? (
                          <small key={index}> {bit} </small>
                        ) : (
                          <span key={index}>{bit}</span>
                        ),
                      )}
                  </p>
                ) : null}
                <p>
                  <strong>{now.title}</strong>
                  {now.company ? <span className="be-block">{now.company}</span> : null}
                </p>
              </div>
            ) : null}
            {!now && study ? (
              <div className="be-tile be-now">
                <p className="be-study-now">{study.title}</p>
                <p>{[study.place, study.dates].filter(Boolean).join(', ')}</p>
              </div>
            ) : null}
            {doc.note ? <p className="be-tile be-note">{doc.note}</p> : null}
            {doc.contact.length > 0 ? (
              <div className={`be-tile be-reach ${reach ? lettersOf(reach.text) : ''}`}>
                {reach ? (
                  <p className="be-write">
                    <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                      {reach.text}
                    </a>
                    {reach.kind === 'link' ? null : <Copy text={reach.text} className="be-copy" />}
                  </p>
                ) : null}
                <Contact
                  doc={{ ...doc, contact: doc.contact.filter((item) => item !== reach) }}
                  className="be-contact"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
      <div className="be-row">
        {inOrder(doc, (name) => {
          const list = listAt(doc, name);
          const first = name === figuresAt ? figures : null;
          if (name === 'opening' && doc.opening)
            return (
              <>
                {first}
                <section className="be-tile is-wide be-opening" {...part(name, isPage)}>
                  <Title className="be-title">{doc.opening.title}</Title>
                  <div>
                    <p className="be-first">{doc.opening.first}</p>
                    {doc.opening.rest.map((text, index) => (
                      <p key={index} className="be-more">
                        {text}
                      </p>
                    ))}
                  </div>
                </section>
              </>
            );
          if (name === 'jobs' && doc.jobs)
            return (
              <>
                {first}
                <section className={`be-jobs ${months ? '' : 'is-plain'}`} {...part(name, isPage)}>
                  {months ? (
                    <div className="be-tile be-calendar">
                      <Title className="be-title">{doc.jobs.title}</Title>
                      <Months months={months} />
                    </div>
                  ) : (
                    <Title className="be-title">{doc.jobs.title}</Title>
                  )}
                  <div className="be-list">
                    {doc.jobs.items.map((job, index) => (
                      <article key={index} className="be-tile be-job" data-job={String(index)}>
                        <Item className="be-role">{job.title}</Item>
                        <p className="be-place">
                          {place(job)}
                          {job.dates ? <span className="be-block">{job.dates}</span> : null}
                        </p>
                        {job.length ? (
                          <p className={`be-span be-j${index % 6}`}>{job.length}</p>
                        ) : null}
                        <Points points={job.points} className="be-points" />
                      </article>
                    ))}
                  </div>
                </section>
              </>
            );
          if (name === 'projects' && doc.projects)
            return (
              <>
                {first}
                <section className="be-projects" {...part(name, isPage)}>
                  <Title className="be-title be-over">{doc.projects.title}</Title>
                  <div className="be-row">
                    {doc.projects.items.map((job, index) => (
                      <article key={index} className="be-tile be-project" data-in="">
                        <Item className="be-role">{job.title}</Item>
                        {job.dates ? <p className="be-place">{job.dates}</p> : null}
                        <Points points={job.points} className="be-points" />
                        <Seen job={job} className="be-link" />
                      </article>
                    ))}
                  </div>
                </section>
              </>
            );
          if (name === 'skills' && doc.skills)
            return (
              <>
                {first}
                <section className="be-tile be-skillset" {...part(name, isPage)} data-in="">
                  <Title className="be-title">{doc.skills.title}</Title>
                  <ul className="be-skills">
                    {doc.skills.names.map((skill, index) => (
                      <li key={index}>{skill}</li>
                    ))}
                  </ul>
                </section>
              </>
            );
          if (name === 'studies' && doc.studies)
            return (
              <>
                {first}
                <section className="be-tile be-small" {...part(name, isPage)} data-in="">
                  <Title className="be-title">{doc.studies.title}</Title>
                  {doc.studies.items.map((study, index) => (
                    <div key={index} className="be-study">
                      <p className="be-role">{study.title}</p>
                      <p className="be-place">
                        {study.place}
                        {study.dates || study.marks ? (
                          <span className="be-block">
                            {[study.dates, study.marks].filter(Boolean).join(', ')}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  ))}
                </section>
              </>
            );
          return list ? (
            <>
              {first}
              <section className="be-tile be-small" {...part(name, isPage)} data-in="">
                <Title className="be-title">{list.title}</Title>
                <Lines list={list} className="be-lines" />
              </section>
            </>
          ) : null;
        })}
      </div>
      <footer className="be-foot">{foot}</footer>
    </div>
  );
}

const longestOf = (words: string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '');

/** A field of dots in the first tile, thinning out to where the words are. */
function Field() {
  return (
    <svg
      className="be-field"
      viewBox="0 0 640 560"
      preserveAspectRatio="xMaxYMin slice"
      aria-hidden="true"
    >
      {Array.from({ length: 20 * 17 }, (_, index) => {
        const [x, y] = [index % 20, Math.floor(index / 20)];
        const near = Math.max(0, 1 - Math.hypot(19 - x, y * 1.15) / 15);
        return near > 0.04 ? (
          <circle
            key={index}
            cx={x * 32 + 16}
            cy={y * 32 + 16}
            r={Number((1.2 + near * 9).toFixed(1))}
          />
        ) : null;
      })}
    </svg>
  );
}

interface Year {
  year: number;
  /** The job of each month, or null. */
  months: (number | null)[];
}
/** Which job each month belongs to, newest year first. Null when no job says when it was. */
export function monthsOf(jobs: WebJob[]): Year[] | null {
  const spans = jobs.flatMap((job, index) => {
    if (job.start === null) return [];
    const from = Math.round(job.start * 12);
    const last = Math.round((job.end ?? job.start) * 12);
    // Only years are given: the whole of the last year is meant.
    const isYears = job.length === null && !job.isNow;
    return [{ index, from, to: isYears ? last + 11 : last }];
  });
  if (spans.length === 0) return null;
  const first = Math.floor(Math.min(...spans.map((span) => span.from)) / 12);
  const end = Math.floor(Math.max(...spans.map((span) => span.to)) / 12);
  return Array.from({ length: Math.min(45, end - first + 1) }, (_, back) => {
    const year = end - back;
    return {
      year,
      months: Array.from({ length: 12 }, (_month, month) => {
        const at = year * 12 + month;
        return spans.find((span) => span.from <= at && at <= span.to)?.index ?? null;
      }),
    };
  });
}

function Months({ months }: { months: Year[] }) {
  const step = months.length > 16 ? 26 : 34;
  return (
    <svg
      className="be-months"
      viewBox={`0 0 ${62 + 12 * 34} ${months.length * step}`}
      aria-hidden="true"
    >
      {months.map(({ year, months: row }, at) => (
        <g key={year}>
          <text x="0" y={at * step + step / 2 + 5}>
            {year}
          </text>
          {row.map((job, month) => (
            <circle
              key={month}
              cx={62 + month * 34 + 17}
              cy={at * step + step / 2}
              r={step > 30 ? 12 : 10}
              className={job === null ? 'be-none' : `be-j${job % 6}`}
              data-job={job === null ? undefined : String(job)}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
