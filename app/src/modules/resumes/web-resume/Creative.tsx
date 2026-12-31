import type { ReactNode } from 'react';
import {
  cameOf,
  cityOf,
  Download,
  Earlier,
  earlierOf,
  groupsOf,
  headings,
  Highlight,
  JobLines,
  Jump,
  Lines,
  listAt,
  Logo,
  mainContact,
  part,
  pathOf,
  PlainFoot,
  Reach,
  Seen,
  Stories,
  StoryFace,
  StoryLink,
  summaryOf,
  Video,
  Ways,
  yearsOf,
  type DesignProps,
} from './parts';
import {
  bestLineOf,
  highlightOf,
  introOf,
  largeLineOf,
  measureOf,
  shownOf,
  withoutKnown,
  type WebJob,
  type WebPart,
} from './read';

/** How the stories stand on the page: wide, then two of unequal size, then wide the other way. */
const PLACES: Record<number, string[]> = {
  1: ['wide'],
  2: ['wide', 'turned'],
  3: ['wide', 'left', 'right'],
  4: ['wide', 'left', 'right', 'turned'],
  5: ['wide', 'left', 'right', 'left', 'right'],
  6: ['wide', 'left', 'right', 'turned', 'left', 'right'],
};
/** Large letters stand close, so one that hangs into the next line needs more room. */
const classesOf = (first: string, others: string[]) =>
  [
    /[gjpqyJQ,;]/.test(first) && others.length > 0 ? 'has-low' : '',
    // This one also swings out to the left.
    /^J/.test(others[0] ?? '') || (others.length === 0 && /^J/.test(first)) ? 'has-j' : '',
  ]
    .filter(Boolean)
    .join(' ') || undefined;
/** With so few lines nothing is folded. */
const FEW_LINES = 8;
/** Longer than this, a sentence is read as text and not in the largest letters. */
const LONGEST_SAID = 200;

/**
 * For someone whose work is best shown: their name as large as the page, one sentence about them,
 * and their work as stories with pictures.
 */
