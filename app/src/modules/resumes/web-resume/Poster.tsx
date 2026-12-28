import {
  Big,
  Contact,
  Download,
  figureSize,
  headings,
  Lines,
  place,
  Points,
  type DesignProps,
} from './parts';
import type { WebJob } from './read';

/** How many plain letters a word is as wide as, in this design's type. */
const widthOf = (word: string) =>
  [...word.toUpperCase()].reduce(
    (sum, letter) =>
      sum +
      ('MW'.includes(letter)
        ? 1.58
        : letter === 'I'
          ? 0.5
          : 'EFLTZ'.includes(letter)
            ? 0.88
            : 1.04),
    0,
  );

/** A street poster: the name takes the first screen, then each job is a band of colour. */
export function Poster({ doc, level, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  const wide = Math.ceil(Math.max(...doc.words.map(widthOf)));
  const fit = `po-w${Math.min(30, Math.max(3, wide))} po-n${Math.min(5, doc.words.length)}`;
  return (
    <div className="po-page">
      <header className="po-first">
        <Name className={`po-name ${fit}`}>
          {doc.words.map((word, index) => (
            <span key={index} className="po-word">
              <span>{word}</span>{' '}
            </span>
          ))}
        </Name>
        <div className="po-under">
          {doc.headline ? <p className="po-headline">{doc.headline}</p> : null}
          <Download href={downloadHref} className="po-button" />
        </div>
      </header>
      {opening ? (
        <section className="po-band po-say">
          <Title className="po-title">{opening.title}</Title>
          <div>
            <p className={`po-claim ${opening.first.length > 150 ? 'is-long' : ''}`}>
              {opening.first}
            </p>
            {opening.rest.length > 0 ? (
              <div className="po-more">
                {opening.rest.map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {[jobs, projects].map((part, at) =>
        part ? (
          <section key={at} className="po-part">
            <Title className="po-hidden">{part.title}</Title>
            {part.items.map((job, index) => (
              <Band key={index} job={job} level={level} isProject={at === 1} tone={index % 3} />
            ))}
          </section>
        ) : null,
      )}
      {skills ? (
        <section className="po-band po-know">
          <Title className="po-title">{skills.title}</Title>
          <ul className={`po-skills ${skills.names.length > 18 ? 'is-many' : ''}`}>
            {skills.names.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {studies || lists.length > 0 ? (
        <div className="po-band po-rest">
          {studies ? (
            <section>
              <Title className="po-title">{studies.title}</Title>
              {studies.items.map((study, index) => (
                <div key={index} className="po-study">
                  <p className="po-strong">{study.title}</p>
                  {study.place ? <p>{study.place}</p> : null}
                  {study.dates || study.marks ? (
                    <p>{[study.dates, study.marks].filter(Boolean).join(', ')}</p>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}
          {lists.map((list, index) => (
            <section key={index}>
              <Title className="po-title">{list.title}</Title>
              <Lines list={list} className="po-lines" />
            </section>
          ))}
        </div>
      ) : null}
      <div className="po-end">
        <Contact doc={doc} className="po-contact" />
        {foot}
      </div>
    </div>
  );
}

function Band({
  job,
  level,
  tone,
  isProject,
}: {
  job: WebJob;
  level: 1 | 2;
  tone: number;
  isProject: boolean;
}) {
  const { Item } = headings(level);
  // The employer is what is seen across the street; a project is known by its own name.
  const large = isProject ? job.title : (job.company ?? job.title);
  const small = isProject ? job.company : job.company ? job.title : null;
  const size = large.length <= 11 ? 's' : large.length <= 20 ? 'm' : 'l';
  return (
    <article className={`po-band po-job po-tone${tone}`}>
      <Item className="po-jobhead">
        <span className={`po-large is-${size}`}>{large}</span>{' '}
        {small ? <span className="po-role">{small}</span> : null}
      </Item>
      <p className="po-facts">
        {[job.dates, isProject ? job.location : place({ company: null, location: job.location })]
          .filter(Boolean)
          .map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
      </p>
      {job.lead ? (
        <div className="po-lead">
          <strong className={`po-big is-${figureSize(job.lead.figure)}`} aria-hidden="true">
            <Big figure={job.lead.figure} />
          </strong>
          <p>{job.lead.text}</p>
        </div>
      ) : null}
      <Points points={job.points} className={`po-points ${job.lead ? '' : 'is-alone'}`} />
    </article>
  );
}
