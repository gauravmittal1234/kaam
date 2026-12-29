import {
  at,
  cityOf,
  Contact,
  Download,
  headings,
  inOrder,
  JobLines,
  Jump,
  Lines,
  listAt,
  part,
  place,
  Reach,
  Result,
  Seen,
  Skills,
  Study,
  titleOf,
  Used,
  When,
  type DesignProps,
} from './parts';
import type { WebDoc, WebJob, WebStudy } from './read';

type Stretch = { from: number | null; to: number | null } & (
  { kind: 'job'; item: WebJob } | { kind: 'study'; item: WebStudy }
);
interface Bar {
  stretch: Stretch;
  lane: number;
  /** Where it starts and how wide it is, from 0 to 100. */
  left: number;
  width: number;
}

/** Jobs and studies as one path, the newest first. Those without a year come last. */
function stretchesOf(doc: WebDoc): Stretch[] {
  const span = (start: number | null, end: number | null) => ({
    from: start,
    // A single year is drawn as that year.
    to: start === null ? null : Math.max(end ?? start + 1, start + 1 / 12),
  });
  return [
    ...(doc.jobs?.items ?? []).map((item): Stretch => ({
      kind: 'job',
      item,
      ...span(item.start, item.isNow || !item.end ? item.end : item.end + 1 / 12),
    })),
    ...(doc.studies?.items ?? []).map((item): Stretch => ({
      kind: 'study',
      item,
      ...span(item.start, item.end),
    })),
  ].sort((a, b) => (b.from ?? -1) - (a.from ?? -1));
}

/** The years as a ruler and every stretch in its place on it. Two at one time take two lanes. */
function mapOf(stretches: Stretch[], today: number) {
  const dated = stretches.filter((stretch) => stretch.from !== null).reverse();
  if (dated.length < 2) return null;
  const first = Math.floor(dated[0]!.from as number);
  const last = Math.max(today, ...dated.map((stretch) => stretch.to as number));
  const whole = Math.max(1, last - first);
  const x = (year: number) => Math.round(((year - first) / whole) * 100);
  const ends: number[] = [];
  const bars = dated.map((stretch): Bar => {
    const left = Math.min(98, x(stretch.from as number));
    const right = Math.max(left + 2, x(Math.min(last, stretch.to as number)));
    const free = ends.findIndex((end) => end <= left);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = right;
    return { stretch, lane, left, width: Math.min(100, right) - left };
  });
  const step = whole > 24 ? 5 : whole > 14 ? 3 : whole > 7 ? 2 : 1;
  const years = Array.from(
    { length: Math.floor(whole / step) + 1 },
    (_, index) => first + index * step,
  )
    .map((year) => ({ year, left: x(year) }))
    .filter(({ left }) => left <= 94);
  return { bars, years, lanes: ends.length };
}

const nameOf = ({ kind, item }: Stretch) =>
  kind === 'job' ? (item.company ?? item.title) : (item.place ?? item.title);
const roleOf = ({ kind, item }: Stretch) =>
  (kind === 'job' ? item.company : item.place) ? item.title : null;