export function Creative({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const [firstWord = '', ...others] = doc.name.split(/\s+/).filter(Boolean);
  const main = mainContact(doc);
  const all = [...(doc.jobs?.items ?? []), ...(doc.projects?.items ?? [])];
  const isShort = all.reduce((sum, job) => sum + job.lines.length, 0) <= FEW_LINES;
  const under = [doc.now?.company, cityOf(doc)].filter(Boolean).join(', ');

  const opening = doc.opening;
  // Without a photo the first screen has room for their best figure and where they were.
  const top = !doc.photo && doc.top && highlightOf(doc.top) ? doc.top : null;
  const places = earlierOf(doc, top ? 3 : 4);
  const past = doc.photo ? [] : pathOf(doc, places.most);
  const line = doc.intro ? null : largeLineOf(doc, LONGEST_SAID, top?.line);
  // Without a figure the sentence stands there, and not again below.
  const beside = !doc.photo && !top && line ? withoutKnown(doc, line.text) : null;
  const isCut = beside !== null && beside !== line?.text;
  const said = beside ? null : (doc.intro ?? line?.text ?? null);
  const summary = summaryOf(doc);
  // Whatever of the summary is not the large sentence follows it as text.
  const more =
    !opening || summary.isAfter
      ? []
      : (said ?? line?.text) === opening.first
        ? opening.rest
        : opening.whole;
  const order = summary.isAfter ? summary.order : doc.order.filter((name) => name !== 'opening');

  const stands = PLACES[doc.stories.length] ?? [];
  const figures =
    doc.stories.length === 0 && doc.best.length >= 3
      ? doc.best.flatMap((result) => {
          const shown = result === top || result.line.text === said ? null : shownOf(result.line);
          return shown ? [{ ...result, shown }] : [];
        })
      : [];
  // They stand two by two.
  figures.splice(figures.length >= 4 ? 4 : figures.length >= 2 ? 2 : 0);
  const hasHow = doc.how.length > 0 || doc.video !== null;
  const [career] = doc.order.filter((name) => name === 'jobs' || name === 'projects');
  const nav: [string, string][] = [
    ...(doc.stories.length + figures.length > 0 ? [['stories', 'Work'] as [string, string]] : []),
    ...(career ? [[career, career === 'jobs' ? 'Career' : 'Projects'] as [string, string]] : []),
    ...(doc.skills ? [['skills', 'Skills'] as [string, string]] : []),
    ...(main ? [['contact', 'Contact'] as [string, string]] : []),
  ];

  const path = (name: 'jobs' | 'projects', jobs: WebJob[]) => (
    <section key={name} className="cr-path" {...part(name, isPage)}>
      <div className="cr-in">
        <Title>{name === 'jobs' ? 'Career' : doc.projects?.title}</Title>
        {jobs.map((job, index) => {
          const best = bestLineOf(job);
          const head = (
            <>
              <span className="cr-years">{yearsOf(job) ?? job.dates}</span>
              <Item>
                <Logo job={job} />
                {job.company && name === 'jobs' ? job.company : job.title}
              </Item>
              <span className="cr-title">
                {name === 'jobs' ? (job.company ? job.title : null) : job.company}
              </span>
            </>
          );
          const facts = [job.dates !== yearsOf(job) ? job.dates : null, job.location]
            .filter(Boolean)
            .join(', ');
          return job.lines.length > 0 || job.link || facts ? (
            <details
              key={job.id}
              className="cr-job"
              open={isShort || index === 0}
              {...(isPage ? { id: job.id } : {})}
            >
              <summary>
                {head}
                {best ? <span className="cr-best">{best.text}</span> : null}
              </summary>
              <div>
                {facts ? <p className="cr-facts">{facts}</p> : null}
                <JobLines job={job} isPage={isPage} />
                <Seen job={job} />
              </div>
            </details>
          ) : (
            <div key={job.id} className="cr-job is-bare">
              {head}
            </div>
          );
        })}
      </div>
    </section>
  );

  const block = (name: WebPart): ReactNode => {
    if (name === 'opening' && opening)
      return (
        <div key={name}>
          <Title>{opening.title}</Title>
          {opening.whole.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>
      );
    if (name === 'skills' && doc.skills) {
      const { proven, others: rest, title } = doc.skills;
      if (proven.length + rest.length === 0) return null;
      return (
        <div key={name} className="cr-skills" {...part('skills', isPage)}>
          <Title>{title}</Title>
          <p>
            {proven.map((skill) => skill.name).join(', ')}
            {proven.length > 0 && rest.length > 0 ? ', ' : null}
            {rest.length > 0 ? (
              proven.length > 0 ? (
                <span>{rest.join(', ')}</span>
              ) : (
                rest.join(', ')
              )
            ) : null}
          </p>
        </div>
      );
    }
    if (name === 'studies' && doc.studies)
      return (
        <div key={name}>
          <Title>{doc.studies.title}</Title>
          <ul className="cr-studies">
            {doc.studies.items.map((study) => (
              <li key={study.id}>
                <b>{study.title}</b>
                {study.place ? <span>{study.place}</span> : null}
                <span>{[study.dates, study.marks].filter(Boolean).join(', ')}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    const list = listAt(doc, name);
    return list ? (
      <div key={name}>
        <Title>{list.title}</Title>
        <Lines list={list} />
      </div>
    ) : null;
  };

  return (
    <div className="cr">
      <header
        className={`cr-hero${doc.photo ? ' has-photo' : top || beside || past.length > 0 ? ' has-first' : ''}`}
        {...part('top', isPage)}
      >
        {doc.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
          <img className="cr-photo" src={doc.photo} alt={doc.name} width={1200} height={1200} />
        ) : null}
        <nav aria-label="On this page">
          {nav.map(([to, label]) => (
            <Jump key={to} to={to} isPage={isPage}>
              {label}
            </Jump>
          ))}
        </nav>
        <Name className={classesOf(firstWord, others)}>
          {firstWord}
          {others.length > 0 ? (
            <>
              {' '}
              <span>{others.join(' ')}</span>
            </>
          ) : null}
        </Name>
        <div className="cr-foot">
          <div className="cr-under">
            <p>
              <b>{doc.now?.title ?? doc.headline}</b>
              {under ? <span>{under}</span> : null}
              {isCut ? <span>{doc.worked} of experience</span> : null}
            </p>
            {doc.note ? <p className="cr-note">Looking for: {doc.note}</p> : null}
            <div className="cr-do">
              <Reach doc={doc} />
              <Download href={downloadHref} />
            </div>
          </div>
          {top || beside || past.length > 0 ? (
            <div className="cr-first">
              {top ? <Highlight result={top} className="cr-top" /> : null}
              {beside ? <p className="cr-beside">{beside}</p> : null}
              <ul>
                {past.map((row, index) => (
                  <li key={index}>
                    <b>{row.name}</b>
                    <span>{row.when}</span>
                  </li>
                ))}
                <Earlier left={places.left} isPage={isPage} />
              </ul>
            </div>
          ) : null}
        </div>
      </header>
      {said || more.length > 0 || doc.good.length > 0 ? (
        <section className={`cr-say${said || beside ? '' : ' is-text'}`}>
          <div className="cr-in">
            {said ? (
              <p className={`cr-said${said.length > 130 ? ' is-long' : ''}`}>
                {introOf(said, doc.stories).map(({ text, story }, index) =>
                  story ? (
                    <StoryLink key={index} story={story} isPage={isPage}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- one plain document */}
                      <img src={story.pictures[0]?.src} alt="" loading="lazy" />
                      {text}
                    </StoryLink>
                  ) : (
                    text
                  ),
                )}
              </p>
            ) : null}
            {more.length > 0 ? (
              <div className="cr-more">
                {more.map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>
            ) : null}
            {doc.good.length > 0 ? (
              <dl className="cr-good">
                {doc.good.map(({ what, proof }, index) => (
                  <div key={index}>
                    <dt>{what}</dt>
                    {proof ? <dd>{proof}</dd> : null}
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </section>
      ) : null}
      {doc.stories.length > 0 ? (
        <section className="cr-in cr-work" {...part('stories', isPage)}>
          <Title>Work</Title>
          {doc.stories.map((story, index) => (
            <StoryLink
              key={story.id}
              story={story}
              isPage={isPage}
              className={`cr-card is-${stands[index] ?? 'wide'}${
                story.pictures.length > 0 || story.result ? '' : ' is-plain'
              }`}
            >
              <StoryFace story={story} />
              <span className="cr-card-words">
                <b>{story.title}</b>
                {story.line ? <span>{story.line}</span> : null}
                {cameOf(story) && cameOf(story) !== story.line ? <em>{cameOf(story)}</em> : null}
                <small>Read the story</small>
              </span>
            </StoryLink>
          ))}
        </section>
      ) : null}
      {figures.length > 0 ? (
        <section className="cr-in cr-figures" {...part('stories', isPage)}>
          <Title>Work</Title>
          <ul>
            {figures.map(({ line, job, shown }) => (
              <li key={line.id}>
                <p className="cr-figure" aria-hidden="true">
                  {shown.from ? (
                    <s>
                      {/[a-z%×]$/i.test(shown.from) || !shown.unit
                        ? shown.from
                        : `${shown.from} ${shown.unit}`}
                    </s>
                  ) : null}
                  <b>
                    {shown.main}
                    {shown.unit ? <small> {shown.unit}</small> : null}
                  </b>
                </p>
                <Item>{measureOf(line) ?? line.text}</Item>
                <p>{job.company ?? job.title}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hasHow ? (
        <section className="cr-how">
          <div className="cr-in">
            <div>
              <Title>{doc.firstName ? `How ${doc.firstName} works` : 'How I work'}</Title>
              <Video doc={doc} />
            </div>
            {doc.how.length > 0 ? (
              <dl>
                {doc.how.map(({ question, answer }, index) => (
                  <div key={index}>
                    <dt>{question}</dt>
                    <dd>{answer}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </section>
      ) : null}
      {groupsOf(order).map((group) => {
        const [name] = group;
        if (name === 'jobs' || name === 'projects') return path(name, doc[name]?.items ?? []);
        // The skills are set large, and the others stand beside them.
        const skills = group.includes('skills') ? block('skills') : null;
        const inside = group
          .filter((each) => each !== 'skills')
          .map(block)
          .filter(Boolean);
        if (!skills && inside.length === 0) return null;
        return (
          <section
            key={name}
            className={`cr-in cr-rest${skills && inside.length > 0 ? ' has-skills' : ''}`}
          >
            {skills}
            {skills && inside.length > 0 ? <div className="cr-rest-side">{inside}</div> : inside}
          </section>
        );
      })}
      <Stories doc={doc} isPage={isPage} level={level} />
      {main ? (
        <footer className="cr-end" {...part('contact', isPage)}>
          <div className="cr-in">
            <Title>{doc.firstName ? `Write to ${doc.firstName}` : 'Get in touch'}</Title>
            <Ways doc={doc}>
              <Download href={downloadHref} />
            </Ways>
            {foot}
          </div>
        </footer>
      ) : (
        <PlainFoot>{foot}</PlainFoot>
      )}
    </div>
  );
}
