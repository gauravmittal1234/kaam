import {
  Change,
  cityOf,
  Contact,
  Download,
  headings,
  inOrder,
  JobLines,
  Jump,
  Lens,
  Lines,
  listAt,
  part,
  place,
  Reach,
  Seen,
  Skills,
  Study,
  titleOf,
  When,
  Words,
  type DesignProps,
} from './parts';
import { halvesOf, strongest, type WebDoc, type WebResult } from './read';

const MOST_CASES = 5;

/**
 * The rows after the stories the person told: their strongest lines. A line whose figure is in a
 * story is not said again. Without a figure there are none, and the page begins with the work.
 */
function casesOf(doc: WebDoc): WebResult[] {
  const jobs = [...(doc.jobs?.items ?? []), ...(doc.projects?.items ?? [])];
  const told = doc.stories.map((story) => `${story.title} ${story.problem} ${story.result}`).join();
  const best = strongest(jobs).filter(({ line }) => !told.includes(line.figure ?? ''));
  return best.slice(0, Math.max(0, MOST_CASES - doc.stories.length));
}

/** The results first, each as a row that opens into how it was done. The jobs stand under them. */
export function Cases({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const cases = casesOf(doc);

  const facts = [
    ['Now', doc.now ? [doc.now.title, doc.now.company].filter(Boolean).join(', ') : null],
    ['Work', doc.worked],
    ['Based in', cityOf(doc)],
    ['Looking for', doc.note],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  const sideOf = ({ job, line }: WebResult) => {
    const own = skills.filter((skill) => line.shows.includes(skill.key));
    return (
      <div className="cs-where">
        <h4>Where</h4>
        <p>
          <Jump to={job.id} isPage={isPage}>
            {job.title}
          </Jump>
          {job.company ? `, ${job.company}` : null}
        </p>
        <When job={job} />
        {own.length > 0 ? (
          <p className="wr-used">
            {own.map((skill) => (
              <Lens key={skill.key} skill={skill} isPage={isPage} />
            ))}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="cs-page">
      <header className="cs-who">
        <div>
          <Name className="cs-name">{doc.name}</Name>
          {doc.headline ? <p className="cs-headline">{doc.headline}</p> : null}
          {facts.length > 0 ? (
            <dl className="cs-facts">
              {facts.map(([label, text]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <div className="cs-reach">
          <p>
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </p>
          <Contact doc={doc} />
        </div>
      </header>

      {cases.length + doc.stories.length > 0 ? (
        <section className="cs-cases" {...part('results', isPage)}>
          <Title>Results, one by one</Title>
          {doc.stories.map((story, index) => (
            <details key={index} open={index === 0}>
              <summary>
                <span className="cs-what">{story.title}</span>
              </summary>
              <div className="cs-how">
                {(
                  [
                    ['The problem', story.problem],
                    ['What I did', story.action],
                    ['What came of it', story.result],
                  ] as const
                ).map(([label, text]) =>
                  text ? (
                    <div key={label}>
                      <h4>{label}</h4>
                      <p>{text}</p>
                    </div>
                  ) : null,
                )}
              </div>
            </details>
          ))}
          {cases.map((result, index) => {
            const { job, line } = result;
            const halves = halvesOf(line);
            const rest = job.lines.filter((other) => other !== line).slice(0, 2);
            return (
              <details key={line.id} open={index + doc.stories.length === 0}>
                <summary>
                  <span className="cs-what">
                    <Words text={halves?.came} line={line} />
                  </span>
                  <Change line={line} />
                </summary>
                <div className="cs-how">
                  {halves ? (
                    <div>
                      <h4>
                        {/^(?:by|with|through|after)\s/.test(halves.did) ? 'How' : 'What I did'}
                      </h4>
                      <p className="cs-did">
                        <Words text={halves.did} line={line} />
                      </p>
                    </div>
                  ) : null}
                  {rest.length > 0 ? (
                    <div>
                      <h4>Also in this job</h4>
                      {rest.map((other) => (
                        <p key={other.id}>{other.text}</p>
                      ))}
                    </div>
                  ) : null}
                  {sideOf(result)}
                </div>
              </details>
            );
          })}
        </section>
      ) : null}

      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        const jobs = name === 'jobs' || name === 'projects' ? doc[name] : null;
        return (
          <section className={`cs-part cs-${list ? 'list' : name}`} {...part(name, isPage)}>
            <Title>{titleOf(doc, name)}</Title>
            {name === 'opening' && doc.opening ? (
              <div>
                <p>{doc.opening.first}</p>
                {doc.opening.rest.map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>
            ) : null}
            {jobs ? (
              <div className="cs-strip">
                {jobs.items.map((job) => (
                  <article key={job.id} data-holds="" {...part(job.id, isPage)}>
                    <When job={job} />
                    <Item>{job.title}</Item>
                    {place(job) ? <p className="cs-place">{place(job)}</p> : null}
                    <JobLines job={job} isPage={isPage} skills={skills} hasCharts={false} />
                    <Seen job={job} />
                  </article>
                ))}
              </div>
            ) : null}
            {name === 'studies' ? (
              <div className="cs-strip">
                {doc.studies?.items.map((study) => (
                  <article key={study.id}>
                    {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                    <Study study={study} Item={Item} />
                  </article>
                ))}
              </div>
            ) : null}
            {name === 'skills' && doc.skills ? (
              <Skills skills={doc.skills} isPage={isPage} />
            ) : null}
            {list ? <Lines list={list} /> : null}
          </section>
        );
      })}
      {foot}
    </div>
  );
}