/** The years as a line to scale. A stretch of it opens under the map. */
export function Career({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const skills = doc.skills?.proven ?? [];
  const city = cityOf(doc);
  const now = new Date();
  const stretches = stretchesOf(doc);
  const map = mapOf(stretches, now.getUTCFullYear() + now.getUTCMonth() / 12);
  const title = doc.jobs?.title ?? doc.studies?.title ?? '';
  const opened = stretches.findIndex(({ item }) => item === doc.now);

  const lines = (item: WebJob) => (
    <div className="cr-did">
      <JobLines job={item} isPage={isPage} skills={skills} />
    </div>
  );
  const career =
    stretches.length === 0 ? null : (
      <section className="cr-career" aria-labelledby={isPage ? 'career' : undefined}>
        <div className="cr-top">
          <Title id={isPage ? 'career' : undefined}>{title}</Title>
          {stretches.length > 1 && map ? (
            <p className="cr-steps wr-live">
              <button type="button" data-step="1">
                Earlier
              </button>
              <button type="button" data-step="-1">
                Later
              </button>
            </p>
          ) : null}
        </div>
        {map ? (
          <nav className="cr-map" aria-label="Career by year">
            <div className={`cr-years cr-lanes${Math.min(4, map.lanes)}`}>
              {map.bars.map(({ stretch, lane, left, width }) => (
                <Jump
                  key={stretch.item.id}
                  to={stretch.item.id}
                  isPage={isPage}
                  className={`cr-bar cr-${stretch.kind} cr-lane${Math.min(3, lane)} ${at(left, 'f')} ${at(width, 'w')}${width < 9 ? ' is-thin' : width >= 30 ? ' is-wide' : ''}`}
                  aria-label={[roleOf(stretch), nameOf(stretch), stretch.item.dates]
                    .filter(Boolean)
                    .join(', ')}
                  data-shows={
                    stretch.kind === 'job'
                      ? stretch.item.lines.flatMap((line) => line.shows).join(' ')
                      : undefined
                  }
                >
                  <b>{nameOf(stretch)}</b>
                  <span>{roleOf(stretch)}</span>
                </Jump>
              ))}
            </div>
            <ol className="cr-ruler" aria-hidden="true">
              {map.years.map(({ year, left }) => (
                <li key={year} className={at(left, 'f')}>
                  {year}
                </li>
              ))}
              <li className="cr-today">Now</li>
            </ol>
          </nav>
        ) : null}
        {map && stretches.some(({ from }) => from === null) ? (
          <p className="cr-loose">
            <span>Without dates</span>
            {stretches
              .filter(({ from }) => from === null)
              .map((stretch) => (
                <Jump key={stretch.item.id} to={stretch.item.id} isPage={isPage}>
                  {nameOf(stretch)}
                </Jump>
              ))}
          </p>
        ) : null}
        <div className="cr-panels">
          {stretches.map((stretch, index) => (
            <article
              key={stretch.item.id}
              className={`cr-panel${stretch.kind === 'job' && stretch.item.lines.length > 0 ? '' : ' is-short'}`}
              data-holds=""
              data-first={index === Math.max(0, opened) ? '' : undefined}
              {...part(stretch.item.id, isPage)}
            >
              {stretch.kind === 'job' ? (
                <>
                  <header>
                    <Item>{stretch.item.title}</Item>
                    {place(stretch.item) ? <p>{place(stretch.item)}</p> : null}
                    <When job={stretch.item} />
                    <Seen job={stretch.item} />
                    <Used job={stretch.item} skills={skills} isPage={isPage} />
                  </header>
                  {lines(stretch.item)}
                </>
              ) : (
                <header>
                  {doc.jobs && doc.studies ? <p className="cr-kind">{doc.studies.title}</p> : null}
                  <Study study={stretch.item} Item={Item} />
                  {stretch.item.dates ? <p className="wr-when">{stretch.item.dates}</p> : null}
                </header>
              )}
            </article>
          ))}
        </div>
      </section>
    );

  const isOpeningFirst = doc.order[0] === 'opening';
  const opening = doc.opening ? (
    <div className="cr-opening">
      <p>{doc.opening.first}</p>
      {doc.opening.rest.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
    </div>
  ) : null;
  // Jobs and studies are one map, where the first of the two stands.
  const careerAt = doc.order.find((name) => name === 'jobs' || name === 'studies');
  return (
    <div className="cr-page">
      <header className="cr-who">
        <div>
          <Name className="cr-name">{doc.name}</Name>
          {doc.headline ? <p className="cr-headline">{doc.headline}</p> : null}
          <p className="cr-now">
            {[
              doc.now
                ? `Now ${[doc.now.title, doc.now.company].filter(Boolean).join(' at ')}`
                : null,
              doc.worked ? `${doc.worked} of work`.replaceAll(' ', '\u00a0') : null,
              city,
            ]
              .filter(Boolean)
              .map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
          </p>
          {doc.note ? (
            <p className="cr-note">
              <span>Looking for</span> {doc.note}
            </p>
          ) : null}
          {isOpeningFirst && doc.opening ? (
            <>
              <Title className="wr-unseen">{doc.opening.title}</Title>
              {opening}
            </>
          ) : null}
          <div className="cr-reach">
            <Reach doc={doc} />
            <Download href={downloadHref} />
          </div>
          <Contact doc={doc} />
        </div>
        {doc.results.length > 0 ? (
          <div className="cr-results">
            {doc.results.map((result) => (
              <Result key={result.line.id} result={result} isPage={isPage} />
            ))}
          </div>
        ) : null}
      </header>
      {inOrder(doc, (name) => {
        if (name === 'opening' && isOpeningFirst) return null;
        if (name === 'jobs' || name === 'studies') {
          return name === careerAt ? career : null;
        }
        const list = listAt(doc, name);
        return (
          <section className={`cr-part cr-has-${list ? 'list' : name}`} {...part(name, isPage)}>
            <Title>{titleOf(doc, name)}</Title>
            <div>
              {name === 'opening' ? opening : null}
              {name === 'projects'
                ? doc.projects?.items.map((item) => (
                    <article key={item.id} className="cr-project" {...part(item.id, isPage)}>
                      <header>
                        <Item>{item.title}</Item>
                        <When job={item} />
                        <Seen job={item} />
                      </header>
                      {lines(item)}
                    </article>
                  ))
                : null}
              {name === 'skills' && doc.skills ? (
                <Skills skills={doc.skills} isPage={isPage} />
              ) : null}
              {list ? <Lines list={list} /> : null}
            </div>
          </section>
        );
      })}
      {foot}
    </div>
  );
}
