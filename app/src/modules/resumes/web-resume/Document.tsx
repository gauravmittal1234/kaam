import {
  cityOf,
  CompanyMark,
  Download,
  Drawn,
  Ending,
  Figure,
  headings,
  inOrder,
  Jump,
  lineOf,
  Lines,
  listAt,
  part,
  Person,
  place,
  Reach,
  Seen,
  Skills,
  Study,
  titleOf,
  Ways,
  When,
  Words,
  type DesignProps,
} from './parts';
import { chartOf, shownOf, type WebJob, type WebLine } from './read';

/** Older jobs are a line each, and open into what was done there. */
const OPEN_JOBS = 3;

/** A change, a share or a sum earns a note. A plain count is read where it stands. */
const isNoted = (line: WebLine) =>
  line.figure !== null &&
  (chartOf(line) !== null || /[%₹$€£]|\b(?:crore|lakh|million|billion)/i.test(line.figure));

/**
 * A typeset page. Its margin is a band of colour that runs from the first line to the last: when
 * things were stands in it, and the figures stand as notes on the other side of the text.
 */
export function Document({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const shown = doc.results.map(({ line }) => line);
  const more = doc.opening
    ? [...(doc.statement?.from === 'opening' ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);

  const linesOf = (job: WebJob) => (
    <ul className="wr-lines dc-lines">
      {job.lines.map((line) => (
        <li key={line.id} {...lineOf(line, isPage)}>
          <p>
            <Words line={line} skills={skills} />
          </p>
          {isNoted(line) && !shown.includes(line) ? (
            <span className="dc-note" aria-hidden="true">
              <Figure line={line} />
              <Drawn line={line} />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );

  const job = (item: WebJob, isFolded: boolean, isWork: boolean) => (
    <article key={item.id} className="dc-row dc-job" data-holds="" {...part(item.id, isPage)}>
      <When job={item} className="dc-margin" />
      <div className="dc-text">
        <header>
          <div>
            <Item>{item.title}</Item>
            {place(item) ? <p>{place(item)}</p> : null}
            <Seen job={item} />
          </div>
          {isWork ? <CompanyMark job={item} /> : null}
        </header>
        {item.lines.length === 0 ? null : isFolded ? (
          <details>
            <summary>What I did there</summary>
            {linesOf(item)}
          </details>
        ) : (
          linesOf(item)
        )}
      </div>
    </article>
  );

  return (
    <div className="dc-page">
      <header className={`dc-row dc-first${doc.results.length === 0 ? ' has-no-results' : ''}`}>
        <div className="dc-margin">
          <Person doc={doc} className="dc-person" />
          <div className="dc-reach">
            <Ways doc={doc} />
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
        </div>
        <div className="dc-opening">
          <Name className="dc-name">{doc.name}</Name>
          {doc.headline && doc.statement?.from !== 'headline' ? (
            <p className="dc-headline">{doc.headline}</p>
          ) : null}
          <div className="dc-say">
            {doc.statement ? (
              <p
                className={`dc-statement${doc.statement.text.length > 110 ? ' is-long' : doc.statement.text.length < 60 ? ' is-short' : ''}`}
              >
                {doc.statement.text}
              </p>
            ) : null}
            {facts.length > 0 || doc.note ? (
              <p className="dc-facts">
                {facts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
                {doc.note ? <span>Looking for: {doc.note}</span> : null}
              </p>
            ) : null}
          </div>
          {doc.results.length > 0 ? (
            <ul className={`dc-results dc-results-${doc.results.length}`} aria-label="Results">
              {doc.results.map(({ line, job: { id, title, company } }) => (
                <li key={line.id}>
                  <Jump to={id} isPage={isPage}>
                    <Figure line={line} />
                    <span className="dc-words">{shownOf(line)?.words ?? line.text}</span>
                    <small>{company ?? title}</small>
                  </Jump>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      {inOrder(doc, (name) => {
        if (name === 'opening' && more.length === 0) return null;
        const list = listAt(doc, name);
        const jobs = name === 'jobs' || name === 'projects' ? doc[name]?.items : null;
        return (
          <section className={`dc-part dc-${list ? 'list' : name}`} {...part(name, isPage)}>
            <div className="dc-row dc-title">
              <Title className={name === 'opening' ? 'wr-unseen' : 'dc-margin'}>
                {titleOf(doc, name)}
              </Title>
              {name === 'opening' ? (
                <div className="dc-text">
                  {more.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
              ) : null}
              {name === 'skills' && doc.skills ? (
                <div className="dc-text">
                  <Skills skills={doc.skills} isPage={isPage} Item={Item} />
                </div>
              ) : null}
              {list ? <Lines list={list} className="dc-text" /> : null}
            </div>
            {jobs?.map((item, index) =>
              job(
                item,
                name === 'jobs' && index >= OPEN_JOBS && item.lines.length > 0,
                name === 'jobs',
              ),
            )}
            {name === 'studies'
              ? doc.studies?.items.map((study) => (
                  <article key={study.id} className="dc-row dc-study">
                    <p className="dc-margin wr-when">{study.dates}</p>
                    <div className="dc-text">
                      <Study study={study} Item={Item} />
                    </div>
                  </article>
                ))
              : null}
          </section>
        );
      })}
      <Ending doc={doc} downloadHref={downloadHref} Title={Title} isPage={isPage} foot={foot} />
    </div>
  );
}
