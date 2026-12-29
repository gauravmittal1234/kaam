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
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/**
 * The same page read in one minute or in five. It is written out in full, and the script folds it:
 * without it, and on paper, it is the full story.
 */
export function Brief({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const facts = [
    doc.now ? [doc.now.title, doc.now.company].filter(Boolean).join(' at ') : null,
    doc.worked ? `${doc.worked} of work`.replaceAll(' ', '\u00a0') : null,
    cityOf(doc),
  ].filter((fact) => fact !== null);

  const job = (item: WebJob) => {
    const line = (
      <>
        <Item>{item.title}</Item>
        {place(item) ? <span className="br-place">{place(item)}</span> : null}
        {item.dates ? <span className="wr-when">{item.dates}</span> : null}
      </>
    );
    return item.lines.length > 0 || item.link ? (
      <details key={item.id} className="br-job" data-holds="" open {...part(item.id, isPage)}>
        <summary>{line}</summary>
        <div className="br-did">
          <JobLines job={item} isPage={isPage} skills={skills} />
          <Seen job={item} />
        </div>
      </details>
    ) : (
      <div key={item.id} className="br-job" {...part(item.id, isPage)}>
        <div className="br-line">{line}</div>
      </div>
    );
  };

  return (
    <div className="br-page">
      <div className="br-switch wr-live" role="group" aria-label="How long you have">
        <button type="button" data-read="one" aria-pressed="true">
          One minute
        </button>
        <button type="button" data-read="five" aria-pressed="false">
          Five minutes
        </button>
      </div>
      <div className="br-sheet">
        <header className="br-who">
          <div>
            <Name className="br-name">{doc.name}</Name>
            {doc.headline ? <p className="br-headline">{doc.headline}</p> : null}
            {facts.length > 0 ? (
              <p className="br-facts">
                {facts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
              </p>
            ) : null}
            {doc.note ? (
              <p className="br-note">
                <span>Looking for</span> {doc.note}
              </p>
            ) : null}
          </div>
          <div className="br-reach">
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
        </header>

        {doc.results.length > 0 ? (
          <section className="br-row br-results">
            <Title>Results</Title>
            <div>
              {doc.results.map((result) => (
                <Result key={result.line.id} result={result} isPage={isPage} hasChart />
              ))}
            </div>
          </section>
        ) : null}

        {inOrder(doc, (name) => {
          const list = listAt(doc, name);
          return (
            <section
              className={`br-row br-${list ? 'list' : name}${list ? ' br-more' : ''}`}
              {...part(name, isPage)}
            >
              <Title>{titleOf(doc, name)}</Title>
              <div>
                {name === 'opening' && doc.opening ? (
                  <>
                    <p>{doc.opening.first}</p>
                    {doc.opening.rest.map((text, index) => (
                      <p key={index} className="br-more">
                        {text}
                      </p>
                    ))}
                  </>
                ) : null}
                {name === 'jobs' ? doc.jobs?.items.map(job) : null}
                {name === 'projects' ? doc.projects?.items.map(job) : null}
                {name === 'studies'
                  ? doc.studies?.items.map((study) => (
                      <article key={study.id} className="br-study">
                        <div>
                          <Study study={study} Item={Item} />
                        </div>
                        {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                      </article>
                    ))
                  : null}
                {name === 'skills' && doc.skills ? (
                  <Skills skills={doc.skills} isPage={isPage} />
                ) : null}
                {list ? <Lines list={list} /> : null}
              </div>
            </section>
          );
        })}
        {doc.contact.some((item) => item.kind !== 'city') ? (
          <section className="br-row br-contact">
            <Title>Contact</Title>
            <Contact doc={doc} />
          </section>
        ) : null}
        <p className="br-full wr-live">
          <button type="button" data-read="five">
            Read the full story
          </button>
        </p>
      </div>
      {foot}
    </div>
  );
}
