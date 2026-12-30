import {
  at,
  cityOf,
  CompanyMark,
  Download,
  Ending,
  headings,
  inOrder,
  JobLines,
  Jump,
  Lens,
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
  type DesignProps,
} from './parts';
import type { WebDoc, WebJob } from './read';

const [MOST_JOBS, MOST_SKILLS, MOST_COLUMNS] = [4, 9, 6];

/** The newest jobs, each with its place on one line of years. */
function lineOfYears(doc: WebDoc, today: number) {
  const all = doc.jobs?.items ?? [];
  const jobs = all.slice(0, MOST_JOBS);
  const ends = jobs.map(({ start, end }) =>
    start === null
      ? null
      : { start, end: Math.min(today, end === null ? start + 1 : end + 1 / 12) },
  );
  const known = ends.filter((end) => end !== null);
  const first = Math.floor(Math.min(today - 1, ...known.map(({ start }) => start)));
  const x = (year: number) => ((year - first) / (today - first)) * 100;
  return {
    rows: jobs.map((job, index) => {
      const end = ends[index];
      if (!end) return { job, from: null, wide: 0 };
      const from = Math.min(97, x(end.start));
      return { job, from, wide: Math.max(2, Math.min(100 - from, x(end.end) - x(end.start))) };
    }),
    rest: all.length - jobs.length,
  };
}

/** What stands on the board: skills their work shows come before those only on their list. */
function skillsOf(doc: WebDoc) {
  const all = doc.skills?.groups.flatMap(({ items }) => items) ?? [];
  const sorted = [...all.filter(({ skill }) => skill), ...all.filter(({ skill }) => !skill)];
  return { top: sorted.slice(0, MOST_SKILLS), rest: sorted.length - MOST_SKILLS };
}

/**
 * One board that says it all in a minute. Five minutes unfolds the same board: every tile leads to
 * its own part of the story under it. Without the script, and on paper, all of it is there.
 */
