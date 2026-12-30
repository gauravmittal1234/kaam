import {
  at,
  cityOf,
  CompanyMark,
  Download,
  Drawn,
  Ending,
  Figure,
  headings,
  inOrder,
  JobLines,
  jobsOf,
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
  Result,
  Seen,
  Study,
  titleOf,
  Ways,
  When,
  Words,
  type DesignProps,
} from './parts';
import { strongest, type WebDoc, type WebJob, type WebStudy } from './read';

interface Step {
  /** Where it starts and ends on the line of years, from 0 to 100. */
  from: number;
  to: number;
  /** How high it stands, from 0 to 100. */
  height: number;
}
interface JobStep extends Step {
  job: WebJob;
  /** 1 for the oldest job to 4 for the newest: the colour of the ground. */
  tone: number;
}

/** A study is a low step before the climb, and every job stands above it. */
const STUDY_HEIGHT = 23;
const [LOWEST, HIGHEST] = [40, 100];

/** The years as ground: jobs as steps with their real lengths, as high as their titles say. */
function mapOf(doc: WebDoc, today: number) {
  const jobs = (doc.jobs?.items ?? [])
    .filter((job): job is WebJob & { start: number } => job.start !== null)
    .sort((a, b) => a.start - b.start);
  const studies = (doc.studies?.items ?? [])
    .filter((study): study is WebStudy & { start: number } => study.start !== null)
    .sort((a, b) => a.start - b.start);
  if (jobs.length + studies.length === 0) return null;
  const endOf = ({ start, end }: { start: number; end: number | null }) =>
    Math.min(today, Math.max(end === null ? start + 1 : end + 1 / 12, start + 1 / 12));
  const first = Math.floor(Math.min(...[...jobs, ...studies].map(({ start }) => start)));
  const last = Math.max(...[...jobs, ...studies].map(endOf), first + 1);
  const x = (year: number) => Math.round(((year - first) / (last - first)) * 100);

  const heights = jobs.map((job) => job.height);
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  // Two jobs of one level do not stand at one height: the later one is a little higher, by less than
  // what is left to the next level, so the ground still says which title is the higher one.
  const levels = [...new Set(heights)].sort((a, b) => a - b);
  const [floor, roof] = high === low ? [56, 80] : [LOWEST, HIGHEST];
  const heightOf = (job: WebJob) => {
    const same = jobs.filter(({ height }) => height === job.height);
    const base =
      high === low ? floor : floor + ((job.height - low) / (high - low)) * (roof - floor);
    const above = levels[levels.indexOf(job.height) + 1];
    const isTop = above === undefined;
    const room = isTop
      ? (roof - floor) * (high === low ? 1 : 0.24)
      : ((above - job.height) / (high - low)) * (roof - floor) * 0.6;
    const share =
      same.length < 2 ? (isTop ? 1 : 0) : same.indexOf(job as never) / (same.length - 1);
    // The top level ends at the roof, and the others begin at their own height.
    return Math.round(isTop && high !== low ? base - room * (1 - share) : base + room * share);
  };

  // One job at a time makes the ground. What was done beside it lies under the line of years.
  const steps: JobStep[] = [];
  const beside: (Step & { job: WebJob })[] = [];
  for (const job of jobs) {
    const [from, to] = [Math.min(98, x(job.start)), Math.max(x(job.start) + 2, x(endOf(job)))];
    const before = steps.at(-1);
    const step = { job, from, to: Math.min(100, to), height: heightOf(job), tone: 1 };
    // A month or two into the next job is a handover, and not two jobs at one time.
    if (before && from < before.to - 2) beside.push(step);
    // Nor is a month between two jobs a gap that could be seen at this size.
    else steps.push(before && from < before.to + 2 ? { ...step, from: before.to } : step);
  }
  steps.forEach((step, index) => {
    step.tone = steps.length < 2 ? 4 : Math.round((index / (steps.length - 1)) * 3) + 1;
  });
  const learned = studies.map((study) => {
    const from = Math.min(97, x(study.start));
    const end = Math.min(100, Math.max(from + 3, x(endOf(study))));
    const to = steps.find((step) => Math.abs(step.from - end) < 3)?.from ?? end;
    return {
      study,
      from,
      to,
      height: steps.length > 0 ? STUDY_HEIGHT : 60,
      isHidden: steps.some((step) => step.from < to - 1 && step.to > from + 1),
    };
  });
  const whole = last - first;
  const every = whole > 24 ? 5 : whole > 12 ? 2 : 1;
  const years = Array.from({ length: Math.floor(whole / every) + 1 }, (_, index) => ({
    year: first + index * every,
    left: x(first + index * every),
  })).filter(({ left }) => left <= 95);
  // Where a job stands on the line of years, for whatever else is drawn on the same years.
  const spans = new Map(
    [...steps, ...beside.map((step) => ({ ...step, tone: 2 }))].map((step) => [step.job, step]),
  );
  return { steps, beside, learned, years, spans };
}

