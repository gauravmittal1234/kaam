import type { ReactNode } from 'react';
import {
  at,
  briefOf,
  cameOf,
  cityOf,
  Download,
  groupsOf,
  headings,
  Highlight,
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
import {
  highlightOf,
  measureOf,
  shownOf,
  type WebChange,
  type WebCount,
  type WebJob,
  type WebLine,
  type WebPart,
} from './read';

/** As steps, each job has its words inside. With more of them each is a line over the years. */
const MOST_STEPS = 5;
/** One change or one count alone is no picture of a career. */
const ENOUGH_DRAWN = 2;
/** With fewer lines of work they are all read at a glance, and there is nothing to search. */
const ENOUGH_LINES = 10;
/** With so few jobs a step has room for what was done there. */
const FEW_STEPS = 2;
const LINES_IN_STEP = 2;
/** With no more lines than this in each of so few jobs, the steps hold all of the work. */
const ALL_IN_STEP = 3;
const MOST_PLACES = 4;
/** So many skills are read among the first facts, and need no part of their own. */
const FEW_SKILLS = 6;

type Dated = WebJob & { start: number; end: number };
const isDated = (job: WebJob): job is Dated => job.start !== null && job.end !== null;
const spanOf = (jobs: Dated[]) => ({
  from: Math.min(...jobs.map((job) => job.start)),
  to: Math.max(...jobs.map((job) => job.end)),
});

/** What a job is known for in a few words: what it changed, then how large it was. */
function factsOf(job: WebJob, counts: WebCount[], most: number, top: WebLine | null) {
  const changed = job.lines.flatMap((line) => {
    // It stands large beside the name.
    if (line === top) return [];
    const [shown, name] = [shownOf(line), measureOf(line, 48)];
    if (!shown || !name) return [];
    return [
      { text: shown.from ? line.figure : [shown.main, shown.unit].filter(Boolean).join(' '), name },
    ];
  });
  const sizes = counts
    .filter((one) => one.from === (job.company ?? job.title))
    .filter(({ text, what }) => !top || !top.text.includes(`${text} ${what}`))
    .map(({ text, what }) => ({ text, name: what }));
  return [...changed, ...sizes].slice(0, most);
}

/** The years under a chart, few enough to be read. */
function Years({ from, to }: { from: number; to: number }) {
  const step = [1, 2, 5, 10].find((each) => (to - from) / each <= 7) ?? 10;
  const years: number[] = [];
  for (let year = Math.ceil(from / step) * step; year <= to; year += step) years.push(year);
  return (
    <div className="da-line da-axis" aria-hidden="true">
      <span />
      <div>
        {years
          .map((year) => ({ year, place: ((year - from) / (to - from)) * 100 }))
          .filter(({ place }) => place >= 3 && place <= 97)
          .map(({ year, place }) => (
            <span key={year} className={at(place, 'f')}>
              {year}
            </span>
          ))}
      </div>
    </div>
  );
}

function Track({ jobs, from, to }: { jobs: Dated[]; from: number; to: number }) {
  const share = (value: number) => ((value - from) / (to - from)) * 100;
  return (
    <div className="da-track" aria-hidden="true">
      {jobs.map((job) => (
        <i
          key={job.id}
          className={`${at(share(job.start), 'f')} ${at(Math.max(1, share(job.end) - share(job.start)), 'w')}`}
        />
      ))}
    </div>
  );
}

/** The jobs from the first to the present one: wider for longer, higher for later. */
function Climb({
  jobs,
  counts,
  top,
  isWhole,
  isPage,
  Item,
}: {
  jobs: Dated[];
  counts: WebCount[];
  top: WebLine | null;
  /** Every line stands in its step, and the jobs are told nowhere else. */
  isWhole: boolean;
  isPage: boolean;
  Item: 'h3' | 'h4';
}) {
  const steps = [...jobs].sort((a, b) => a.start - b.start);
  const longest = Math.max(...steps.map((job) => job.end - job.start));
  return (
    <div className={`da-climb is-${steps.length}`}>
      {steps.map((job, index) => {
        const height = 24 + (76 * (index + 1)) / steps.length;
        const step = `da-step is-${index + 1 + MOST_STEPS - steps.length} ${at(height, 'h')} ${at(((job.end - job.start) / longest) * 100, 'w')}`;
        if (isWhole)
          return (
            <article key={job.id} className={step} {...(isPage ? { id: job.id } : {})}>
              <Item>{job.title}</Item>
              {place(job) ? (
                <p className="da-company">
                  <Logo job={job} />
                  {place(job)}
                </p>
              ) : null}
              <JobLines job={job} isPage={isPage} />
              <small>{[job.dates, job.length].filter(Boolean).join(', ')}</small>
            </article>
          );
        const lines =
          steps.length <= FEW_STEPS
            ? job.lines.filter((line) => line !== top).slice(0, LINES_IN_STEP)
            : [];
        const facts = lines.length > 0 ? [] : factsOf(job, counts, index, top);
        return (
          <button
            key={job.id}
            type="button"
            data-job={job.id}
            aria-pressed="false"
            className={step}
          >
            <Item>{job.title}</Item>
            {job.company ? <span className="da-company">{job.company}</span> : null}
            {lines.length > 0 ? (
              <span className="da-did">
                {lines.map((line) => (
                  <span key={line.id}>
                    <Words line={line} />
                  </span>
                ))}
              </span>
            ) : null}
            {facts.length > 0 ? (
              <span className="da-facts">
                {facts.map(({ text, name }) => (
                  <span key={name}>
                    <b>{text}</b> {name}
                  </span>
                ))}
              </span>
            ) : null}
            <small>{[Math.floor(job.start), job.length].filter(Boolean).join(', ')}</small>
          </button>
        );
      })}
    </div>
  );
}

function Slope({ change, Item }: { change: WebChange; Item: 'h3' | 'h4' }) {
  const most = Math.max(change.from, change.to);
  const height = (value: number) => 100 - (value / most) * 58;
  const [first, last] = [height(change.from), height(change.to)];
  const { line, job } = change.result;
  return (
    <li>
      <div className="da-slope" role="img" aria-label={line.text}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`0,100 0,${first} 100,${last} 100,100`} />
          <line x1="0" y1={first} x2="100" y2={last} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className={`da-was ${at(first, 'f')}`}>{change.was ?? 'Before'}</span>
        <span className={`da-is ${at(Math.min(first, last), 'f')}`}>
          {change.is}
          {change.unit ? <small> {change.unit}</small> : null}
        </span>
      </div>
      <Item>{change.name}</Item>
      <p>{job.company ?? job.title}</p>
    </li>
  );
}

