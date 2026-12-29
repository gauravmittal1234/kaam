import { cutout, wall } from './cutouts';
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
import { seedOf } from './read';

/** Paper: a wall of cut-outs made from their name, then a sheet of colour for each job. */
export function Studio({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const seed = seedOf(doc.name);
  return (
    <>
      <header className="st-top">
        <div className="st-hello">
          <Contact doc={doc} className="st-contact" />
          <div className="st-who">
            <Name className={`st-name ${lettersOf(longestOf(doc.words))}`}>{doc.name}</Name>
            {doc.headline ? <p className="st-headline">{doc.headline}</p> : null}
            {doc.note ? <p className="st-note">{doc.note}</p> : null}
          </div>
          <Download href={downloadHref} className="st-button" />
        </div>
        <svg
          className="st-art"
          viewBox="0 0 800 900"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {wall(seed, [0.56, 0.44], 800, 900).map((piece, index) => (
            <g key={index} className="st-piece">
              <path className={`st-c${piece.ground}`} d={piece.sheet} />
              <g transform={`translate(${piece.x} ${piece.y}) scale(${piece.size})`}>
                <g className={`st-shape st-deep${index % 3}`}>
                  <path
                    className={`st-c${piece.colour}`}
                    d={piece.path}
                    transform={`rotate(${piece.turn})`}
                  />
                </g>
              </g>
            </g>
          ))}
        </svg>
      </header>
      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        if (name === 'opening' && doc.opening)
          return (
            <section className="st-opening" {...part(name, isPage)}>
              <Title className="st-label">{doc.opening.title}</Title>
              <p className={`st-first ${doc.opening.first.length > 150 ? 'is-long' : ''}`}>
                {doc.opening.first}
              </p>
              {doc.opening.rest.map((text, index) => (
                <p key={index} className="st-more">
                  {text}
                </p>
              ))}
            </section>
          );
        if (name === 'jobs' && doc.jobs)
          return (
            <section className="st-jobs" {...part(name, isPage)}>
              <Title className="st-label st-over">{doc.jobs.title}</Title>
              {doc.jobs.items.map((job, index) => (
                <article key={index} className={`st-sheet st-s${index % 4}`}>
                  <div className="st-head">
                    <Item className="st-role">{job.title}</Item>
                    {place(job) ? <p className="st-place">{place(job)}</p> : null}
                    {job.dates ? <p>{job.dates}</p> : null}
                  </div>
                  <div className="st-work">
                    {job.lead ? (
                      <>
                        <p
                          className={`st-big is-${figureSize(job.lead.figure)}`}
                          aria-hidden="true"
                          data-count=""
                        >
                          <Big figure={job.lead.figure} />
                        </p>
                        <p className="st-lead">
                          <Line text={job.lead.text} />
                        </p>
                      </>
                    ) : null}
                    <Points points={job.points} className="st-points" />
                  </div>
                  <svg className="st-cut" viewBox="-110 -110 220 220" aria-hidden="true">
                    <path
                      d={cutout(seedOf(`${job.company ?? ''}${job.title}${index}`), index * 3 + 1)}
                    />
                  </svg>
                </article>
              ))}
            </section>
          );
        if (name === 'projects' && doc.projects)
          return (
            <section className="st-part" {...part(name, isPage)}>
              <Title className="st-label">{doc.projects.title}</Title>
              <div className="st-projects">
                {doc.projects.items.map((job, index) => (
                  <article key={index} data-in="">
                    <svg viewBox="0 0 300 220" aria-hidden="true">
                      <path className={`st-c${(index * 2 + 1) % 6}`} d="M0 0H300V220H0Z" />
                      <path
                        className={`st-c${(index * 2 + 4) % 6}`}
                        transform={`translate(150 112) rotate(${(index % 3) * 24 - 20})`}
                        d={cutout(seedOf(job.title), index * 2)}
                      />
                    </svg>
                    <Item className="st-project">{job.title}</Item>
                    {job.dates ? <p className="st-soft">{job.dates}</p> : null}
                    {job.lead ? (
                      <p>
                        <Line text={job.lead.text} />
                      </p>
                    ) : null}
                    <Points points={job.points} className="st-plain" />
                    <Seen job={job} className="st-link" />
                  </article>
                ))}
              </div>
            </section>
          );
        if (name === 'skills' && doc.skills)
          return (
            <section className="st-part" {...part(name, isPage)}>
              <Title className="st-label">{doc.skills.title}</Title>
              <ul className={`st-skills ${doc.skills.names.length > 14 ? 'is-many' : ''}`}>
                {doc.skills.names.map((skill, index) => (
                  <li key={index}>{skill}</li>
                ))}
              </ul>
            </section>
          );
        if (name === 'studies' && doc.studies)
          return (
            <section className="st-part" {...part(name, isPage)}>
              <Title className="st-label">{doc.studies.title}</Title>
              <div className="st-studies">
                {doc.studies.items.map((study, index) => (
                  <div key={index}>
                    <p className="st-strong">{study.title}</p>
                    {study.place ? <p>{study.place}</p> : null}
                    {study.dates || study.marks ? (
                      <p className="st-soft">
                        {[study.dates, study.marks].filter(Boolean).join(', ')}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          );
        return list ? (
          <section className="st-part" {...part(name, isPage)}>
            <Title className="st-label">{list.title}</Title>
            <Lines list={list} className="st-lines" />
          </section>
        ) : null;
      })}
      <footer className="st-end">
        <svg
          className="st-frieze"
          viewBox="0 0 1600 260"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          {Array.from({ length: 8 }, (_, index) => (
            <g key={index}>
              <path
                className={`st-c${(index + (seed % 6)) % 6}`}
                d={`M${index * 200} 0h201v260h-201z`}
              />
              <path
                className={`st-c${(index + (seed % 6) + 2) % 6}`}
                transform={`translate(${index * 200 + 100} 132) rotate(${((index * 37) % 50) - 25}) scale(1.02)`}
                d={cutout(seed + index * 977, index + (seed % 7))}
              />
            </g>
          ))}
        </svg>
        <div className="st-close">
          {reach ? (
            <div className={`st-write wr-end ${lettersOf(reach.text)}`}>
              <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                {reach.text}
              </a>
              {reach.kind === 'link' ? null : <Copy text={reach.text} className="st-copy" />}
            </div>
          ) : null}
          {foot}
        </div>
      </footer>
    </>
  );
}

const longestOf = (words: string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '');
