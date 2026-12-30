import type { ReactNode } from 'react';
import {
  briefOf,
  cameOf,
  Download,
  Earlier,
  earlierOf,
  groupsOf,
  headings,
  isWork,
  JobLines,
  Jump,
  leadsOf,
  Lines,
  listAt,
  Logo,
  mainContact,
  part,
  pathOf,
  PlainFoot,
  place,
  Reach,
  saidOf,
  Seen,
  Stories,
  StoryFace,
  StoryLink,
  summaryOf,
  Video,
  Ways,
  Words,
  type DesignProps,
} from './parts';
import { bestLineOf, capital, type WebDoc, type WebJob, type WebPart } from './read';

/** Fewer than this is no selection, and the lines stand under their jobs anyway. */
const ENOUGH_RESULTS = 3;
const MOST_SKILLS = 7;
const MOST_PLACES = 5;
/** With so few places there is room for their study among them, and for what they know best. */
const FEW_PLACES = 3;
/** What the page opens with when there is no photo: their best figure, or else one sentence. */
const openingOf = (doc: WebDoc) => {
  const { top } = doc;
  const [first] = [...(doc.jobs?.items ?? []), ...(doc.projects?.items ?? [])];
  const own = first ? bestLineOf(first) : null;
  const said = top ? null : (saidOf(doc) ?? (own ? { text: own.text, from: 'work' } : null));
  const studies = new Set(doc.studies?.items.map((study) => study.title));
  const places = pathOf(doc, Infinity).filter((row) => doc.jobs || !studies.has(row.name));
  const { most, left } = earlierOf(doc, MOST_PLACES);
  const [study] = doc.studies?.items ?? [];
  const dated = places.length > 0 && places.length <= FEW_PLACES && study?.dates ? study : null;
  // The line that opens the page is not said again a few rows under it.
  const taken = top?.line.text ?? said?.text;
  return {
    top,
    said,
    isFew: places.length <= FEW_PLACES,
    study: dated ? { when: dated.dates, name: dated.title, under: dated.place } : null,
    left,
    rows: places.slice(0, most).map((row) => (row.under === taken ? { ...row, under: null } : row)),
  };
};
/** The longer the figure, the smaller it is set, so that it stands on one line. */
const sizeOf = (figure: string) =>
  figure.length > 14 ? ' is-long' : figure.length > 10 ? ' is-mid' : '';
const MOST_NAMED = 3;

/**
 * Calm and clear, for a reader with a minute: who it is beside their photo, the results that say
 * most, the work told in full, and then every job in order.
 */