const GAP = 13;
/** One dot for each. A dashed line with no length and round ends is a row of dots. */
function Dots({ count }: { count: WebCount }) {
  const perRow = count.size > 150 ? 22 : count.size >= 40 ? 12 : 5;
  const rows = Math.ceil(count.size / perRow);
  const [width, height] = [Math.min(count.size, perRow) * GAP - 3, rows * GAP - 3];
  const path = Array.from({ length: rows }, (_, row) => {
    const here = Math.min(perRow, count.size - row * perRow);
    return `M5 ${row * GAP + 5}h${(here - 1) * GAP + 0.1}`;
  }).join('');
  return (
    <li>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <path d={path} strokeDasharray={`0 ${GAP}`} />
      </svg>
      <b>{count.text}</b>
      <span>{count.what}</span>
    </li>
  );
}

/** The figure of a line above it, large. The line itself says it to who listens. */
function Large({ line }: { line: WebLine }) {
  const shown = shownOf(line);
  if (!shown) return null;
  return (
    <p className="da-large" aria-hidden="true">
      {shown.from ? line.figure : shown.main}
      {!shown.from && shown.unit ? <small> {shown.unit}</small> : null}
    </p>
  );
}

const linesIn = (jobs: WebJob[]) => jobs.reduce((sum, job) => sum + job.lines.length, 0);

/**
 * For someone whose numbers speak: the career as steps, what changed as lines from before to after,
 * how large it was as dots, and every line of work to search and filter. Each drawing is made from
 * a figure in the resume, and one that has none is not there.
 */
