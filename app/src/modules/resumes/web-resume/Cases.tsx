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
  Seen,
  Study,
  titleOf,
  Ways,
  When,
  Words,
  type DesignProps,
} from './parts';
import {
  capital,
  cutFigure,
  halvesOf,
  shownOf,
  strongest,
  type WebDoc,
  type WebJob,
  type WebLine,
} from './read';

const [MOST_CASES, MOST_FIGURES] = [5, 3];

/** One result told in full: from a story the person wrote, or from the line that carries it. */
interface Chapter {
  id: string;
  line: WebLine;
  job: WebJob | null;
  /** What changed, as the sentence that stands beside the figure. */
  came: string;
  title: string | null;
  told: { label: string; text: string; line?: WebLine }[];
}

/** Their stories first, then their strongest lines. A figure a story holds is not told again. */
function chaptersOf(doc: WebDoc): Chapter[] {
  const stories = doc.stories.map((story, index): Chapter => ({
    id: `result-${index + 1}`,
    line: {
      id: `story-${index + 1}`,
      text: story.result,
      figure: cutFigure(story.result),
      shows: [],
    },
    job: null,
    came: story.result,
    title: story.title,
    told: [
      { label: 'The problem', text: story.problem },
      { label: 'What I did', text: story.action },
    ].filter(({ text }) => text),
  }));
  const said = doc.stories.map((story) => `${story.title} ${story.problem} ${story.result}`).join();
  const best = strongest([...(doc.jobs?.items ?? []), ...(doc.projects?.items ?? [])])
    .filter(({ line }) => !said.includes(line.figure ?? ''))
    .slice(0, Math.max(0, MOST_CASES - stories.length));
  return [
    ...stories,
    ...best.map(({ line, job }, index): Chapter => {
      const halves = halvesOf(line);
      const isHow = /^(?:by|with|through|after)\s/.test(halves?.did ?? '');
      return {
        id: `result-${stories.length + index + 1}`,
        line,
        job,
        came: capital(halves?.came ?? line.text),
        title: null,
        told: halves
          ? [{ label: isHow ? 'How' : 'What I did', text: capital(halves.did), line }]
          : [],
      };
    }),
  ];
}

