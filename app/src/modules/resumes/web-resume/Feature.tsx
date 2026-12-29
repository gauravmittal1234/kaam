import {
  Big,
  Contact,
  Copy,
  Download,
  figureSize,
  headings,
  inOrder,
  Jump,
  lettersOf,
  Line,
  Lines,
  listAt,
  mainContact,
  part,
  Seen,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** A long read in a magazine: a cover, then chapters with the figures in the margin. */
export function Feature({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const chapters = doc.order.flatMap((name) => {
    const title =
      name === 'opening' ? doc.opening?.title : (listAt(doc, name)?.title ?? partOf(doc, name));
    const items = name === 'jobs' ? (doc.jobs?.items ?? []) : [];
    return title ? [{ name, title, items }] : [];
  });
  return (
    <>
      <header className="fe-cover" data-track="">
        <span className="fe-letter" aria-hidden="true">
          {doc.words[0]?.slice(0, 1) ?? ''}
        </span>
        <div className="fe-top">
          <Contact doc={doc} className="fe-contact" />
          <Download href={downloadHref} className="fe-button" />
        </div>
        <div className="fe-title">
          <Name className={`fe-name is-${doc.size}`}>{doc.name}</Name>
          {doc.headline ? <p className="fe-headline">{doc.headline}</p> : null}
        </div>
        <div className="fe-under">
          {doc.now ? (
            <p className="fe-now">
              Now {doc.now.title}
              {doc.now.company ? ` at ${doc.now.company}` : ''}
            </p>
          ) : null}
          {doc.note ? <p className="fe-note">{doc.note}</p> : null}
        </div>
      </header>
      <div className="fe-sheet">
        <nav className="fe-rail" aria-label="On this page">
          <ol>
            {chapters.map(({ name, title, items }) => (
              <li key={name}>
                <Jump to={name} isPage={isPage}>
                  {title}
                </Jump>
                {items.length > 1 ? (
                  <ol>
                    {items.map((job, index) => (
                      <li key={index}>
                        <Jump to={`job-${index + 1}`} isPage={isPage}>
                          {job.company ?? job.title}
                        </Jump>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ol>
        </nav>
        <div className="fe-story">
          {inOrder(doc, (name) => {
            const list = listAt(doc, name);
            if (name === 'opening' && doc.opening)
              return (
                <section className="fe-opening" {...part(name, isPage)}>
                  <Title className="fe-hidden">{doc.opening.title}</Title>
                  <p className={`fe-first ${doc.opening.first.length > 150 ? 'is-long' : ''}`}>
                    {doc.opening.first}
                  </p>
                  {doc.opening.rest.map((text, index) => (
                    <p key={index} className="fe-body">
                      {text}
                    </p>
                  ))}
                </section>
              );
            if ((name === 'jobs' || name === 'projects') && doc[name])
              return (
                <section className={`fe-${name}`} {...part(name, isPage)}>
                  <Title className="fe-part">{doc[name].title}</Title>
                  {doc[name].items.map((job, index) => (
                    <article
                      key={index}
                      className="fe-chapter"
                      {...(name === 'jobs' ? part(`job-${index + 1}`, isPage) : {})}
                    >
                      <Chapter job={job} Item={Item} />
                    </article>
                  ))}
                </section>
              );
            if (name === 'skills' && doc.skills)
              return (
                <section {...part(name, isPage)}>
                  <Title className="fe-part">{doc.skills.title}</Title>
                  <ul className={`fe-skills ${doc.skills.names.length > 14 ? 'is-many' : ''}`}>
                    {doc.skills.names.map((skill, index) => (
                      <li key={index}>{skill}</li>
                    ))}
                  </ul>
                </section>
              );
            if (name === 'studies' && doc.studies)
              return (
                <section {...part(name, isPage)}>
                  <Title className="fe-part">{doc.studies.title}</Title>
                  {doc.studies.items.map((study, index) => (
                    <div key={index} className="fe-study" data-in="">
                      <p className="fe-strong">{study.title}</p>
                      {study.place ? <p>{study.place}</p> : null}
                      {study.dates || study.marks ? (
                        <p className="fe-when">
                          {[study.dates, study.marks].filter(Boolean).join(', ')}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </section>
              );
            return list ? (
              <section className={list.lines.length < 6 ? 'fe-short' : ''} {...part(name, isPage)}>
                <Title className="fe-part">{list.title}</Title>
                <Lines list={list} className="fe-lines" />
              </section>
            ) : null;
          })}
        </div>
      </div>
      <footer className="fe-close">
        <div className="wr-end">
          {reach ? (
            <>
              <p className="fe-ask">Get in touch</p>
              <p className={`fe-write ${lettersOf(reach.text)}`}>
                <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                  {reach.text}
                </a>
                {reach.kind === 'link' ? null : <Copy text={reach.text} className="fe-copy" />}
              </p>
            </>
          ) : (
            <Download href={downloadHref} className="fe-button" />
          )}
        </div>
        {foot}
      </footer>
    </>
  );
}

const partOf = (doc: DesignProps['doc'], name: string) =>
  name === 'jobs' || name === 'projects' || name === 'skills' || name === 'studies'
    ? doc[name]?.title
    : undefined;

function Chapter({ job, Item }: { job: WebJob; Item: 'h3' | 'h4' }) {
  return (
    <>
      <div className="fe-head">
        <Item className="fe-company">{job.title}</Item>
        {job.company || job.location ? (
          <p className="fe-role">{[job.company, job.location].filter(Boolean).join(', ')}</p>
        ) : null}
        {job.dates ? (
          <p className="fe-when">
            {job.dates}
            {job.length ? <span className="fe-length">{job.length}</span> : null}
          </p>
        ) : null}
        <Seen job={job} className="fe-link" />
      </div>
      {job.lead ? (
        <>
          <p
            className={`fe-margin is-${figureSize(job.lead.figure)}`}
            aria-hidden="true"
            data-in=""
            data-count=""
          >
            <Big figure={job.lead.figure} />
          </p>
          <p className="fe-lead">
            <Line text={job.lead.text} />
          </p>
        </>
      ) : null}
      {job.points.map((text, index) => (
        <p key={index} className="fe-body">
          <Line text={text} />
        </p>
      ))}
    </>
  );
}
