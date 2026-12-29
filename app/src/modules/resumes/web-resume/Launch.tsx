import {
  Big,
  Contact,
  Copy,
  Download,
  figureSize,
  headings,
  inOrder,
  lettersOf,
  Lines,
  listAt,
  mainContact,
  part,
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';

/** A keynote: night, then the results one at a time while the sun comes up, then the day. */
export function Launch({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const stage =
    doc.figures.length > 0 ? (
      <div className={`la-stage is-${doc.figures.length}`}>
        <div className="la-view">
          <span className="la-sun" aria-hidden="true" />
          {doc.figures.map((item, index) => (
            <div key={index} className="la-panel">
              <strong className={`la-big is-${figureSize(item.figure)}`} aria-hidden="true">
                <Big figure={item.figure} />
              </strong>
              <p>
                {item.text}
                {item.from ? <span className="wr-from"> {item.from}</span> : null}
              </p>
            </div>
          ))}
        </div>
      </div>
    ) : null;
  return (
    <>
      <header className="la-hero">
        <span className="la-sun" aria-hidden="true" />
        <div className="la-bar">
          <Contact doc={doc} className="la-contact" />
          <Download href={downloadHref} className="la-button" />
        </div>
        <div className="la-title">
          <Name className={`la-name is-${doc.size}`}>{doc.name}</Name>
          {doc.headline ? <p className="la-headline">{doc.headline}</p> : null}
          {doc.note ? <p className="la-note">{doc.note}</p> : null}
        </div>
      </header>
      <div className="la-night">
        {inOrder(doc, (name) => {
          const list = listAt(doc, name);
          if (name === 'opening' && doc.opening)
            return (
              <section className="la-opening" {...part(name, isPage)}>
                <Title className="la-kind">{doc.opening.title}</Title>
                <p className={`la-first ${doc.opening.first.length > 130 ? 'is-long' : ''}`}>
                  {doc.opening.first.split(' ').map((word, index) => (
                    <span key={index}>
                      <span className="la-w">{word}</span>{' '}
                    </span>
                  ))}
                </p>
                {doc.opening.rest.map((text, index) => (
                  <p key={index} className="la-more">
                    {text}
                  </p>
                ))}
              </section>
            );
          if ((name === 'jobs' || name === 'projects') && doc[name])
            return (
              <>
                {name === 'jobs' ? stage : null}
                <section className={`la-part la-${name}`} {...part(name, isPage)}>
                  <Title className="la-kind">{doc[name].title}</Title>
                  {doc[name].items.map((job, index) => (
                    <article key={index} className="la-job">
                      <div className="la-head">
                        <Item className="la-role">{job.title}</Item>
                        {place(job) ? <p className="la-place">{place(job)}</p> : null}
                        {job.dates ? <p className="la-dates">{job.dates}</p> : null}
                        <Seen job={job} className="la-link" />
                      </div>
                      <Points points={job.points} className="la-points" />
                    </article>
                  ))}
                </section>
              </>
            );
          if (name === 'skills' && doc.skills)
            return (
              <section className="la-part" {...part(name, isPage)}>
                <Title className="la-kind">{doc.skills.title}</Title>
                <ul className={`la-skills ${doc.skills.names.length > 12 ? 'is-many' : ''}`}>
                  {doc.skills.names.map((skill, index) => (
                    <li key={index}>{skill}</li>
                  ))}
                </ul>
              </section>
            );
          if (name === 'studies' && doc.studies)
            return (
              <section className="la-part" {...part(name, isPage)}>
                <Title className="la-kind">{doc.studies.title}</Title>
                {doc.studies.items.map((study, index) => (
                  <div key={index} className="la-study">
                    <p className="la-strong">{study.title}</p>
                    <div>
                      {study.place ? <p>{study.place}</p> : null}
                      {study.dates || study.marks ? (
                        <p className="la-dates">
                          {[study.dates, study.marks].filter(Boolean).join(', ')}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </section>
            );
          return list ? (
            <section className="la-part la-small" {...part(name, isPage)}>
              <Title className="la-kind">{list.title}</Title>
              <Lines list={list} className="la-lines" />
            </section>
          ) : null;
        })}
      </div>
      <footer className="la-day">
        <span className="la-sun" aria-hidden="true" />
        <div className="la-last wr-end">
          {reach ? (
            <p className={`la-write ${lettersOf(reach.text)}`}>
              <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                {reach.text}
              </a>
            </p>
          ) : null}
          <div className="la-acts">
            <Download href={downloadHref} className="la-button" />
            {reach && reach.kind !== 'link' ? <Copy text={reach.text} className="la-copy" /> : null}
          </div>
        </div>
        {foot}
      </footer>
    </>
  );
}