/** The outline of one step. It meets its neighbours halfway, so the ground is one smooth line. */
function outline(step: Step, before: Step | undefined, after: Step | undefined): string {
  const y = (height: number) => (100 - height).toFixed(1);
  const bend = Math.min(1.6, (step.to - step.from) / 2.5);
  const isJoined = (other: Step | undefined, edge: number, end: 'from' | 'to') =>
    other !== undefined && Math.abs(other[end] - edge) < 1.5;
  const left = isJoined(before, step.from, 'to') ? (before!.height + step.height) / 2 : 0;
  const right = isJoined(after, step.to, 'from') ? (after!.height + step.height) / 2 : step.height;
  return [
    `M${step.from} 100V${y(left)}`,
    `Q${step.from + bend * 0.3} ${y(step.height)} ${step.from + bend} ${y(step.height)}`,
    `H${step.to - bend}`,
    `Q${step.to - bend * 0.3} ${y(step.height)} ${step.to} ${y(right)}`,
    'V100Z',
  ].join('');
}

/** How much of a label a step has room for. What does not fit is left out, never cut. */
function roomOf(step: Step, words: (string | null)[]): 'all' | 'some' | 'none' {
  const longest = Math.max(
    ...words
      .filter((text) => text !== null)
      .flatMap((text) => text.split(/[\s-]/).map((w) => w.length)),
  );
  const width = step.to - step.from;
  return width >= Math.max(10, longest * 0.88 + 2.5) ? 'all' : width >= 5 ? 'some' : 'none';
}