export function Data({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const main = mainContact(doc);
  const summary = summaryOf(doc);
  const jobs = doc.jobs?.items ?? [];
  const projects = doc.projects?.items ?? [];
  const dated = jobs.filter(isDated);
  const { from, to } = spanOf(dated);
  const isShort =
    jobs.length <= FEW_STEPS && jobs.every((job) => job.lines.length <= ALL_IN_STEP && !job.link);
  const hasCareer =
    jobs.length > 0 && dated.length === jobs.length && to > from && (jobs.length > 1 || isShort);
  const isWhole = hasCareer && isShort;
  // The work that is told line by line further down.
  const all = isWhole ? projects : [...jobs, ...projects];
  const changes = doc.changes.length >= ENOUGH_DRAWN ? doc.changes : [];
  const counts = doc.counts.length >= ENOUGH_DRAWN ? doc.counts : [];
  const skills = doc.skills?.proven ?? [];
  const usedIn = (key: string) => dated.filter((job) => job.shows.includes(key));
  const isDrawn = hasCareer && !isWhole && skills.length > 2;
  const groups = groupsOf(summary.order);
  const [work] = doc.order.filter((name) => name === 'jobs' || name === 'projects');
  const isLong = linesIn(all) >= ENOUGH_LINES;
  // Before a first job their study has its own part, and what they know stands with the first facts.
  const isFirstJob = jobs.length === 0;
  const names = [...skills.map((skill) => skill.name), ...(doc.skills?.others ?? [])];
  const hasGood = doc.good.length > 0;
  const facts: [string, string][] = hasGood
    ? doc.good.map(({ what, proof }) => [what, proof])
    : // The city stands under the name.
      briefOf(doc, { hasCity: false }).filter(([title]) => !isFirstJob || title !== 'Education');
  const isNamed = isFirstJob && !hasGood && names.length > 0;
  if (isNamed) facts.unshift(['Skills', names.slice(0, FEW_SKILLS).join(', ')]);
  // Their best figure stands large beside the name, and with a photo only when nothing is drawn.
  const isBare = !hasCareer && changes.length === 0 && counts.length === 0;
  const top = (isBare || !doc.photo) && doc.top && highlightOf(doc.top) ? doc.top : null;
  const isCards = isFirstJob && projects.length > 1;
  // Side by side, the project with the figure is the large one and holds it. On a phone the cards
  // are further down, and it stands under the name.
  const large = isCards ? top : null;
  const best = top ? (
    <Highlight result={top} className={`da-top${large ? ' is-on-phone' : ''}`} />
  ) : null;
  const said = doc.photo || (top && !large) ? null : saidOf(doc, !hasGood);
  const past = doc.photo || (top && !large) ? [] : pathOf(doc, MOST_PLACES);
  const hasWords = said !== null || past.length > 0;
  const lead = leadsOf(doc, said, !hasGood);
  const workTitle = isFirstJob || isWhole ? (doc.projects?.title ?? '') : 'All work';
  const nav: [string, string][] = [
    ...(hasCareer ? [['career', 'Career'] as [string, string]] : []),
    ...(changes.length > 0 ? [['results', 'Results'] as [string, string]] : []),
    ...(doc.stories.length > 0 ? [['stories', 'Stories'] as [string, string]] : []),
    ...(work && all.length > 0 ? [['work', workTitle] as [string, string]] : []),
    ...(main ? [['contact', 'Contact'] as [string, string]] : []),
  ];

  const hasNumbers = all.some((job) => job.lines.some((line) => line.figure));
  const allWork = (
    <section key="work" className="da-sec" {...part('work', isPage)}>
      <div className="da-in">
        <div className="da-tools">
          <Title>{workTitle}</Title>
          {isLong ? (
            <div className="wr-live">
              <input
                type="search"
                data-search=""
                placeholder="Search this resume"
                aria-label="Search this resume"
              />
              {hasNumbers ? (
                <button type="button" data-numbers="" aria-pressed="false">
                  With numbers
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        {all.length > 0 ? (
          <p className={`da-said wr-live${isLong ? '' : ' is-short'}`}>
            {isLong ? (
              <span
                aria-live="polite"
                data-said="always"
                data-one="line of work"
                data-many="lines of work"
              />
            ) : null}
            <button type="button" data-all="" hidden>
              Show all
            </button>
          </p>
        ) : null}
        <div
          className={`da-all${isCards ? ' is-cards' : ''}${large ? ` has-large is-${Math.min(projects.length, 4)}` : ''}`}
        >
          {all.map((job) => (
            <article
              key={job.id}
              className={`da-job${job === large?.job ? ' is-large' : ''}`}
              data-group={job.id}
              {...(isPage ? { id: job.id } : {})}
            >
              {large && job === large.job ? <Large line={large.line} /> : null}
              <div>
                <Item>{job.title}</Item>
                <p>
                  <Logo job={job} />
                  {place(job) !== job.link?.text ? place(job) : null}
                </p>
                <p>{[job.dates, job.length].filter(Boolean).join(', ')}</p>
              </div>
              <div>
                <JobLines job={job} isPage={isPage} />
                <Seen job={job} />
              </div>
            </article>
          ))}
          <p className="da-none" data-none="" hidden>
            Nothing here matches. Try another word.
          </p>
        </div>
      </div>
    </section>
  );

  const skillChart = doc.skills ? (
    <section key="skills" className="da-sec" {...part('skills', isPage)}>
      <div className="da-in">
        <Title>Skills, and when they were used</Title>
        <p className="da-sub wr-live">Press a skill to read the work that shows it.</p>
        <div className="da-lines">
          {skills.map((skill) => (
            <div key={skill.key} className="da-line">
              <button type="button" data-skill={skill.key} aria-pressed="false">
                {skill.name}
              </button>
              <Track jobs={usedIn(skill.key)} from={from} to={to} />
            </div>
          ))}
          <Years from={from} to={to} />
        </div>
        {doc.skills.others.length > 0 ? (
          <p className="da-sub">Also: {doc.skills.others.join(', ')}</p>
        ) : null}
      </div>
    </section>
  ) : null;

  const block = (name: WebPart): ReactNode => {
    const one = (title: string, inside: ReactNode) => (
      <div key={name} className="da-block">
        <Item>{title}</Item>
        {inside}
      </div>
    );
    if (name === 'opening' && doc.opening) {
      if (said?.from === 'opening' && doc.opening.rest.length === 0) return null;
      return one(
        doc.opening.title,
        <div>
          {(said?.from === 'opening' ? doc.opening.rest : doc.opening.whole).map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>,
      );
    }
    if (name === 'skills' && doc.skills) {
      const isSeen = isNamed && names.length <= FEW_SKILLS;
      return names.length > 0 && !isSeen ? one(doc.skills.title, <p>{names.join(', ')}</p>) : null;
    }
    if (name === 'studies' && doc.studies)
      return one(
        doc.studies.title,
        <ul className="da-studies">
          {doc.studies.items.map((study) => (
            <li key={study.id}>
              <b>{study.title}</b>
              {study.place ? <span>{study.place}</span> : null}
              <span>{[study.dates, study.marks].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>,
      );
    const list = listAt(doc, name);
    return list ? one(list.title, <Lines list={list} />) : null;
  };
  /** The skills have a chart of their own, so what stands around them is not one group with them. */
  const split = groups.flatMap((group): WebPart[][] => {
    const at = isDrawn ? group.indexOf('skills') : -1;
    return at < 0 ? [group] : [group.slice(0, at), ['skills'], group.slice(at + 1)];
  });

  return (
    <div className="da" data-filter="">
      <header className="da-head">
        <div className="da-in">
          <Jump to="top" isPage={isPage} className="da-me">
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
        className={`da-in da-who${doc.photo ? ' has-photo' : top && !large ? ' has-top' : hasWords ? ' has-words' : ''}`}
        {...part('top', isPage)}
      >
        <div>
          <Name>{doc.name}</Name>
          <p className="da-role">
            {doc.now?.title ?? doc.headline}
            <span>{[doc.now?.company, cityOf(doc)].filter(Boolean).join(', ')}</span>
          </p>
          {lead.map((text, index) => (
            <p key={index} className="da-lead">
              {text}
            </p>
          ))}
          {doc.note && doc.good.length > 0 ? (
            <p className="da-lead">Looking for: {doc.note}</p>
          ) : null}
          <div className="da-do">
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
          {doc.photo || large ? best : null}
          {facts.length > 0 ? (
            <dl className={`da-three${hasGood ? '' : ' is-rows'}`}>
              {facts.map(([title, text]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  {text ? <dd>{text}</dd> : null}
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        {doc.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- the page is one plain document
          <img src={doc.photo} alt={doc.name} width={1200} height={1200} />
        ) : top && !large ? (
          best
        ) : hasWords ? (
          <div className="da-beside">
            {said ? (
              <p className={`da-say${said.text.length > 90 ? ' is-long' : ''}`}>{said.text}</p>
            ) : null}
            {past.length > 0 ? (
              <ul>
                {past.map((row, index) => (
                  <li key={index}>
                    <b>{row.name}</b>
                    <span>{row.when}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      {hasCareer ? (
        <section className="da-sec" {...part('career', isPage)}>
          <div className="da-in">
            <Title>
              {doc.counted && !doc.isWorkedSaid ? `${doc.counted} of work` : 'The work'}
              {dated.length === 1
                ? null
                : dated.length <= MOST_STEPS
                  ? ', step by step'
                  : ', year by year'}
            </Title>
            {dated.length <= MOST_STEPS ? (
              <>
                {dated.length > 1 ? (
                  <p className="da-sub">
                    Wider means longer. <span className="da-on-wide">Higher means later.</span>
                    <span className="da-on-phone">Latest first.</span>
                    {isWhole ? null : (
                      <span className="wr-live"> Press a step to read that job.</span>
                    )}
                  </p>
                ) : null}
                <Climb
                  jobs={dated}
                  counts={doc.counts}
                  top={top?.line ?? null}
                  isWhole={isWhole}
                  isPage={isPage}
                  Item={Item}
                />
              </>
            ) : (
              <>
                <p className="da-sub wr-live">Press a job to read it.</p>
                <div className="da-lines is-jobs">
                  {dated.map((job) => (
                    <div key={job.id} className="da-line">
                      <button type="button" data-job={job.id} aria-pressed="false">
                        {job.title}
                        {job.company ? <span>{job.company}</span> : null}
                      </button>
                      <Track jobs={[job]} from={from} to={to} />
                    </div>
                  ))}
                  <Years from={from} to={to} />
                </div>
              </>
            )}
          </div>
        </section>
      ) : null}
      {changes.length > 0 ? (
        <section className="da-sec" {...part('results', isPage)}>
          <div className="da-in">
            <Title>What changed</Title>
            <p className="da-sub">Before on the left, after on the right.</p>
            <ul className={`da-slopes is-${changes.length}`}>
              {changes.map((change) => (
                <Slope key={change.result.line.id} change={change} Item={Item} />
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {counts.length > 0 ? (
        <section className="da-sec">
          <div className="da-in">
            <Title>How big it was</Title>
            <p className="da-sub">One dot is one. Every number is from the resume.</p>
            <ul className="da-dots">
              {counts.map((count) => (
                <Dots key={`${count.text} ${count.what}`} count={count} />
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {doc.stories.length > 0 ? (
        <section className="da-sec" {...part('stories', isPage)}>
          <div className="da-in">
            <Title>The stories behind the numbers</Title>
            <div className={`da-stories is-${Math.min(4, doc.stories.length)}`}>
              {doc.stories.map((story) => (
                <StoryLink key={story.id} story={story} isPage={isPage} className="da-story">
                  <StoryFace story={story} />
                  <b>{story.title}</b>
                  <span>{cameOf(story) ?? story.line}</span>
                </StoryLink>
              ))}
            </div>
          </div>
        </section>
      ) : null}
      {doc.how.length > 0 || doc.video ? (
        <section className="da-sec">
          <div className="da-in">
            <div className="da-tools">
              <Title>How I work</Title>
              <Video doc={doc} />
            </div>
            {doc.how.length > 0 ? (
              <dl className="da-how">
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
      {split.map((group) => {
        const [name] = group;
        if (name === 'jobs' || name === 'projects')
          return name === work && all.length > 0 ? allWork : null;
        if (name === 'skills' && isDrawn) return skillChart;
        const inside = group.map(block).filter(Boolean);
        return inside.length > 0 ? (
          <section key={name} className="da-sec">
            <div className={`da-in da-blocks${inside.length === 1 ? ' is-one' : ''}`}>{inside}</div>
          </section>
        ) : null;
      })}
      <Stories doc={doc} isPage={isPage} level={level} />
      {main ? (
        <footer className="da-end" {...part('contact', isPage)}>
          <div className="da-in">
            <Title>{doc.firstName ? `Talk to ${doc.firstName}` : 'Get in touch'}</Title>
            <Ways doc={doc} />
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
