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
import type { WebDoc, WebJob } from './read';

/**
 * Cloth printed with wooden blocks: every letter of the name is a block, and the name is printed
 * row under row. The cloth stays at the side while the story goes by.
 */
export function Print({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  // Somebody at the start has their studies and skills to show, so those come first.
  const isStarting = (jobs?.items.length ?? 0) <= 1;
  const learnt = (
    <>
      {studies ? (
        <section key="studies" className="pr-part">
          <Title className="pr-title">{studies.title}</Title>
          {studies.items.map((study, index) => (
            <div key={index} className="pr-study">
              <Block letter={study.title} at={index} />
              <div>
                <p className="pr-strong">{study.title}</p>
                {study.place ? <p>{study.place}</p> : null}
                {study.dates || study.marks ? (
                  <p className="pr-dates">
                    {[study.dates, study.marks].filter(Boolean).join(', ')}
                  </p>
                ) : null}
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {skills ? (
        <section key="skills" className="pr-part">
          <Title className="pr-title">{skills.title}</Title>
          <ul className={`pr-skills ${skills.names.length > 24 ? 'is-many' : ''}`}>
            {skills.names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
  const done = [jobs, projects].map((part, at) =>
    part ? (
      <section key={at} className="pr-part">
        <Title className="pr-title">{part.title}</Title>
        {part.items.map((job, index) => (
          <Entry key={index} job={job} level={level} at={index} />
        ))}
      </section>
    ) : null,
  );
  return (
    <div className="pr-page">
      <header className="pr-side">
        <Cloth doc={doc} />
        <div className="pr-label">
          <Name className={`pr-name is-${doc.size}`}>{doc.name}</Name>
          {doc.headline ? <p className="pr-headline">{doc.headline}</p> : null}
          <Contact doc={doc} className="pr-contact" />
          <Download href={downloadHref} className="pr-button" />
        </div>
      </header>
      <div className="pr-story">
        {opening ? (
          <section className="pr-part pr-about">
            <Title className="pr-title">{opening.title}</Title>
            <p className={`pr-first ${opening.first.length > 150 ? 'is-long' : ''}`}>
              {opening.first}
            </p>
            {opening.rest.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </section>
        ) : null}
        {isStarting ? learnt : done}
        {isStarting ? done : learnt}
        {lists.map((list, index) => (
          <section key={index} className="pr-part">
            <Title className="pr-title">{list.title}</Title>
            <Lines list={list} className="pr-lines" />
          </section>
        ))}
        {foot}
      </div>
    </div>
  );
}

function Entry({ job, level, at }: { job: WebJob; level: 1 | 2; at: number }) {
  const { Item } = headings(level);
  return (
    <article className="pr-job">
      <Block letter={job.company ?? job.title} at={at} />
      <div>
        <Item className="pr-jobtitle">{job.title}</Item>
        {place(job) ? <p className="pr-place">{place(job)}</p> : null}
        {job.dates ? <p className="pr-dates">{job.dates}</p> : null}
        {job.lead ? (
          <div className="pr-lead">
            <strong className={`pr-big is-${figureSize(job.lead.figure)}`} aria-hidden="true">
              <Big figure={job.lead.figure} />
            </strong>
            <p>{job.lead.text}</p>
          </div>
        ) : null}
        <Points points={job.points} className="pr-points" />
      </div>
    </article>
  );
}

/** The shapes cut into the blocks, on a square of 40. */
const CUTS = [
  'M0 0h40A40 40 0 0 1 0 40z',
  'M20 0a20 20 0 0 1 0 40a20 20 0 0 1 0-40z',
  'M0 0A20 20 0 0 0 40 0zM0 20A20 20 0 0 0 40 20z',
  'M20 0L40 20L20 40L0 20z',
  'M0 40A40 40 0 0 1 40 0A40 40 0 0 1 0 40z',
  'M0 0L20 20L0 40zM40 0L20 20L40 40z',
  'M20 20A10 10 0 0 1 20 0A10 10 0 0 1 20 20A10 10 0 0 1 40 20A10 10 0 0 1 20 20A10 10 0 0 1 20 40A10 10 0 0 1 20 20A10 10 0 0 1 0 20A10 10 0 0 1 20 20z',
  'M0 0h20v20h-20zM20 20h20v20h-20z',
];

function blockFor(letter: string) {
  const code = letter.toLowerCase().codePointAt(0) ?? 0;
  return { cut: CUTS[(code * 5) % CUTS.length] as string, tone: (code * 3) % 4 };
}

function Block({ letter, at }: { letter: string; at: number }) {
  const { cut, tone } = blockFor(letter);
  return (
    <svg className={`pr-block pr-tone${(tone + at) % 4}`} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" />
      <path d={cut} />
    </svg>
  );
}

const COLUMNS = 6;
const ROWS = 9;
/** One place further along in each row, so that the name runs across the cloth on a slant. */
function Cloth({ doc }: { doc: WebDoc }) {
  const letters = [...doc.name].filter((letter) => /\p{L}/u.test(letter));
  const name = letters.length > 0 ? letters : ['o'];
  // A name as long as the row, or half of it, would print in stripes.
  const shift = name.length % COLUMNS === 0 ? 1 : 0;
  return (
    <svg
      className="pr-cloth"
      viewBox={`0 0 ${COLUMNS * 40} ${ROWS * 40}`}
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
    >
      {Array.from({ length: COLUMNS * ROWS }, (_, index) => {
        const row = Math.floor(index / COLUMNS);
        const { cut, tone } = blockFor(name[(index + row * shift) % name.length] as string);
        const turn = ((index + row) % 4) * 90;
        return (
          <g
            key={index}
            className={`pr-tone${(tone + index) % 4}`}
            transform={`translate(${(index % COLUMNS) * 40} ${row * 40})`}
          >
            <rect width="40.2" height="40.2" />
            <path d={cut} transform={turn ? `rotate(${turn} 20 20)` : undefined} />
          </g>
        );
      })}
    </svg>
  );
}
