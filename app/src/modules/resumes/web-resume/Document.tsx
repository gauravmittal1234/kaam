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
  Lens,
  lineOf,
  Lines,
  listAt,
  part,
  Person,
  place,
  placesOf,
  Project,
  Reach,
  Seen,
  Study,
  titleOf,
  Ways,
  When,
  Words,
  type DesignProps,
} from './parts';
import { chartOf, shownOf, type WebJob, type WebLine, type WebSkill } from './read';

/** Older jobs are a line each, and open into what was done there. */
const OPEN_JOBS = 3;

/** A change, a share or a sum earns a note. A plain count is read where it stands. */
const isNoted = (line: WebLine) =>
  line.figure !== null &&
  (chartOf(line) !== null || /[%₹$€£]|\b(?:crore|lakh|million|billion)/i.test(line.figure));

/** Where a skill was used, as an index says it: "Nimbus Pay 2022, Kite 2019". */
const whereOf = (skill: WebSkill) =>
  placesOf([skill])
    .map((job) =>
      [job.company ?? job.title, job.start === null ? null : Math.floor(job.start)]
        .filter((word) => word !== null)
        .join(' '),
    )
    .join(', ');

/**
 * A page set like a book. Its margin is a band of colour that runs from the first line to the last:
 * when things were stands in it, and so do the figures, each beside the line it is from.
 */
export function Document({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  // The strongest result has a page of its own, and the others stand under the opening.
  const [best, ...others] = doc.results.length > 1 ? doc.results : [];
  const results = best ? others : doc.results;
  const more = doc.opening
    ? [...(doc.statement?.from === 'opening' ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);

  /** The figure of a line is set in the margin beside it, as the notes of a book are. */
  const linesOf = (job: WebJob) => (
    <ul className="wr-lines dc-lines">
      {job.lines.map((line) =>
        line === best?.line ? null : (
          <li key={line.id} {...lineOf(line, isPage)}>
            {isNoted(line) ? (
              <span className="dc-note" aria-hidden="true">
                <Figure line={line} />
                <Drawn line={line} />
              </span>
            ) : null}
            <p>
              <Words line={line} skills={skills} />
            </p>
          </li>
        ),
      )}
      {best?.job === job ? (
        <li className="dc-told">
          <p>
            <Jump to="best" isPage={isPage}>
              {best.line.figure}, on a page of its own
            </Jump>
          </p>
        </li>
      ) : null}
    </ul>
  );

  const job = (item: WebJob, isFolded: boolean) => (
    <article key={item.id} className="dc-row dc-job" data-holds="" {...part(item.id, isPage)}>
      <When job={item} className="dc-margin" />
      <div className="dc-text">
        <header>
          <div>
            <Item>{item.title}</Item>
            {place(item) ? <p>{place(item)}</p> : null}
            <Seen job={item} />
          </div>
          <CompanyMark job={item} />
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
          {results.length > 0 ? (
            <ul className={`dc-results dc-results-${results.length}`} aria-label="Results">
              {results.map(({ line, job: { id, title, company } }) => (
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

      {best ? (
        <section className="dc-best" aria-label="The strongest result" {...part('best', isPage)}>
          <div {...lineOf(best.line, isPage)}>
            <Figure line={best.line} />
            <Drawn line={best.line} />
            <p>
              <Words line={best.line} skills={skills} />
            </p>
            <Jump to={best.job.id} isPage={isPage} className="dc-from">
              <CompanyMark job={best.job} />
              <span>
                {best.job.title}
                {best.job.company ? <small>{best.job.company}</small> : null}
              </span>
            </Jump>
          </div>
        </section>
      ) : null}

      {inOrder(doc, (name) => {
        if (name === 'opening' && more.length === 0) return null;
        const list = listAt(doc, name);
        return (
          <section className={`dc-part dc-${list ? 'list' : name}`} {...part(name, isPage)}>
            <div className="dc-row dc-title">
              {name === 'opening' ? null : list ? (
                <Title className="dc-margin">{titleOf(doc, name)}</Title>
              ) : null}
              {list ? (
                <Lines list={list} className="dc-text" />
              ) : (
                <div className="dc-text">
                  <Title className={name === 'opening' ? 'wr-unseen' : 'dc-chapter'}>
                    {titleOf(doc, name)}
                  </Title>
                  {name === 'opening' ? more.map((text) => <p key={text}>{text}</p>) : null}
                  {name === 'skills' && doc.skills ? (
                    <div className="dc-index">
                      {doc.skills.groups.map((group, index) => (
                        <div key={index}>
                          {group.title ? <Item>{group.title}</Item> : null}
                          <ul className="wr-own">
                            {group.items.map(({ name: word, skill }) => (
                              <li key={word} data-shows={skill?.key}>
                                {skill ? (
                                  <Lens skill={skill} isPage={isPage} />
                                ) : (
                                  <span>{word}</span>
                                )}
                                {skill ? (
                                  <span className="wr-own-more">{whereOf(skill)}</span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            {name === 'jobs'
              ? doc.jobs?.items.map((item, index) =>
                  job(item, index >= OPEN_JOBS && item.lines.length > 0),
                )
              : null}
            {name === 'projects'
              ? doc.projects?.items.map((item) => (
                  <Project
                    key={item.id}
                    job={item}
                    isPage={isPage}
                    skills={skills}
                    Item={Item}
                    without={best ? [best.line] : []}
                  />
                ))
              : null}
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
