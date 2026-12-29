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
  Points,
  Seen,
  type DesignProps,
} from './parts';
import type { WebDoc, WebJob, WebStudy } from './read';

const TONES = 5;

/** The years on a dial along the foot of the screen. The page and the dial move each other. */
export function Timeline({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const eras = erasOf(doc);
  const jobs = doc.jobs?.items ?? [];
  const first = doc.order.find((name) => name === 'jobs' || name === 'studies');
  const from = Math.floor(Math.min(...eras.map((era) => era.start)));
  const to = Math.max(...eras.map((era) => era.end));
  const hasDial = eras.length > 1 && to - from >= 1;
  const toneOf = (index: number) => String(index % TONES);

  const run = (
    <div className={`ti-run ${hasDial ? 'has-dial' : ''}`}>
      {hasDial ? (
        <div className="ti-rail wr-live" aria-hidden="true">
          <div className="ti-stage">
            <span className="ti-year">{Math.floor(to)}</span>
          </div>
        </div>
      ) : null}
      <div className="ti-eras">
        {doc.jobs ? (
          <section {...part('jobs', isPage)}>
            <Title className="ti-kind">{doc.jobs.title}</Title>
            {jobs.map((job, index) => (
              <Era key={index} job={job} tone={toneOf(index)} Item={Item} />
            ))}
          </section>
        ) : null}
        {doc.studies ? (
          <section {...part('studies', isPage)}>
            <Title className="ti-kind">{doc.studies.title}</Title>
            {doc.studies.items.map((study, index) => (
              <Study key={index} study={study} tone={toneOf(jobs.length + index)} Item={Item} />
            ))}
          </section>
        ) : null}
      </div>
      {hasDial ? <Dial eras={eras} from={from} to={to} /> : null}
    </div>
  );

  return (
    <>
      <header className="ti-top">
        <div className="ti-bar">
          <Contact doc={doc} className="ti-contact" />
          <Download href={downloadHref} className="ti-button" />
        </div>
        <Name className={`ti-name ${lettersOf(doc.name)}`}>{doc.name}</Name>
        {doc.headline ? <p className="ti-headline">{doc.headline}</p> : null}
        {doc.note ? <p className="ti-note">{doc.note}</p> : null}
      </header>
      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        if (name === 'jobs' || name === 'studies') return name === first ? run : null;
        if (name === 'opening' && doc.opening)
          return (
            <section className="ti-opening" {...part(name, isPage)}>
              <Title className="ti-label">{doc.opening.title}</Title>
              <p className={`ti-first ${doc.opening.first.length > 150 ? 'is-long' : ''}`}>
                {doc.opening.first}
              </p>
              {doc.opening.rest.map((text, index) => (
                <p key={index} className="ti-more">
                  {text}
                </p>
              ))}
            </section>
          );
        if (name === 'projects' && doc.projects)
          return (
            <section className="ti-part" {...part(name, isPage)}>
              <Title className="ti-label">{doc.projects.title}</Title>
              <div className="ti-projects">
                {doc.projects.items.map((job, index) => (
                  <article key={index} data-in="">
                    <Item className="ti-project">{job.title}</Item>
                    {job.dates ? <p className="ti-when">{job.dates}</p> : null}
                    {job.lead ? (
                      <p>
                        <Line text={job.lead.text} />
                      </p>
                    ) : null}
                    <Points points={job.points} className="ti-plain" />
                    <Seen job={job} className="ti-link" />
                  </article>
                ))}
              </div>
            </section>
          );
        if (name === 'skills' && doc.skills)
          return (
            <section className="ti-part" {...part(name, isPage)}>
              <Title className="ti-label">{doc.skills.title}</Title>
              <ul className="ti-skills">
                {doc.skills.names.map((skill, index) => (
                  <li key={index}>{skill}</li>
                ))}
              </ul>
            </section>
          );
        return list ? (
          <section className="ti-part" {...part(name, isPage)}>
            <Title className="ti-label">{list.title}</Title>
            <Lines list={list} className="ti-lines" />
          </section>
        ) : null;
      })}
      <footer className="ti-end">
        {reach ? (
          <div className={`ti-write wr-end ${lettersOf(reach.text)}`}>
            <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
              {reach.text}
            </a>
            {reach.kind === 'link' ? null : <Copy text={reach.text} className="ti-copy" />}
          </div>
        ) : null}
        {foot}
      </footer>
    </>
  );
}