/** A cover, then every result as a chapter as wide as the page. The work itself stands after them. */
export function Cases({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const chapters = chaptersOf(doc);
  const more = doc.opening
    ? [...(doc.statement?.from === 'opening' ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);
  // A story the person wrote is about a line of their work too: the figure they share says which.
  const chapterOf = (line: WebLine) =>
    chapters.find(
      (chapter) =>
        chapter.line === line ||
        (chapter.job === null && line.figure !== null && chapter.line.figure === line.figure),
    );
  const isTold = (line: WebLine) => chapterOf(line) !== undefined;

  return (
    <div className="cs-page">
      <header className={`cs-cover${chapters.length === 0 ? ' has-no-cases' : ''}`}>
        <div className="cs-in">
          <div className="cs-top">
            <p className="cs-headline">
              {doc.statement?.from === 'headline' ? cityOf(doc) : doc.headline}
            </p>
            <div className="cs-reach">
              <Ways doc={doc} />
              <Download href={downloadHref} />
              <Reach doc={doc} />
            </div>
          </div>
          <Name className="cs-name">{doc.name}</Name>
          <div className="cs-about">
            <Person doc={doc} className="cs-person" />
            <div>
              {doc.statement ? (
                <p
                  className={`cs-statement${doc.statement.text.length > 110 ? ' is-long' : doc.statement.text.length < 60 ? ' is-short' : ''}`}
                >
                  {doc.statement.text}
                </p>
              ) : null}
              {facts.length > 0 || doc.note ? (
                <p className="cs-facts">
                  {facts.map((fact) => (
                    <span key={fact}>{fact}</span>
                  ))}
                  {doc.note ? <span>Looking for: {doc.note}</span> : null}
                </p>
              ) : null}
            </div>
          </div>
          {chapters.length > 0 ? (
            <ol className={`cs-contents cs-contents-${Math.min(3, chapters.length)}`}>
              {chapters.slice(0, 3).map((chapter) => (
                <li key={chapter.id}>
                  <Jump to={chapter.id} isPage={isPage}>
                    <Figure line={chapter.line} />
                    <span className="cs-short">
                      {chapter.title ?? shownOf(chapter.line)?.words ?? chapter.came}
                    </span>
                  </Jump>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </header>

      {chapters.length > 0 ? (
        <section {...part('results', isPage)}>
          <Title className="wr-unseen">Results, one by one</Title>
          {chapters.map((chapter, index) => {
            const { job, line } = chapter;
            const used = skills.filter((skill) => line.shows.includes(skill.key));
            return (
              <article
                key={chapter.id}
                className={`cs-chapter cs-way-${index % 3} cs-tone-${index % 4}${line.figure ? '' : ' has-no-figure'}`}
                data-holds=""
                {...part(chapter.id, isPage)}
              >
                <div className="cs-in" {...lineOf(line, isPage)}>
                  <div className="cs-big">
                    <Figure line={line} />
                    <Drawn line={line} />
                  </div>
                  <div className="cs-tale">
                    {chapter.title ? <Item className="cs-title">{chapter.title}</Item> : null}
                    <p className="cs-came">
                      <Words text={chapter.came} line={line} skills={skills} />
                    </p>
                  </div>
                  <div className="cs-how">
                    {chapter.told.map(({ label, text, line: own }) => (
                      <div key={label}>
                        <h4>{label}</h4>
                        <p>{own ? <Words text={text} line={own} skills={skills} /> : text}</p>
                      </div>
                    ))}
                    {used.length > 0 ? (
                      <div>
                        <h4>With</h4>
                        <p className="cs-with">
                          {used.map((skill) => (
                            <Lens key={skill.key} skill={skill} isPage={isPage} />
                          ))}
                        </p>
                      </div>
                    ) : null}
                    {job ? (
                      <Jump to={job.id} isPage={isPage} className="cs-where">
                        <CompanyMark job={job} />
                        <span>
                          <b>{job.title}</b>
                          <span>{[job.company, job.dates].filter(Boolean).join(', ')}</span>
                        </span>
                      </Jump>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ) : null}

      <div className="cs-rest">
        {inOrder(doc, (name) => {
          if (name === 'opening' && more.length === 0) return null;
          const list = listAt(doc, name);
          return (
            <section className={`cs-part cs-${list ? 'list' : name}`} {...part(name, isPage)}>
              <Title className={name === 'opening' ? 'wr-unseen' : undefined}>
                {titleOf(doc, name)}
              </Title>
              {name === 'opening' ? (
                <div>
                  {more.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
              ) : null}
              {name === 'jobs' ? (
                <div>
                  {doc.jobs?.items.map((job) => {
                    const above = job.lines.filter(isTold);
                    return (
                      <article
                        key={job.id}
                        className="cs-job"
                        data-holds=""
                        {...part(job.id, isPage)}
                      >
                        <CompanyMark job={job} />
                        <header>
                          <Item>{job.title}</Item>
                          {place(job) ? <p>{place(job)}</p> : null}
                          <When job={job} />
                        </header>
                        <div>
                          <JobLines job={job} isPage={isPage} skills={skills} without={above} />
                          {above.length > 0 ? (
                            <p className="cs-above">
                              <span>Told above</span>
                              {above.map((line) => (
                                <Jump key={line.id} to={chapterOf(line)!.id} isPage={isPage}>
                                  {line.figure}
                                </Jump>
                              ))}
                            </p>
                          ) : null}
                          <Seen job={job} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}
              {name === 'projects' ? (
                <div className="cs-shelf">
                  {doc.projects?.items.map((job) => (
                    <Project
                      key={job.id}
                      job={job}
                      isPage={isPage}
                      skills={skills}
                      Item={Item}
                      className="cs-card"
                      without={job.lines.filter(isTold)}
                    />
                  ))}
                </div>
              ) : null}
              {name === 'studies' ? (
                <div className="cs-studies-in">
                  {doc.studies?.items.map((study) => (
                    <article key={study.id}>
                      <Study study={study} Item={Item} />
                      {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                    </article>
                  ))}
                </div>
              ) : null}
              {name === 'skills' && doc.skills ? (
                <div>
                  {skills.length > 0 ? (
                    <ul className="wr-own cs-wall">
                      {skills.map((skill) => {
                        // The figures that a skill had a part in: to its chapter, or to its job.
                        const told = skill.proof
                          .filter(({ line }) => shownOf(line) !== null)
                          .slice(0, MOST_FIGURES);
                        return (
                          <li key={skill.key} data-shows={skill.key}>
                            <Lens skill={skill} isPage={isPage} />
                            <span className="wr-own-more">
                              {told.map(({ line, job }) => (
                                <Jump
                                  key={line.id}
                                  to={chapterOf(line)?.id ?? job.id}
                                  isPage={isPage}
                                >
                                  <Figure line={line} />
                                </Jump>
                              ))}
                              <small>
                                {placesOf([skill])
                                  .map((job) => job.company ?? job.title)
                                  .join(', ')}
                              </small>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                  <OtherSkills doc={doc} />
                </div>
              ) : null}
              {list ? <Lines list={list} /> : null}
            </section>
          );
        })}
      </div>
      <Ending doc={doc} downloadHref={downloadHref} Title={Title} isPage={isPage} foot={foot} />
    </div>
  );
}
