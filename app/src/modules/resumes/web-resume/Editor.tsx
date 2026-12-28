import { Fragment, type ReactNode } from 'react';
import { Contact, Download, headings, Line, place, type DesignProps } from './parts';
import type { WebJob } from './read';

interface File {
  id: string;
  /** What the part is called on the resume: this is what is read out. */
  title: string;
  ending: string;
  inside?: { id: string; name: string }[];
  body: ReactNode;
}

/** An open project: the parts are its files, the jobs its history, each line has its number. */
export function Editor({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title } = headings(level);
  const { opening, jobs, projects, studies, skills, lists } = doc;
  const files: File[] = [];
  const history = (part: { title: string; items: WebJob[] } | null, key: string) => {
    if (!part) return;
    files.push({
      id: key,
      title: part.title,
      ending: '.log',
      inside: part.items.map((job, index) => ({
        id: `${key}-${index + 1}`,
        name: job.company ?? job.title,
      })),
      body: part.items.map((job, index) => (
        <Commit
          key={index}
          id={isPage ? `${key}-${index + 1}` : undefined}
          job={job}
          level={level}
        />
      )),
    });
  };
  history(jobs, 'work');
  history(projects, 'projects');
  if (skills) {
    files.push({
      id: 'skills',
      title: skills.title,
      ending: '.json',
      body: (
        <ul className="ed-json ed-l">
          {skills.names.map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ul>
      ),
    });
  }
  if (studies) {
    files.push({
      id: 'education',
      title: studies.title,
      ending: '.md',
      body: studies.items.map((study, index) => (
        <div key={index} className="ed-study">
          <p className="ed-l ed-h">{study.title}</p>
          {study.place ? <p className="ed-l">{study.place}</p> : null}
          {study.dates || study.marks ? (
            <p className="ed-l ed-note">{[study.dates, study.marks].filter(Boolean).join(', ')}</p>
          ) : null}
        </div>
      )),
    });
  }
  lists.forEach((list, at) =>
    files.push({
      id: `more-${at + 1}`,
      title: list.title,
      ending: '.md',
      body: (
        <ul className={list.isList ? 'ed-dash' : undefined}>
          {list.lines.map((line, index) => (
            <li key={index} className="ed-l">
              {line.text}
              {line.from ? <span className="wr-from"> {line.from}</span> : null}
            </li>
          ))}
        </ul>
      ),
    }),
  );
  const jump = (id: string, children: ReactNode) =>
    isPage ? <a href={`#${id}`}>{children}</a> : <span>{children}</span>;

  return (
    <div className="ed-window">
      <nav className="ed-files" aria-label="Parts of this resume">
        <p className="ed-root" aria-hidden="true">
          {doc.name}
        </p>
        <ul>
          <li>{jump('about', <Named title="About" ending=".md" />)}</li>
          {files.map((file) => (
            <li key={file.id}>
              {jump(file.id, <Named title={file.title} ending={file.ending} />)}
              {file.inside && file.inside.length > 1 ? (
                <ul>
                  {file.inside.slice(0, 12).map((item) => (
                    <li key={item.id}>{jump(item.id, item.name)}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </nav>
      <div className="ed-main">
        <header className="ed-file ed-about" id={isPage ? 'about' : undefined}>
          <p className="ed-tab" aria-hidden="true">
            <Named title="About" ending=".md" />
          </p>
          <div className="ed-code">
            <Name className={`ed-l ed-name is-${doc.size}`}>{doc.name}</Name>
            {doc.headline ? <p className="ed-l ed-headline">{doc.headline}</p> : null}
            <Contact doc={doc} className="ed-contact" />
            {opening ? (
              <div className="ed-comment">
                <p className="ed-l ed-first">{opening.first}</p>
                {opening.rest.map((text, index) => (
                  <p key={index} className="ed-l">
                    {text}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </header>
        {files.map((file) => (
          <section key={file.id} className="ed-file" id={isPage ? file.id : undefined}>
            <Title className="ed-tab">
              <Named title={file.title} ending={file.ending} />
            </Title>
            <div className="ed-code">{file.body}</div>
          </section>
        ))}
        {foot}
      </div>
      <div className="ed-status">
        <p className="ed-counts" aria-hidden="true">
          {jobs ? <span>{count(jobs.items.length, 'role')}</span> : null}
          {projects ? <span>{count(projects.items.length, 'project')}</span> : null}
          {skills ? <span>{count(skills.names.length, 'skill')}</span> : null}
        </p>
        <Download href={downloadHref} className="ed-button" />
      </div>
    </div>
  );
}

const count = (number: number, word: string) => `${number} ${word}${number === 1 ? '' : 's'}`;

const Named = ({ title, ending }: { title: string; ending: string }) => (
  <Fragment>
    <span className="ed-title">{title}</span>
    <i aria-hidden="true">{ending}</i>
  </Fragment>
);

function Commit({ job, level, id }: { job: WebJob; level: 1 | 2; id?: string }) {
  const { Item } = headings(level);
  return (
    <article className={`ed-commit ${job.isNow ? 'is-now' : ''}`} id={id}>
      <Item className="ed-l ed-job">{job.title}</Item>
      {place(job) ? <p className="ed-l ed-place">{place(job)}</p> : null}
      {job.dates ? <p className="ed-l ed-dates">{job.dates}</p> : null}
      {job.points.length > 0 ? (
        <ul className="ed-added">
          {job.points.map((text, index) => (
            <li key={index} className="ed-l">
              <Line text={text} />
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