interface Span {
  label: string;
  start: number;
  end: number;
  isStudy: boolean;
}
/** Whatever says when it was. A course often names years alone. */
const erasOf = (doc: WebDoc): Span[] =>
  [
    ...doc.times.jobs.map((time) => ({ ...time, isStudy: false })),
    ...doc.times.studies.map((time) => ({ ...time, isStudy: true })),
  ].map(({ label, start, end, isStudy }) => ({ label, start, end: Math.max(end, start), isStudy }));

const when = (item: { start: number | null; end: number | null }, tone: string) =>
  item.start === null
    ? { 'data-tone': tone }
    : { 'data-tone': tone, 'data-start': item.start, 'data-end': item.end ?? item.start + 0.9 };

function Era({ job, tone, Item }: { job: WebJob; tone: string; Item: 'h3' | 'h4' }) {
  return (
    <article className="ti-era" {...when(job, tone)}>
      {job.start === null ? null : (
        <p className="ti-since" aria-hidden="true">
          {Math.floor(job.start)}
        </p>
      )}
      <Item className="ti-role">{job.title}</Item>
      {job.company || job.location ? (
        <p className="ti-place">{[job.company, job.location].filter(Boolean).join(', ')}</p>
      ) : null}
      {job.dates ? (
        <p className="ti-when">{[job.dates, job.length].filter(Boolean).join(', ')}</p>
      ) : null}
      {job.lead ? (
        <div className="ti-lead">
          <p className={`ti-big is-${figureSize(job.lead.figure)}`} aria-hidden="true" data-count="">
            <Big figure={job.lead.figure} />
          </p>
          <p>
            <Line text={job.lead.text} />
          </p>
        </div>
      ) : null}
      <Points points={job.points} className="ti-points" />
    </article>
  );
}

function Study({ study, tone, Item }: { study: WebStudy; tone: string; Item: 'h3' | 'h4' }) {
  return (
    <article className="ti-era ti-study" {...when(study, tone)}>
      {study.start === null ? null : (
        <p className="ti-since" aria-hidden="true">
          {Math.floor(study.start)}
        </p>
      )}
      <Item className="ti-role">{study.title}</Item>
      {study.place ? <p className="ti-place">{study.place}</p> : null}
      {study.dates || study.marks ? (
        <p className="ti-when">{[study.dates, study.marks].filter(Boolean).join(', ')}</p>
      ) : null}
    </article>
  );
}

function Dial({ eras, from, to }: { eras: Span[]; from: number; to: number }) {
  const whole = to - from;
  const at = (time: number) => `${(((time - from) / whole) * 100).toFixed(2)}%`;
  const years = Array.from({ length: Math.floor(to) - from + 1 }, (_, index) => from + index);
  const every = years.length > 24 ? 10 : years.length > 12 ? 5 : 2;
  return (
    <div className="ti-dial wr-live">
      <div className="ti-face">
        <svg aria-hidden="true">
          {eras.map((era, index) => (
            <rect
              key={index}
              className={era.isStudy ? 'is-study' : ''}
              x={at(era.start)}
              width={`${Math.max(0.6, ((era.end - era.start) / whole) * 100 - 0.25).toFixed(2)}%`}
              y="0"
              height="26"
              rx="3"
            />
          ))}
          {years.map((year) => (
            <line
              key={year}
              x1={at(year)}
              x2={at(year)}
              y1="34"
              y2={year % every === 0 ? 46 : 40}
            />
          ))}
          {years
            .filter((year) => year % every === 0 && year < to - whole * 0.03)
            .map((year) => (
              <text key={year} x={at(year)} y="62">
                {year}
              </text>
            ))}
        </svg>
        <span className="ti-hand" aria-hidden="true" />
        <input
          type="range"
          aria-label="Year"
          min={from}
          max={to}
          step={1 / 12}
          defaultValue={to}
        />
      </div>
    </div>
  );
}
