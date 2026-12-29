import type { ReactNode } from 'react';
import {
  Big,
  Contact,
  Copy,
  Download,
  figureSize,
  headings,
  inOrder,
  lettersOf,
  Line,
  Lines,
  listAt,
  mainContact,
  part,
  Points,
  Seen,
  type DesignProps,
} from './parts';
import type { WebJob, WebPart } from './read';

const ROWS = ['jobs', 'projects', 'studies'] as const;
type RowPart = (typeof ROWS)[number];
const isRows = (name: WebPart): name is RowPart => (ROWS as readonly string[]).includes(name);

/** One table of everything they have done. A row opens to what is behind it. */
export function Index({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const kinds = doc.order.filter(isRows);
  const total = kinds.reduce((sum, name) => sum + (doc[name]?.items.length ?? 0), 0);

  const group = (name: RowPart): ReactNode => {
    const title = doc[name]?.title;
    return (
      <section key={name} className="ix-group" data-kind={name} {...part(name, isPage)}>
        <Title className="ix-kind">{title}</Title>
        {name === 'studies'
          ? doc.studies?.items.map((study, index) => (
              <div key={index} className="ix-flat">
                <span className="ix-year">{study.dates}</span>
                <Item className="ix-what">{study.title}</Item>
                <span className="ix-where">{study.place}</span>
                <span className="ix-more">{study.marks}</span>
              </div>
            ))
          : doc[name]?.items.map((job, index) => (
              <Row key={index} job={job} Item={Item} isOpen={name === kinds[0] && index === 0} />
            ))}
      </section>
    );
  };

  return (
    <div className="ix-page">
      <header className="ix-top">
        <Contact doc={doc} className="ix-contact" />
        <Download href={downloadHref} className="ix-button" />
        <div className={`ix-title is-${doc.size}`}>
          <Name>{doc.name}</Name>
          {doc.headline ? <p className="ix-headline">{doc.headline}</p> : null}
        </div>
        {doc.note ? <p className="ix-note">{doc.note}</p> : null}
      </header>
      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        if (isRows(name))
          return name === kinds[0] ? (
            <div className="ix-table">
              {kinds.length > 1 && total > 3 ? (
                <div className="ix-choices wr-live" role="group" aria-label="Show">
                  <button type="button" className="ix-choice" value="" aria-pressed="true">
                    All
                  </button>
                  {kinds.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className="ix-choice"
                      value={kind}
                      aria-pressed="false"
                    >
                      {doc[kind]?.title}
                    </button>
                  ))}
                </div>
              ) : null}
              {kinds.map(group)}
            </div>
          ) : null;
        if (name === 'opening' && doc.opening)
          return (
            <section className="ix-opening" {...part(name, isPage)}>
              <Title className="ix-side">{doc.opening.title}</Title>
              <div>
                <p className={`ix-first ${doc.opening.first.length > 150 ? 'is-long' : ''}`}>
                  {doc.opening.first}
                </p>
                {doc.opening.rest.length > 0 ? (
                  <div className="ix-rest">
                    {doc.opening.rest.map((text, index) => (
                      <p key={index}>{text}</p>
                    ))}
                  </div>
                ) : null}
              </div>
            </section>
          );
        if (name === 'skills' && doc.skills)
          return (
            <section className="ix-part" {...part(name, isPage)}>
              <Title className="ix-side">{doc.skills.title}</Title>
              <ul className="ix-skills">
                {doc.skills.names.map((skill, index) => (
                  <li key={index}>{skill}</li>
                ))}
              </ul>
            </section>
          );
        return list ? (
          <section className="ix-part" {...part(name, isPage)}>
            <Title className="ix-side">{list.title}</Title>
            <Lines list={list} className="ix-lines" />
          </section>
        ) : null;
      })}
      <footer className="ix-end">
        {reach ? (
          <div className={`ix-write wr-end ${lettersOf(reach.text)}`}>
            <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
              {reach.text}
            </a>
            {reach.kind === 'link' ? null : <Copy text={reach.text} className="ix-copy" />}
          </div>
        ) : null}
        {foot}
      </footer>
    </div>
  );
}

function Row({ job, Item, isOpen }: { job: WebJob; Item: 'h3' | 'h4'; isOpen: boolean }) {
  const hasMore = job.lead !== null || job.points.length > 0 || job.link !== null;
  const cells = (
    <>
      <span className="ix-year">{job.dates}</span>
      <Item className="ix-what">{job.title}</Item>
      <span className="ix-where">
        {[job.company, job.location].filter(Boolean).join(', ') || job.link?.text}
      </span>
    </>
  );
  if (!hasMore) return <div className="ix-flat">{cells}</div>;
  return (
    <details className="ix-row" open={isOpen}>
      <summary>
        {cells}
        <svg className="ix-plus" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 2v16M2 10h16" />
        </svg>
      </summary>
      <div className="ix-inside">
        <p className="ix-length">{job.length}</p>
        <div className="ix-said">
          {job.lead ? (
            <p className="ix-lead">
              <Line text={job.lead.text} />
            </p>
          ) : null}
          <Points points={job.points} className="ix-points" />
          <Seen job={job} className="ix-link" />
        </div>
        {job.lead ? (
          <p className={`ix-big is-${figureSize(job.lead.figure)}`} aria-hidden="true">
            <Big figure={job.lead.figure} />
          </p>
        ) : null}
      </div>
    </details>
  );
}
