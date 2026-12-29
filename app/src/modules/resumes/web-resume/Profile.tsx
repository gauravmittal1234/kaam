import {
  cityOf,
  CompanyMark,
  Download,
  Ending,
  headings,
  inOrder,
  JobLines,
  Jump,
  Lines,
  listAt,
  part,
  Person,
  place,
  Reach,
  Result,
  Seen,
  Skills,
  Study,
  titleOf,
  Ways,
  When,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/**
 * An editorial page: the person and their one sentence on a field of colour, their results in a
 * band under it, then the work, which steps down in size as it goes back in time.
 */
export function Profile({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const isSaidInWords = doc.statement?.from === 'opening';
  const more = doc.opening
    ? [...(isSaidInWords ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);
  const parts = doc.order.filter((name) => name !== 'opening');

  const job = (item: WebJob, index: number, isWork: boolean) => (
    <article
      key={item.id}
      className={`pr-job pr-step-${isWork ? Math.min(3, index + 1) : 3}`}
      data-holds=""
      {...part(item.id, isPage)}
    >
      <header>
        {isWork ? <CompanyMark job={item} /> : null}
        <div>
          <Item>{item.title}</Item>
          {place(item) ? <p>{place(item)}</p> : null}
        </div>
        <When job={item} />
      </header>
      <JobLines job={item} isPage={isPage} skills={skills} drawn={doc.results} />
      <Seen job={item} />
    </article>
  );

  return (
    <div className={`pr-page${doc.results.length > 0 ? ' has-results' : ''}`}>
      <header className="pr-field">
        <div className="pr-in">
          <div className="pr-who">
            <Name className="pr-name">{doc.name}</Name>
            {doc.headline && doc.statement?.from !== 'headline' ? (
              <p className="pr-headline">{doc.headline}</p>
            ) : null}
          </div>
          {doc.statement ? (
            <p
              className={`pr-statement ${doc.statement.text.length > 110 ? 'is-long' : doc.statement.text.length > 60 ? 'is-mid' : 'is-short'}`}
            >
              {doc.statement.text}
            </p>
          ) : null}
          <div className="pr-reach">
            <Reach doc={doc} />
            <Download href={downloadHref} />
            <Ways doc={doc} />
          </div>
          {facts.length > 0 || doc.note ? (
            <p className="pr-facts">
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
              {doc.note ? <span className="pr-note">Looking for: {doc.note}</span> : null}
            </p>
          ) : null}
          <Person doc={doc} className="pr-person" />
        </div>
      </header>

      {doc.results.length > 0 ? (
        <section className={`pr-results pr-results-${doc.results.length}`} aria-label="Results">
          {doc.results.map((result) => (
            <Result key={result.line.id} result={result} isPage={isPage} />
          ))}
        </section>
      ) : null}

      <div className="pr-body">
        <nav className="pr-index" data-spy="" aria-label="Parts of this page">
          {parts.length > 2
            ? parts.map((name) => (
                <Jump key={name} to={name} isPage={isPage}>
                  {titleOf(doc, name)}
                </Jump>
              ))
            : null}
        </nav>
        <div className="pr-main">
          {inOrder(doc, (name) => {
            if (name === 'opening' && more.length === 0) return null;
            const list = listAt(doc, name);
            return (
              <section className={`pr-part pr-${list ? 'list' : name}`} {...part(name, isPage)}>
                <Title className={name === 'opening' ? 'wr-unseen' : undefined}>
                  {titleOf(doc, name)}
                </Title>
                {name === 'opening' ? more.map((text) => <p key={text}>{text}</p>) : null}
                {name === 'jobs'
                  ? doc.jobs?.items.map((item, index) => job(item, index, true))
                  : null}
                {name === 'projects' ? (
                  <div className="pr-cards">
                    {doc.projects?.items.map((item, index) => job(item, index, false))}
                  </div>
                ) : null}
                {name === 'skills' && doc.skills ? (
                  <Skills skills={doc.skills} isPage={isPage} Item={Item} />
                ) : null}
                {name === 'studies'
                  ? doc.studies?.items.map((study) => (
                      <article key={study.id} className="pr-study">
                        <div>
                          <Study study={study} Item={Item} />
                        </div>
                        {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                      </article>
                    ))
                  : null}
                {list ? <Lines list={list} /> : null}
              </section>
            );
          })}
        </div>
      </div>
      <Ending doc={doc} downloadHref={downloadHref} Title={Title} isPage={isPage} foot={foot} />
    </div>
  );
}
