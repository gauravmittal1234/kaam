import {
  cityOf,
  CompanyMark,
  Download,
  Drawn,
  Ending,
  Figure,
  headings,
  inOrder,
  JobLines,
  Jump,
  Lens,
  lineOf,
  Lines,
  listAt,
  OtherSkills,
  part,
  Person,
  place,
  placesOf,
  Project,
  Reach,
  Result,
  Seen,
  Study,
  titleOf,
  Ways,
  When,
  Words,
  type DesignProps,
} from './parts';
import { strongest, type WebJob } from './read';

const LARGE_JOBS = 2;

/**
 * An editorial page: the person and their one sentence on a field of colour, their results in a
 * band under it, then the work, going back in time. The year of each job stands large at the side
 * for as long as the job is read, and the person stays at the top of the page all the way down.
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

  /** The two newest jobs are told with their figures large; the ones before them are a row each. */
  const job = (item: WebJob, index: number) => {
    const isLarge = index < LARGE_JOBS;
    const best = isLarge ? strongest([item]).map(({ line }) => line) : [];
    const [from, ...to] = (item.dates ?? '').split(/\s+to\s+/);
    const year = /(?:19|20)\d\d/.exec(from ?? '')?.[0];
    return (
      <article
        key={item.id}
        className={`pr-job ${isLarge ? 'is-large' : 'is-row'}`}
        data-holds=""
        {...part(item.id, isPage)}
      >
        {/* The year stands at the side while its job is read, and the next one takes its place. */}
        <div className="pr-year">
          {year && isLarge ? <b aria-hidden="true">{year}</b> : null}
          {year && isLarge && to.length > 0 ? (
            <span aria-hidden="true">to {to.join(' to ')}</span>
          ) : null}
          <When job={item} />
        </div>
        <div className="pr-told">
          <header>
            <CompanyMark job={item} />
            <div>
              <Item>{item.title}</Item>
              {place(item) ? <p>{place(item)}</p> : null}
            </div>
          </header>
          {best.length > 0 ? (
            <ul className={`pr-best pr-best-${best.length}`}>
              {best.map((line) => (
                <li key={line.id} {...lineOf(line, isPage)}>
                  <Figure line={line} />
                  <Drawn line={line} />
                  <p>
                    <Words line={line} skills={skills} />
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          <JobLines job={item} isPage={isPage} skills={skills} hasCharts={false} without={best} />
          <Seen job={item} />
        </div>
      </article>
    );
  };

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

      {/* The figures alone: each is drawn where it was earned, in its own job. */}
      {doc.results.length > 0 ? (
        <section className={`pr-results pr-results-${doc.results.length}`} aria-label="Results">
          {doc.results.map((result) => (
            <Result key={result.line.id} result={result} isPage={isPage} hasChart={false} />
          ))}
        </section>
      ) : null}

      {/* The person stays: their face, the way through the page, and the way to write to them. */}
      {parts.length > 2 ? (
        <div className="pr-stay">
          <div>
            <Person doc={doc} className="pr-small" />
            <nav className="pr-index" data-spy="" aria-label="Parts of this page">
              {parts.map((name) => (
                <Jump key={name} to={name} isPage={isPage}>
                  {titleOf(doc, name)}
                </Jump>
              ))}
            </nav>
            <Reach doc={doc} />
          </div>
        </div>
      ) : null}

      <div className="pr-body">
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
                {name === 'jobs' ? doc.jobs?.items.map(job) : null}
                {name === 'projects' ? (
                  <div className="pr-cards">
                    {doc.projects?.items.map((item) => (
                      <Project
                        key={item.id}
                        job={item}
                        isPage={isPage}
                        skills={skills}
                        Item={Item}
                      />
                    ))}
                  </div>
                ) : null}
                {name === 'skills' && doc.skills ? (
                  <>
                    {skills.length > 0 ? (
                      <>
                        {/* What each mark stands for, once. After that the marks say where. */}
                        <ul className="pr-key" aria-hidden="true">
                          {placesOf(skills).map((item) => (
                            <li key={item.id}>
                              <CompanyMark job={item} />
                              {item.company ?? item.title}
                            </li>
                          ))}
                        </ul>
                        <ul className="wr-own pr-shown">
                          {skills.map((skill) => (
                            <li key={skill.key} data-shows={skill.key}>
                              <Lens skill={skill} isPage={isPage} />
                              <span className="wr-own-more">
                                {placesOf([skill]).map((item) => (
                                  <span key={item.id}>
                                    <CompanyMark job={item} />
                                    <span className="wr-said">{item.company ?? item.title}</span>
                                  </span>
                                ))}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                    <OtherSkills doc={doc} />
                  </>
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
