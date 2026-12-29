import {
  cityOf,
  Contact,
  Download,
  headings,
  inOrder,
  JobLines,
  Lines,
  listAt,
  part,
  place,
  Reach,
  Result,
  Seen,
  Skills,
  Study,
  titleOf,
  Used,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** One column of text. Dates stand in the left margin, and in the right one what a line shows. */
export function Document({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const facts = [
    doc.now ? [doc.now.title, doc.now.company].filter(Boolean).join(' at ') : null,
    doc.worked ? `${doc.worked} of work` : null,
    cityOf(doc),
  ].filter((fact) => fact !== null);

  const job = (item: WebJob) => (
    <article key={item.id} className="do-job" data-holds="" {...part(item.id, isPage)}>
      {item.dates ? (
        <p className="do-when">
          {item.dates}
          {item.length ? <small>{item.length}</small> : null}
        </p>
      ) : null}
      <header>
        <Item>{item.title}</Item>
        {place(item) ? <p>{place(item)}</p> : null}
      </header>
      <JobLines job={item} isPage={isPage} skills={skills} />
      <Seen job={item} />
      <Used job={item} skills={skills} isPage={isPage} />
    </article>
  );

  return (
    <div className="do-page">
      <header className="do-who">
        <Name className="do-name">{doc.name}</Name>
        {doc.headline ? <p className="do-headline">{doc.headline}</p> : null}
        {facts.length > 0 ? <p className="do-facts">{facts.join(', ')}</p> : null}
        {doc.note ? (
          <p className="do-note">
            <span>Looking for</span> {doc.note}
          </p>
        ) : null}
        <div className="do-reach">
          <Reach doc={doc} />
          <Download href={downloadHref} />
        </div>
        <Contact doc={doc} />
        {doc.results.length > 0 ? (
          <div className="do-results">
            {doc.results.map((result) => (
              <Result key={result.line.id} result={result} isPage={isPage} />
            ))}
          </div>
        ) : null}
      </header>
      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        return (
          <section className={`do-part do-${list ? 'list' : name}`} {...part(name, isPage)}>
            <Title>{titleOf(doc, name)}</Title>
            {name === 'opening' && doc.opening ? (
              <>
                <p>{[doc.opening.first, doc.opening.rest[0]].filter(Boolean).join(' ')}</p>
                {doc.opening.rest.slice(1).map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </>
            ) : null}
            {name === 'jobs' ? doc.jobs?.items.map(job) : null}
            {name === 'projects' ? doc.projects?.items.map(job) : null}
            {name === 'studies'
              ? doc.studies?.items.map((study) => (
                  <article key={study.id} className="do-job">
                    {study.dates ? <p className="do-when">{study.dates}</p> : null}
                    <header>
                      <Study study={study} Item={Item} />
                    </header>
                  </article>
                ))
              : null}
            {name === 'skills' && doc.skills ? (
              <Skills skills={doc.skills} isPage={isPage} hasLines={false} />
            ) : null}
            {list ? <Lines list={list} /> : null}
          </section>
        );
      })}
      {foot}
    </div>
  );
}
