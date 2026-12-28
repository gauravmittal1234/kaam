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

/** A newspaper: the name is the masthead, the summary the lead story, the jobs its articles. */
export function Frontpage({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, figures, jobs, projects, studies, skills, lists } = doc;
  return (
    <div className="fp-page">
      <header className="fp-head">
        <div className="fp-ears">
          <Contact doc={doc} className="fp-contact" />
          <Download href={downloadHref} className="fp-button" />
        </div>
        <Name className={`fp-name is-${doc.size}`}>{doc.name}</Name>
        {doc.headline ? <p className="fp-headline">{doc.headline}</p> : null}
      </header>
      {opening || figures.length > 0 ? (
        <div className={`fp-lead ${opening ? '' : 'no-story'} ${figures.length ? '' : 'no-side'}`}>
          {opening ? (
            <section className={`fp-story ${opening.rest.length > 0 ? 'has-rest' : ''}`}>
              <Title className="fp-kicker">{opening.title}</Title>
              <p className={`fp-first ${opening.first.length > 170 ? 'is-long' : ''}`}>
                {opening.first}
              </p>
              {opening.rest.length > 0 ? (
                <div className={`fp-rest ${(opening.rest[0] ?? '').length > 110 ? 'has-cap' : ''}`}>
                  {opening.rest.map((text, index) => (
                    <p key={index}>{text}</p>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
          {figures.length > 0 ? (
            <section className="fp-side">
              <Title className="fp-kicker">In figures</Title>
              <ul>
                {figures.map((item, index) => (
                  <li key={index}>
                    <strong className={`fp-big is-${figureSize(item.figure)}`} aria-hidden="true">
                      <Big figure={item.figure} />
                    </strong>
                    <p>
                      {item.text} {item.from ? <span className="wr-from">{item.from}</span> : null}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}
      {[jobs, projects].map((part, index) =>
        part ? (
          <section key={index} className="fp-section">
            <Title className="fp-title">
              <span>{part.title}</span>
            </Title>
            <div className="fp-articles" data-count={Math.min(part.items.length, 4)}>
              {part.items.map((job, at) => (
                <Article key={at} job={job} level={level} isFirst={at === 0 && index === 0} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {studies || skills || lists.length > 0 ? (
        <div className="fp-back">
          {studies ? (
            <section className="fp-box">
              <Title className="fp-boxtitle">{studies.title}</Title>
              {studies.items.map((study, index) => (
                <div key={index} className="fp-notice">
                  <p>
                    <b>{study.title}</b>
                  </p>
                  {study.place ? <p>{study.place}</p> : null}
                  {study.dates || study.marks ? (
                    <p className="fp-small">
                      {[study.dates, study.marks].filter(Boolean).join(', ')}
                    </p>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}
          {skills ? (
            <section className={`fp-box ${skills.names.length > 16 ? 'is-wide' : ''}`}>
              <Title className="fp-boxtitle">{skills.title}</Title>
              <ul className="fp-skills">
                {skills.names.map((name, index) => (
                  <li key={index}>{name}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {lists.map((list, index) => (
            <section key={index} className="fp-box">
              <Title className="fp-boxtitle">{list.title}</Title>
              <Lines list={list} className="fp-lines" />
            </section>
          ))}
        </div>
      ) : null}
      {foot}
    </div>
  );
}

function Article({ job, level, isFirst }: { job: WebJob; level: 1 | 2; isFirst: boolean }) {
  const { Item } = headings(level);
  return (
    <article className={`fp-article ${isFirst ? 'is-first' : ''}`}>
      {job.dates ? <p className="fp-dates">{job.dates}</p> : null}
      <Item className="fp-job">{job.title}</Item>
      {place(job) ? <p className="fp-place">{place(job)}</p> : null}
      <Points points={job.points} className="fp-points" />
    </article>
  );
}