export function Professional({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const opens = doc.photo ? null : openingOf(doc);
  const hasOpening = opens !== null && (opens.rows.length > 0 || opens.top || opens.said);
  const brief = briefOf(doc, { hasPast: doc.photo !== null });
  const named = [
    ...(doc.skills?.proven ?? []).map(({ name }) => name),
    ...(doc.skills?.others ?? []),
  ];
  if (opens && opens.isFew && named.length > 0)
    brief.splice(
      brief.findLastIndex(([title]) => title === 'Experience' || title === 'Education') + 1,
      0,
      ['Skills', named.slice(0, MOST_NAMED).join(', ')],
    );
  const rest = opens?.top ? doc.best.filter(({ line }) => line !== opens.top?.line) : doc.best;
  const results = rest.length >= ENOUGH_RESULTS ? rest.slice(0, rest.length >= 5 ? 5 : 3) : [];
  const summary = summaryOf(doc);
  const groups = groupsOf(summary.order);
  const work = groups.find(([first]) => first && isWork(first))?.[0];
  const about = groups.findIndex(([first]) => first && !isWork(first));
  const lead = leadsOf(doc, opens?.said ?? null);
  const main = mainContact(doc);
  const skills = doc.skills?.proven ?? [];
  const nav: [string, string][] = [
    ...(results.length > 0 ? [['achievements', 'Achievements'] as [string, string]] : []),
    ...(doc.stories.length > 0 ? [['stories', 'Case studies'] as [string, string]] : []),
    ...(work ? [[work, doc[work as 'jobs']?.title ?? ''] as [string, string]] : []),
    ...(about >= 0 ? [['about', 'Background'] as [string, string]] : []),
    ...(main ? [['contact', 'Contact'] as [string, string]] : []),
  ];

  const workOf = (title: string, name: string, jobs: WebJob[]) => {
    const isLong = jobs.reduce((sum, job) => sum + job.lines.length, 0) >= 6;
    const canFilter = name === work && isLong && skills.length > 2;
    return (
      <section className="pr-work" data-filter="" {...part(name, isPage)}>
        <div className="pr-in">
          <Title>{title}</Title>
          {canFilter ? (
            <div className="pr-look wr-live">
              <span>Show work in</span>
              {skills.slice(0, MOST_SKILLS).map((skill) => (
                <button key={skill.key} type="button" data-skill={skill.key} aria-pressed="false">
                  {skill.name}
                </button>
              ))}
              <em aria-live="polite" data-said="" data-one="example" data-many="examples" />
            </div>
          ) : null}
          <div className="pr-jobs">
            {jobs.map((job, index) => {
              // On a phone an older job shows its best line, and the others at a press.
              const isFolded = index > 0 && job.lines.length > 2;
              return (
                <article
                  key={job.id}
                  className={`pr-job${isFolded ? ' is-older' : ''}`}
                  data-group={job.id}
                  {...(isPage ? { id: job.id } : {})}
                >
                  <p className="pr-when">
                    {job.dates ? <b>{job.dates}</b> : null}
                    {job.length ? <span>{job.length}</span> : null}
                  </p>
                  <div>
                    <Item>{job.title}</Item>
                    {place(job) && place(job) !== job.link?.text ? (
                      <p className="pr-company">
                        <Logo job={job} />
                        {place(job)}
                      </p>
                    ) : null}
                    <JobLines job={job} isPage={isPage} best={isFolded ? bestLineOf(job) : null} />
                    {isFolded ? (
                      <button
                        type="button"
                        className="pr-more wr-live"
                        data-more=""
                        data-less="Show fewer"
                        aria-expanded="false"
                      >
                        Show all {job.lines.length} points
                      </button>
                    ) : null}
                    <Seen job={job} />
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    );
  };

  const block = (name: WebPart): ReactNode => {
    const row = (title: string, inside: ReactNode) => (
      <div key={name} className="pr-row">
        <Title>{title}</Title>
        {inside}
      </div>
    );
    if (name === 'opening' && doc.opening) {
      // What stands beside the name is not said again.
      const texts = opens?.said?.from === 'opening' ? doc.opening.rest : doc.opening.whole;
      return texts.length === 0
        ? null
        : row(
            doc.opening.title,
            <div className="pr-text">
              {texts.map((text, index) => (
                <p key={index}>{text}</p>
              ))}
            </div>,
          );
    }
    if (name === 'skills' && doc.skills) {
      const names = [...skills.map((skill) => skill.name), ...doc.skills.others];
      return names.length === 0
        ? null
        : row(
            doc.skills.title,
            <ul className="pr-skills">
              {names.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>,
          );
    }
    if (name === 'studies' && doc.studies)
      return row(
        doc.studies.title,
        <ul className="pr-studies">
          {doc.studies.items.map((study) => (
            <li key={study.id}>
              <b>{study.title}</b>
              <span>{study.dates}</span>
              <span>{study.place}</span>
              <span>{study.marks}</span>
            </li>
          ))}
        </ul>,
      );
    const list = listAt(doc, name);
    return list ? row(list.title, <Lines list={list} className="pr-text" />) : null;
  };

  return (
    <div className="pr">
      <header className="pr-head">
        <div className="pr-in">
          <Jump to="top" isPage={isPage} className="pr-me">
            {doc.name}
          </Jump>
          <nav aria-label="On this page" data-spy="">
            {nav.map(([to, label]) => (
              <Jump key={to} to={to} isPage={isPage}>
                {label}
              </Jump>
            ))}
          </nav>
          <Reach doc={doc} />
        </div>
      </header>
      <div
        className={`pr-first${doc.photo ? '' : hasOpening ? ' has-opening' : ' is-alone'}`}
        {...part('top', isPage)}
      >
        <div className="pr-who">
          <Name>{doc.name}</Name>
          <p className="pr-role">
            {doc.now?.title ?? doc.headline}
            {doc.now?.company ? <span>{doc.now.company}</span> : null}
          </p>
          {lead.map((text, index) => (
            <p key={index} className="pr-lead">
              {text}
            </p>
          ))}
          <div className="pr-do">
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
          <dl className="pr-brief">
            {brief.map(([title, text]) => (
              // Their study stands with its years beside the name, where there is a beside.
              <div
                key={title}
                className={opens?.study && title === 'Education' ? 'is-on-phone' : undefined}
              >
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        {doc.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
          <img className="pr-photo" src={doc.photo} alt={doc.name} width={1200} height={1200} />
        ) : opens && hasOpening ? (
          <div className={`pr-opens${work ? ' is-said' : ''}`}>
            {opens.top ? (
              <>
                <p className={`pr-figure${sizeOf(opens.top.line.figure ?? '')}`}>
                  {capital(opens.top.line.figure ?? '')}
                </p>
                <p className="pr-came">
                  <Words line={opens.top.line} />
                </p>
                <p className="pr-by">{opens.top.job.company ?? opens.top.job.title}</p>
              </>
            ) : opens.said ? (
              <p className="pr-quote">{opens.said.text}</p>
            ) : null}
            {opens.rows.length > 0 ? (
              <ul>
                {[...opens.rows, ...(opens.study ? [opens.study] : [])].map((row, index) => (
                  <li key={index} className={row === opens.study ? 'is-study' : undefined}>
                    <span>{row.when}</span>
                    <p>
                      <b>{row.name}</b>
                      {row.under ? <small>{row.under}</small> : null}
                    </p>
                  </li>
                ))}
                <Earlier left={opens.left} isPage={isPage} />
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      {doc.good.length > 0 ? (
        <section className="pr-good">
          <dl className="pr-in">
            {doc.good.map(({ what, proof }, index) => (
              <div key={index}>
                <dt>{what}</dt>
                {proof ? <dd>{proof}</dd> : null}
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {results.length > 0 ? (
        <section className="pr-stone" {...part('achievements', isPage)}>
          <div className="pr-in">
            <Title>Selected achievements</Title>
            <ul className="pr-results">
              {results.map(({ line, job }) => (
                <li key={line.id}>
                  <Item>
                    <Words line={line} />
                  </Item>
                  <p>{[job.title, job.company].filter(Boolean).join(', ')}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {doc.stories.length > 0 ? (
        <section {...part('stories', isPage)}>
          <div className="pr-in">
            <Title>Case studies</Title>
            <div className="pr-cases">
              {doc.stories.map((story) => (
                <StoryLink key={story.id} story={story} isPage={isPage} className="pr-case">
                  <StoryFace story={story} />
                  <span className="pr-case-words">
                    <b>{story.title}</b>
                    {story.line ? <span>{story.line}</span> : null}
                    {cameOf(story) && cameOf(story) !== story.line ? (
                      <em>{cameOf(story)}</em>
                    ) : null}
                    <small>Read the case study</small>
                  </span>
                </StoryLink>
              ))}
            </div>
          </div>
        </section>
      ) : null}
      {doc.how.length > 0 || doc.video ? (
        <section className="pr-how">
          <div className="pr-in pr-row">
            <div>
              <Title>How I work</Title>
              <Video doc={doc} />
            </div>
            <dl>
              {doc.how.map(({ question, answer }, index) => (
                <div key={index}>
                  <dt>{question}</dt>
                  <dd>{answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : null}
      {groups.map((group, index) => {
        const [first] = group;
        const jobs = first && isWork(first) ? doc[first as 'jobs' | 'projects'] : null;
        if (first && jobs) return <div key={first}>{workOf(jobs.title, first, jobs.items)}</div>;
        const inside = group.map(block);
        return inside.some(Boolean) ? (
          <section
            key={first}
            className="pr-stone"
            {...(index === about ? part('about', isPage) : {})}
          >
            <div className="pr-in">{inside}</div>
          </section>
        ) : null;
      })}
      <Stories doc={doc} isPage={isPage} level={level} />
      {main ? (
        <footer className="pr-end" {...part('contact', isPage)}>
          <div className="pr-in">
            <div>
              <Title>{doc.firstName ? `Speak with ${doc.firstName}` : 'Get in touch'}</Title>
              <Ways doc={doc} />
            </div>
            <Download href={downloadHref} />
            {foot}
          </div>
        </footer>
      ) : (
        <PlainFoot>{foot}</PlainFoot>
      )}
    </div>
  );
}