export function Brief({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const now = new Date();
  const years = lineOfYears(doc, now.getUTCFullYear() + (now.getUTCMonth() + 1) / 12);
  const { top, rest } = skillsOf(doc);
  const more = doc.opening
    ? [...(doc.statement?.from === 'opening' ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);
  // The columns of the board of skills: every place that one was used at, the newest first.
  const used = placesOf(skills)
    .sort((a, b) => (b.start ?? 0) - (a.start ?? 0))
    .slice(0, MOST_COLUMNS);
  const isReachable = doc.contact.some(({ kind }) => kind !== 'city');

  const job = (item: WebJob) => (
    <article key={item.id} className="br-job" data-holds="" {...part(item.id, isPage)}>
      <header>
        <CompanyMark job={item} />
        <div>
          <Item>{item.title}</Item>
          {place(item) ? <p>{place(item)}</p> : null}
          <When job={item} />
          <Seen job={item} />
        </div>
      </header>
      <JobLines job={item} isPage={isPage} skills={skills} drawn={doc.results} />
    </article>
  );

  return (
    <div className="br-page">
      <div className={`br-board${doc.results.length === 0 ? ' has-no-results' : ''}`}>
        <header className="br-first">
          <Person doc={doc} className="br-person" />
          <div className="br-who">
            <div className="br-names">
              <div>
                <Name className="br-name">{doc.name}</Name>
                {doc.headline && doc.statement?.from !== 'headline' ? (
                  <p className="br-headline">{doc.headline}</p>
                ) : null}
              </div>
              <div className="br-switch wr-live" role="group" aria-label="How long you have">
                <button type="button" data-read="one" aria-pressed="true">
                  One minute
                </button>
                <button type="button" data-read="five" aria-pressed="false">
                  Five minutes
                </button>
              </div>
            </div>
            {doc.statement ? (
              <p
                className={`br-statement${doc.statement.text.length > 110 ? ' is-long' : doc.statement.text.length < 60 ? ' is-short' : ''}`}
              >
                {doc.statement.text}
              </p>
            ) : null}
            {facts.length > 0 || doc.note ? (
              <p className="br-facts">
                {facts.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
                {doc.note ? <span>Looking for: {doc.note}</span> : null}
              </p>
            ) : null}
          </div>
          <div className="br-reach">
            {isReachable ? (
              <p>{doc.firstName ? `Talk to ${doc.firstName}` : 'Get in touch'}</p>
            ) : null}
            <Ways doc={doc} />
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
        </header>

        {doc.results.length > 0 ? (
          <section className={`br-results br-results-${doc.results.length}`} aria-label="Results">
            {doc.results.map((result) => (
              <Result key={result.line.id} result={result} isPage={isPage} />
            ))}
          </section>
        ) : null}

        {years.rows.length + top.length > 0 ? (
          <div className="br-last">
            {years.rows.length > 0 ? (
              <nav className="br-years" aria-label="Work by year">
                {years.rows.map(({ job: item, from, wide }) => (
                  <Jump key={item.id} to={item.id} isPage={isPage}>
                    <CompanyMark job={item} />
                    <span className="br-post">
                      <b>{item.title}</b>
                      <span>{item.company}</span>
                    </span>
                    <span className="br-track" aria-hidden="true">
                      {from === null ? null : (
                        <i
                          className={`${at(from, 'f')} ${at(wide, 'w')}${item.isNow ? ' is-now' : ''}`}
                        />
                      )}
                    </span>
                    <small>{item.dates}</small>
                  </Jump>
                ))}
                {years.rest > 0 ? (
                  <Jump to="jobs" isPage={isPage} className="br-rest">
                    {years.rest} earlier {years.rest === 1 ? 'job' : 'jobs'}
                  </Jump>
                ) : null}
              </nav>
            ) : null}
            {top.length > 0 ? (
              <div className="br-top">
                <ul>
                  {top.map(({ name, skill }) => (
                    <li key={name}>
                      {skill ? <Lens skill={skill} isPage={isPage} /> : <span>{name}</span>}
                    </li>
                  ))}
                </ul>
                {rest > 0 ? (
                  <Jump to="skills" isPage={isPage} className="br-rest">
                    {rest} more {rest === 1 ? 'skill' : 'skills'}
                  </Jump>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="br-story">
        {inOrder(doc, (name) => {
          if (name === 'opening' && more.length === 0) return null;
          const list = listAt(doc, name);
          return (
            <section className={`br-part br-${list ? 'list' : name}`} {...part(name, isPage)}>
              <Title className={name === 'opening' ? 'wr-unseen' : undefined}>
                {titleOf(doc, name)}
              </Title>
              {name === 'opening' ? more.map((text) => <p key={text}>{text}</p>) : null}
              {name === 'jobs' ? doc.jobs?.items.map(job) : null}
              {name === 'projects' ? (
                <div className="br-cells">
                  {doc.projects?.items.map((item) => (
                    <Project key={item.id} job={item} isPage={isPage} skills={skills} Item={Item} />
                  ))}
                </div>
              ) : null}
              {name === 'studies' ? (
                <div className="br-cells">
                  {doc.studies?.items.map((study) => (
                    <article key={study.id}>
                      <Study study={study} Item={Item} />
                      {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                    </article>
                  ))}
                </div>
              ) : null}
              {name === 'skills' && doc.skills ? (
                <div className="br-used">
                  {skills.length > 0 ? (
                    <>
                      <ul className={`br-heads br-cols-${used.length}`} aria-hidden="true">
                        {used.map((item) => (
                          <li key={item.id}>{item.company ?? item.title}</li>
                        ))}
                      </ul>
                      <ul className="wr-own">
                        {skills.map((skill) => (
                          <li
                            key={skill.key}
                            className={`br-cols-${used.length}`}
                            data-shows={skill.key}
                          >
                            <Lens skill={skill} isPage={isPage} />
                            {used.map((item) => {
                              const isUsed = placesOf([skill]).some(
                                ({ company, title }) =>
                                  (company ?? title) === (item.company ?? item.title),
                              );
                              return (
                                <span
                                  key={item.id}
                                  className={`wr-own-more br-cell${isUsed ? ' is-used' : ''}`}
                                >
                                  {isUsed ? (
                                    <>
                                      <CompanyMark job={item} />
                                      <span>{item.company ?? item.title}</span>
                                    </>
                                  ) : null}
                                </span>
                              );
                            })}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                  <OtherSkills doc={doc} />
                </div>
              ) : null}
              {list ? <Lines list={list} /> : null}
            </section>
          );
        })}
        <Ending doc={doc} downloadHref={downloadHref} Title={Title} isPage={isPage} foot={null} />
      </div>
      {foot}
    </div>
  );
}
