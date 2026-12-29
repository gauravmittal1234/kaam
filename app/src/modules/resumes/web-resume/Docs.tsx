import type { ReactNode } from 'react';
import { groupSkills } from '../skill-groups';
import {
  Contact,
  Copy,
  Download,
  headings,
  inOrder,
  Jump,
  Lines,
  listAt,
  mainContact,
  part,
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';
import type { WebDoc, WebJob, WebPart } from './read';

/** The person as documentation: prose in the middle, the same facts as data beside it. */
export function Docs({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const pages = contentsOf(doc);
  const groups = doc.skills ? groupSkills(doc.skills.names) : null;
  return (
    <>
      <div className="do-bar">
        <span className="do-who" aria-hidden="true">
          <i className="do-mark">{doc.initials}</i>
          <span>{doc.name}</span>
        </span>
        <button type="button" className="do-ask wr-live">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M11 11l3.5 3.5M12.5 7a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0Z" />
          </svg>
          Find anything
          <kbd>K</kbd>
        </button>
        <button type="button" className="do-mode wr-live" aria-label="Light or dark">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1.5a6.5 6.5 0 1 0 0 13Z" className="do-half" />
            <circle cx="8" cy="8" r="6.5" />
          </svg>
        </button>
        <Download href={downloadHref} className="do-button" />
      </div>
      <div className="do-find wr-live" role="dialog" aria-label="Find anything" hidden>
        <div className="do-box">
          <input type="text" aria-label="Find" placeholder="A job, a skill, a way to write" />
          <ul>
            {pages.flatMap((page) => [
              <li key={page.to}>
                <Jump to={page.to} isPage={isPage}>
                  {page.label}
                </Jump>
              </li>,
              ...page.items.map((item) => (
                <li key={item.to}>
                  <Jump to={item.to} isPage={isPage}>
                    {item.label} <small>{item.note}</small>
                  </Jump>
                </li>
              )),
            ])}
            {doc.contact
              .filter((item) => item.href)
              .map((item, index) => (
                <li key={`contact${index}`}>
                  <a href={item.href ?? undefined} rel="noopener noreferrer nofollow">
                    {item.text}
                  </a>
                </li>
              ))}
          </ul>
        </div>
      </div>
      <div className="do-body">
        <nav className="do-side" aria-label="On this page">
          <ul>
            {pages.map((page) => (
              <li key={page.to}>
                <Jump to={page.to} isPage={isPage} className="do-way">
                  {page.label}
                </Jump>
                {page.items.length > 0 ? (
                  <ul>
                    {page.items.map((item) => (
                      <li key={item.to}>
                        <Jump to={item.to} isPage={isPage} className="do-way">
                          {item.short}
                        </Jump>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </nav>
        <div className="do-main">
          <header className="do-row do-first">
            <div>
              <Name className={`do-name is-${doc.size}`}>{doc.name}</Name>
              {doc.headline ? <p className="do-headline">{doc.headline}</p> : null}
              {doc.note ? <p className="do-note">{doc.note}</p> : null}
              <Contact doc={doc} className="do-contact" />
            </div>
            <Code
              name="now"
              isFirst
              facts={[
                ['name', doc.name],
                ['role', doc.now?.title ?? doc.headline],
                ['company', doc.now?.company ?? null],
                ['since', doc.now?.dates?.split(' to ')[0] ?? null],
                ['uses', doc.skills?.names.slice(0, 6) ?? null],
                ['write', reach?.text ?? null],
              ]}
            />
          </header>
          {inOrder(doc, (name) => {
            const list = listAt(doc, name);
            if (name === 'opening' && doc.opening)
              return (
                <section className="do-part" {...part(name, isPage)}>
                  <Title className="do-title">{doc.opening.title}</Title>
                  <div className="do-prose">
                    <p className="do-lead">{doc.opening.first}</p>
                    {doc.opening.rest.map((text, index) => (
                      <p key={index}>{text}</p>
                    ))}
                  </div>
                </section>
              );
            if ((name === 'jobs' || name === 'projects') && doc[name])
              return (
                <section className="do-part" {...part(name, isPage)}>
                  <Title className="do-title">{doc[name].title}</Title>
                  {doc[name].items.map((job, index) => (
                    <article
                      key={index}
                      className="do-row do-job"
                      {...part(`${name}-${index + 1}`, isPage)}
                    >
                      <div>
                        <Item className="do-role">{job.title}</Item>
                        <p className="do-meta">
                          {place(job) ? <span>{place(job)}</span> : null}
                          {job.dates ? <span>{job.dates}</span> : null}
                          <Seen job={job} className="do-link" />
                        </p>
                        <Points points={job.points} className="do-points" />
                      </div>
                      <Code name={slug(job.company ?? job.title)} facts={factsOf(job)} />
                    </article>
                  ))}
                </section>
              );
            if (name === 'skills' && doc.skills)
              return (
                <section className="do-part" {...part(name, isPage)}>
                  <Title className="do-title">{doc.skills.title}</Title>
                  {(groups ?? [{ title: '', skills: doc.skills.names }]).map((group, index) => (
                    <div key={index} className={group.title ? 'do-group' : ''}>
                      {group.title ? <p>{group.title}</p> : null}
                      <ul className="do-skills">
                        {group.skills.map((skill, at) => (
                          <li key={at}>{skill}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              );
            if (name === 'studies' && doc.studies)
              return (
                <section className="do-part" {...part(name, isPage)}>
                  <Title className="do-title">{doc.studies.title}</Title>
                  {doc.studies.items.map((study, index) => (
                    <div key={index} className="do-study">
                      <p className="do-strong">{study.title}</p>
                      <p className="do-meta">
                        {study.place ? <span>{study.place}</span> : null}
                        {study.dates ? <span>{study.dates}</span> : null}
                        {study.marks ? <span>{study.marks}</span> : null}
                      </p>
                    </div>
                  ))}
                </section>
              );
            return list ? (
              <section className="do-part" {...part(name, isPage)}>
                <Title className="do-title">{list.title}</Title>
                <Lines list={list} className="do-lines" />
              </section>
            ) : null;
          })}
          <footer className="do-end">
            {reach ? (
              <div className="do-write wr-end">
                <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                  {reach.text}
                </a>
                {reach.kind === 'link' ? null : <Copy text={reach.text} className="do-copy" />}
              </div>
            ) : null}
            {foot}
          </footer>
        </div>
      </div>
    </>
  );
}

interface Contents {
  to: string;
  label: string;
  items: { to: string; label: string; short: string; note: string }[];
}
function contentsOf(doc: WebDoc): Contents[] {
  const titleOf = (name: WebPart) =>
    name === 'opening' ||
    name === 'jobs' ||
    name === 'projects' ||
    name === 'skills' ||
    name === 'studies'
      ? doc[name]?.title
      : listAt(doc, name)?.title;
  return doc.order.map((name) => ({
    to: name,
    label: titleOf(name) ?? '',
    items:
      name === 'jobs' || name === 'projects'
        ? (doc[name]?.items ?? []).map((job, index) => ({
            to: `${name}-${index + 1}`,
            label: job.title,
            short: job.company ?? job.title,
            note: job.company ?? '',
          }))
        : [],
  }));
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

type Fact = [key: string, value: string | string[] | null];
const factsOf = (job: WebJob): Fact[] => {
  const [from = null, to = null] = job.dates?.split(' to ') ?? [];
  return [
    ['role', job.title],
    ['company', job.company],
    ['place', job.location],
    ['from', from],
    ['to', to],
    ['for', job.length],
    ['url', job.link?.text ?? null],
  ];
};

/** The facts just told in words, as data in two forms. It says nothing new, so it is only drawn. */
function Code({
  name,
  facts,
  isFirst = false,
}: {
  name: string;
  facts: Fact[];
  isFirst?: boolean;
}) {
  const real = facts.filter((fact): fact is [string, string | string[]] => {
    const value = fact[1];
    return value !== null && value.length > 0;
  });
  const quoted = (text: string): ReactNode => (
    <span className="do-text">{JSON.stringify(text)}</span>
  );
  return (
    <div className={`do-code ${isFirst ? 'is-first' : ''}`}>
      <div className="do-tabs">
        <span aria-hidden="true">{name}</span>
        <span className="wr-live do-forms" role="group" aria-label="Show as">
          <button type="button" className="do-form" value="json" aria-pressed="true">
            JSON
          </button>
          <button type="button" className="do-form" value="yaml" aria-pressed="false">
            YAML
          </button>
        </span>
      </div>
      <pre aria-hidden="true" className="do-json">
        {'{\n'}
        {real.map(([key, value], index) => (
          <span key={key}>
            {'  '}
            <span className="do-key">&quot;{key}&quot;</span>
            {': '}
            {Array.isArray(value) ? (
              <>
                {'[\n'}
                {value.map((item, at) => (
                  <span key={at}>
                    {'    '}
                    {quoted(item)}
                    {at < value.length - 1 ? ',\n' : '\n'}
                  </span>
                ))}
                {'  ]'}
              </>
            ) : (
              quoted(value)
            )}
            {index < real.length - 1 ? ',\n' : '\n'}
          </span>
        ))}
        {'}'}
      </pre>
      <pre aria-hidden="true" className="do-yaml">
        {real.map(([key, value]) => (
          <span key={key}>
            <span className="do-key">{key}</span>
            {':'}
            {Array.isArray(value) ? (
              <>
                {'\n'}
                {value.map((item, at) => (
                  <span key={at}>
                    {'  - '}
                    <span className="do-text">{item}</span>
                    {'\n'}
                  </span>
                ))}
              </>
            ) : (
              <>
                {' '}
                <span className="do-text">{value}</span>
                {'\n'}
              </>
            )}
          </span>
        ))}
      </pre>
    </div>
  );
}
