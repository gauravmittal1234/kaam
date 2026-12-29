import {
  cityOf,
  Contact,
  Download,
  headings,
  inOrder,
  JobLines,
  Jump,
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
  When,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** Who they are stays in sight on the left; what they did goes by on the right. */
export function Profile({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const city = cityOf(doc);
  const parts = doc.order.filter((name) => name !== 'opening');

  const job = (item: WebJob) => (
    <article key={item.id} className="pr-job" data-holds="" {...part(item.id, isPage)}>
      <header>
        <Item>{item.title}</Item>
        {place(item) ? <p>{place(item)}</p> : null}
        <When job={item} />
      </header>
      <JobLines job={item} isPage={isPage} skills={skills} />
      <Seen job={item} />
      <Used job={item} skills={skills} isPage={isPage} />
    </article>
  );

  const opening = doc.opening ? (
    <section className="pr-opening" aria-label={doc.opening.title}>
      <Title className="wr-unseen">{doc.opening.title}</Title>
      <p>{doc.opening.first}</p>
      {doc.opening.rest.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
    </section>
  ) : null;
  const results =
    doc.results.length > 0 ? (
      <section className="pr-results" aria-label="Strongest results">
        {doc.results.map((result) => (
          <Result key={result.line.id} result={result} isPage={isPage} />
        ))}
      </section>
    ) : null;

  return (
    <div className="pr-page">
      <header className="pr-who">
        <div className="pr-stay">
          <Name className="pr-name">{doc.name}</Name>
          {doc.headline ? <p className="pr-headline">{doc.headline}</p> : null}
          <dl className="pr-facts">
            {doc.now ? (
              <div>
                <dt>Now</dt>
                <dd>
                  {doc.now.title}
                  {doc.now.company ? `, ${doc.now.company}` : null}
                </dd>
              </div>
            ) : null}
            {doc.worked ? (
              <div>
                <dt>Work</dt>
                <dd>{doc.worked}</dd>
              </div>
            ) : null}
            {city ? (
              <div>
                <dt>Based in</dt>
                <dd>{city}</dd>
              </div>
            ) : null}
            {doc.note ? (
              <div className="pr-note">
                <dt>Looking for</dt>
                <dd>{doc.note}</dd>
              </div>
            ) : null}
          </dl>
          <div className="pr-reach">
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
          <Contact doc={doc} />
          {parts.length > 1 ? (
            <nav className="pr-nav" data-spy="" aria-label="Parts of this page">
              {parts.map((name) => (
                <Jump key={name} to={name} isPage={isPage}>
                  {titleOf(doc, name)}
                </Jump>
              ))}
            </nav>
          ) : null}
        </div>
      </header>

      <div className="pr-main">
        {doc.order[0] === 'opening' ? opening : results}
        {doc.order[0] === 'opening' ? results : null}
        {inOrder(doc, (name) => {
          if (name === 'opening') return name === doc.order[0] ? null : opening;
          const list = listAt(doc, name);
          return (
            <section className={`pr-part pr-${list ? 'list' : name}`} {...part(name, isPage)}>
              <Title>{titleOf(doc, name)}</Title>
              {name === 'jobs' ? doc.jobs?.items.map(job) : null}
              {name === 'projects' ? doc.projects?.items.map(job) : null}
              {name === 'skills' && doc.skills ? (
                <Skills skills={doc.skills} isPage={isPage} />
              ) : null}
              {name === 'studies'
                ? doc.studies?.items.map((study) => (
                    <article key={study.id} className="pr-study">
                      <Study study={study} Item={Item} />
                      {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                    </article>
                  ))
                : null}
              {list ? <Lines list={list} /> : null}
            </section>
          );
        })}
        {foot}
      </div>
    </div>
  );
}