/** The career is the picture: a climb drawn to scale. Each step leads to the story of that job. */
export function Career({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const now = new Date();
  const map = mapOf(doc, now.getUTCFullYear() + now.getUTCMonth() / 12);
  const more = doc.opening
    ? [...(doc.statement?.from === 'opening' ? [] : [doc.opening.first]), ...doc.opening.rest]
    : [];
  const facts = [cityOf(doc), doc.worked ? `${doc.worked} of work` : null].filter(Boolean);

  const ground = (isSmall: boolean) =>
    map ? (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {map.learned.map((step, index) => (
          <path
            key={step.study.id}
            className="cr-ground-0"
            d={outline(
              step,
              map.learned[index - 1],
              map.learned[index + 1] ?? map.steps.find(({ from }) => Math.abs(from - step.to) < 2),
            )}
          />
        ))}
        {map.steps.map((step, index) => (
          <path
            key={step.job.id}
            className={`cr-ground-${step.tone}`}
            data-ground={isSmall ? undefined : step.job.id}
            d={outline(
              step,
              map.steps[index - 1] ?? map.learned.find(({ to }) => Math.abs(to - step.from) < 2),
              map.steps[index + 1],
            )}
          />
        ))}
      </svg>
    ) : null;

  // Before the first job there is no climb yet, so what they did elsewhere stands in the sky.
  const early =
    map?.steps.length === 0 || !map
      ? strongest([...(doc.jobs?.items ?? []), ...(doc.projects?.items ?? [])]).slice(0, 3)
      : [];

  // With open sky before it, a step too short for its name has the name beside it.
  const isOut = (step: JobStep) =>
    roomOf(step, [step.job.company, step.job.title]) !== 'all' &&
    (map?.steps[map.steps.indexOf(step) - 1]?.to ?? 0) <= step.from - 20;
  const isNarrow = (step: JobStep) =>
    roomOf(step, [step.job.company, step.job.title]) !== 'all' && !isOut(step);

  const picture = map ? (
    <nav className="cr-map" aria-label="Career by year">
      <div className="cr-land">
        {ground(false)}
        {map.learned.map((step) => (
          <Jump
            key={step.study.id}
            to={step.study.id}
            isPage={isPage}
            className={`cr-step cr-tone-0 ${at(step.from, 'f')} ${at(step.to - step.from, 'w')} ${at(step.height, 'h')} has-${step.isHidden && step.to - step.from < 30 ? 'none' : roomOf(step, [step.study.title])}${step.to - step.from < 14 ? ' is-short' : ''}`}
          >
            <span className="cr-label">
              <b>{step.study.title}</b>
              {step.study.dates ? <small>{step.study.dates}</small> : null}
            </span>
          </Jump>
        ))}
        {map.steps.map((step) => {
          const best = strongest([step.job])[0];
          const room = roomOf(step, [step.job.company, step.job.title]);
          return (
            <Jump
              key={step.job.id}
              to={step.job.id}
              isPage={isPage}
              className={`cr-step${step.from > 62 ? ' is-late' : ''} cr-tone-${step.tone} ${at(step.from, 'f')} ${at(step.to - step.from, 'w')} ${at(step.height, 'h')} has-${isOut(step) ? 'out' : room}${step.to - step.from >= 17 ? ' is-wide' : ''}${step.height < 45 ? ' is-low' : ''}`}
              data-shows={step.job.shows.join(' ') || undefined}
            >
              <CompanyMark job={step.job} />
              <span className="cr-label">
                <b>{step.job.title}</b>
                {step.job.company ? <span>{step.job.company}</span> : null}
                {step.job.dates ? <small>{step.job.dates}</small> : null}
              </span>
              {best ? <Figure line={best.line} /> : null}
            </Jump>
          );
        })}
      </div>
      <ol className="cr-ruler" aria-hidden="true">
        {map.years.map(({ year, left }) => (
          <li key={year} className={at(left, 'f')}>
            {year}
          </li>
        ))}
      </ol>
      {/* A job too short for its name on the map has it here, under the same colour. */}
      {map.steps.some(isNarrow) ? (
        <div className="cr-named">
          {map.steps.filter(isNarrow).map((step) => (
            <Jump key={step.job.id} to={step.job.id} isPage={isPage}>
              <i className={`cr-tone-${step.tone}`} />
              <span>
                <b>{step.job.title}</b>
                {[step.job.company, step.job.dates].filter(Boolean).join(', ')}
              </span>
            </Jump>
          ))}
        </div>
      ) : null}
      {map.beside.length > 0 ? (
        <div className={`cr-beside cr-beside-${Math.min(3, map.beside.length)}`}>
          {map.beside.map((step) => (
            <Jump
              key={step.job.id}
              to={step.job.id}
              isPage={isPage}
              className={`${at(step.from, 'f')} ${at(step.to - step.from, 'w')}`}
            >
              <b>{step.job.title}</b>
              {step.job.company ? ` ${step.job.company}` : null}
            </Jump>
          ))}
        </div>
      ) : null}
    </nav>
  ) : null;

  const story = (job: WebJob) => {
    const best = strongest([job]).map(({ line }) => line);
    const stop = map?.steps.find((step) => step.job === job);
    return (
      <article
        key={job.id}
        className="cr-story"
        data-holds=""
        data-stop={stop ? Math.round((stop.from + stop.to) / 2) : undefined}
        {...part(job.id, isPage)}
      >
        <header>
          <CompanyMark job={job} />
          <Item>{job.title}</Item>
          {place(job) ? <p>{place(job)}</p> : null}
          <When job={job} />
          <Seen job={job} />
        </header>
        {job.lines.length > 0 ? (
          <div className="cr-did">
            {best.length > 0 ? (
              <ul className="cr-best">
                {best.map((line) => (
                  <li key={line.id} {...lineOf(line, isPage)}>
                    <Figure line={line} />
                    <Drawn line={line} />
                    <p>
                      <Words line={line} skills={skills} />
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            <JobLines job={job} isPage={isPage} skills={skills} without={best} />
          </div>
        ) : null}
      </article>
    );
  };

  // Every skill as bands on the same years and in the same colours as the map above it.
  const bands =
    skills.length > 0 ? (
      <div className="cr-bands">
        {map && map.steps.length > 0 ? (
          <div className="cr-over" aria-hidden="true">
            <div>{ground(true)}</div>
            <ol className="cr-ruler">
              {map.years.map(({ year, left }) => (
                <li key={year} className={at(left, 'f')}>
                  {year}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <ul className="wr-own">
          {skills.map((skill) => {
            const used = jobsOf(skill);
            const drawn = used.flatMap((job) => map?.spans.get(job) ?? []);
            return (
              <li key={skill.key} data-shows={skill.key}>
                <Lens skill={skill} isPage={isPage} />
                <span className={`wr-own-more cr-at${drawn.length > 0 ? '' : ' is-alone'}`}>
                  {placesOf([skill])
                    .map((job) => job.company ?? job.title)
                    .join(', ')}
                </span>
                <span className="wr-own-more cr-track" aria-hidden="true">
                  {drawn.map(({ job, from, to, tone }) => {
                    // The name stands in its band, or after it where the band is too short.
                    const next = Math.min(
                      100,
                      ...drawn.map((step) => step.from).filter((start) => start > from),
                    );
                    const label = to - from >= 13 ? 'is-in' : next - to >= 16 ? 'is-after' : null;
                    return (
                      <i
                        key={job.id}
                        className={`cr-tone-${tone} ${at(from, 'f')} ${at(to - from, 'w')}`}
                      >
                        {label ? <span className={label}>{job.company ?? job.title}</span> : null}
                      </i>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    ) : null;

  return (
    <div className="cr-page">
      <header className={`cr-sky${map ? '' : ' has-no-map'}`}>
        <div className="cr-who">
          <Person doc={doc} />
          <div>
            <Name className="cr-name">{doc.name}</Name>
            {doc.headline && doc.statement?.from !== 'headline' ? (
              <p className="cr-headline">{doc.headline}</p>
            ) : null}
          </div>
          <div className="cr-reach">
            <Ways doc={doc} />
            <Download href={downloadHref} />
            <Reach doc={doc} />
          </div>
        </div>
        <div className="cr-say">
          {doc.statement ? (
            <p
              className={`cr-statement ${doc.statement.text.length > 110 ? 'is-long' : doc.statement.text.length > 60 ? 'is-mid' : 'is-short'}`}
            >
              {doc.statement.text}
            </p>
          ) : null}
          {facts.length > 0 || doc.note ? (
            <p className="cr-facts">
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
              {doc.note ? <span>Looking for: {doc.note}</span> : null}
            </p>
          ) : null}
        </div>
        {early.length > 0 ? (
          <div className="cr-early">
            {early.map((result) => (
              <Result key={result.line.id} result={result} isPage={isPage} hasChart={false} />
            ))}
          </div>
        ) : null}
        {picture}
      </header>
      {map && map.steps.length > 1 ? (
        <div className="cr-strip wr-live" aria-hidden="true">
          <div>
            {ground(true)}
            <i data-marker="" />
          </div>
        </div>
      ) : null}

      <div className="cr-body">
        {inOrder(doc, (name) => {
          if (name === 'opening' && more.length === 0) return null;
          const list = listAt(doc, name);
          return (
            <section className={`cr-part cr-${list ? 'list' : name}`} {...part(name, isPage)}>
              <Title className={name === 'opening' || name === 'jobs' ? 'wr-unseen' : undefined}>
                {titleOf(doc, name)}
              </Title>
              {name === 'opening' ? more.map((text) => <p key={text}>{text}</p>) : null}
              {name === 'jobs' ? doc.jobs?.items.map(story) : null}
              {name === 'projects' ? (
                <div className="cr-projects-in">
                  {doc.projects?.items.map((job) => (
                    <Project key={job.id} job={job} isPage={isPage} skills={skills} Item={Item} />
                  ))}
                </div>
              ) : null}
              {name === 'skills' && doc.skills ? (
                <>
                  {bands}
                  <OtherSkills doc={doc} />
                </>
              ) : null}
              {name === 'studies' ? (
                <div className="cr-studies-in">
                  {doc.studies?.items.map((study) => (
                    <article key={study.id} {...part(study.id, isPage)}>
                      <Study study={study} Item={Item} />
                      {study.dates ? <p className="wr-when">{study.dates}</p> : null}
                    </article>
                  ))}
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
