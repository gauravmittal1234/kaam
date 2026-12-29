import type { ReactNode } from 'react';
import {
  Big,
  Contact,
  Copy,
  Download,
  figureSize,
  headings,
  inOrder,
  Jump,
  lettersOf,
  Line,
  Lines,
  listAt,
  mainContact,
  part,
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';
import { chartOf, cutFigure, type Chart, type WebDoc, type WebJob } from './read';

/** A story told in small charts, each drawn from a figure in the person's own line. */
export function Numbers({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  return (
    <div className="nu-page">
      <header className="nu-top">
        <div className="nu-who">
          <Name className={`nu-name ${lettersOf(longestOf(doc.words))}`}>{doc.name}</Name>
          {doc.headline ? <p className="nu-headline">{doc.headline}</p> : null}
        </div>
        <div className="nu-ways">
          <Download href={downloadHref} className="nu-button" />
          <Contact doc={doc} className="nu-contact" />
          {doc.note ? <p>{doc.note}</p> : null}
        </div>
      </header>
      <Years doc={doc} />
      {inOrder(doc, (name) => {
        const list = listAt(doc, name);
        if (name === 'opening' && doc.opening)
          return (
            <section className="nu-opening" {...part(name, isPage)}>
              <Title className="nu-title">{doc.opening.title}</Title>
              <div>
                <p className="nu-first">{doc.opening.first}</p>
                {doc.opening.rest.map((text, index) => (
                  <p key={index} className="nu-more">
                    {text}
                  </p>
                ))}
              </div>
            </section>
          );
        if ((name === 'jobs' || name === 'projects') && doc[name])
          return (
            <section className="nu-part" {...part(name, isPage)}>
              <Title className="nu-title">{doc[name].title}</Title>
              {doc[name].items.map((job, index) => {
                const { plates, plain } = platesOf(job);
                return (
                  <article key={index} className="nu-job" {...part(`${name}-${index + 1}`, isPage)}>
                    <div className="nu-about">
                      <Item className="nu-role">{job.title}</Item>
                      {place(job) ? <p>{place(job)}</p> : null}
                      {job.dates ? <p className="nu-mono">{job.dates}</p> : null}
                      <Seen job={job} className="nu-link" />
                    </div>
                    <div className="nu-told">
                      {plates.length > 0 ? (
                        <ul className={`nu-plates is-${Math.min(plates.length, 4)}`}>
                          {plates.map((plate, at) => (
                            <li key={at} data-draw="">
                              <p
                                className={`nu-big is-${figureSize(plate.figure)}`}
                                aria-hidden="true"
                                data-count=""
                              >
                                <Big figure={plate.figure} />
                              </p>
                              <Picture chart={plate.chart} figure={plate.figure} />
                              <p className="nu-said">
                                <Line text={plate.text} />
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <Points points={plain} className="nu-points" />
                    </div>
                  </article>
                );
              })}
            </section>
          );
        if (name === 'skills' && doc.skills)
          return (
            <section className="nu-side" {...part(name, isPage)}>
              <Title className="nu-title">{doc.skills.title}</Title>
              <ul className="nu-skills">
                {doc.skills.names.map((skill, index) => (
                  <li key={index}>{skill}</li>
                ))}
              </ul>
            </section>
          );
        if (name === 'studies' && doc.studies)
          return (
            <section className="nu-side" {...part(name, isPage)}>
              <Title className="nu-title">{doc.studies.title}</Title>
              <div className="nu-studies">
                {doc.studies.items.map((study, index) => (
                  <div key={index}>
                    <p className="nu-role">{study.title}</p>
                    {study.place ? <p>{study.place}</p> : null}
                    {study.dates || study.marks ? (
                      <p className="nu-mono">
                        {[study.dates, study.marks].filter(Boolean).join(', ')}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          );
        return list ? (
          <section className="nu-side" {...part(name, isPage)}>
            <Title className="nu-title">{list.title}</Title>
            <Lines list={list} className="nu-lines" />
          </section>
        ) : null;
      })}
      <footer className="nu-end">
        {reach ? (
          <div className={`nu-write wr-end ${lettersOf(reach.text)}`}>
            <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
              {reach.text}
            </a>
            {reach.kind === 'link' ? null : <Copy text={reach.text} className="nu-copy" />}
          </div>
        ) : null}
        {foot}
      </footer>
    </div>
  );
}

const longestOf = (words: string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '');

/** The lines of a job that can be drawn, and those that are only read. */
function platesOf(job: WebJob) {
  const plates: { figure: string; text: string; chart: Chart }[] = [];
  const plain: string[] = [];
  for (const text of job.points) {
    const figure = cutFigure(text);
    const chart = figure ? chartOf({ figure, text }) : null;
    if (figure && chart && plates.length < 4) plates.push({ figure, text, chart });
    else plain.push(text);
  }
  return { plates, plain };
}

/** Every job and course as a bar on one scale of years. */
function Years({ doc }: { doc: WebDoc }) {
  const rows = [
    ...(doc.jobs?.items ?? []).map((job, index) => ({
      to: `jobs-${index + 1}`,
      label: job.company ?? job.title,
      start: job.start,
      end: job.end,
      isStudy: false,
    })),
    ...(doc.studies?.items ?? []).map((study) => ({
      to: 'studies',
      label: study.title,
      start: study.start,
      end: study.end,
      isStudy: true,
    })),
  ].flatMap(({ start, end, ...row }) =>
    start === null ? [] : [{ ...row, start, end: Math.max(end ?? start, start + 1 / 12) }],
  );
  if (rows.length < 2) return null;
  const first = Math.floor(Math.min(...rows.map((row) => row.start)));
  const last = Math.floor(Math.max(...rows.map((row) => row.end))) + 1;
  const count = last - first;
  const every = count > 24 ? 5 : count > 12 ? 4 : count > 6 ? 2 : 1;
  return (
    <div className="nu-years" aria-hidden="true" data-from={first} data-to={last} data-draw="">
      {rows.map((row, index) => (
        <Jump key={index} to={row.to} isPage={false} className="nu-line">
          <span
            className={`nu-row ${row.isStudy ? 'is-study' : ''}`}
            data-from={row.start.toFixed(2)}
            data-to={row.end.toFixed(2)}
          >
            <span className="nu-label">{row.label}</span>
            <svg viewBox={`0 0 ${count * 100} 10`} preserveAspectRatio="none">
              {Array.from({ length: count + 1 }, (_, year) => (
                <path key={year} className="nu-rule" d={`M${year * 100} 0V10`} />
              ))}
              <rect
                x={((row.start - first) * 100).toFixed(1)}
                y="2"
                width={((row.end - row.start) * 100).toFixed(1)}
                height="6"
              />
            </svg>
          </span>
        </Jump>
      ))}
      <div className="nu-axis">
        {Array.from({ length: count }, (_, index) => (
          <span key={index}>{index % every === 0 ? <i>{first + index}</i> : null}</span>
        ))}
        <span className="nu-when wr-live">
          <b>{last - 1}</b>
        </span>
      </div>
    </div>
  );
}

const number = (value: number) => value.toLocaleString('en-IN');

/** The figure as a picture, always from zero and always to scale. */
function Picture({ chart, figure }: { chart: Chart; figure: string }) {
  switch (chart.kind) {
    case 'change': {
      const [from = '', to = ''] = figure.split(/\sto\s/i);
      return (
        <Bars
          bars={[
            [chart.from, from],
            [chart.to, to],
          ]}
        />
      );
    }
    case 'grew':
    case 'fell':
      return (
        <Bars
          bars={[
            [100, 'Before'],
            [chart.kind === 'grew' ? 100 + chart.by : 100 - chart.by, 'After'],
          ]}
        />
      );
    case 'times': {
      const [before, after] = chart.by < 1 ? [1 / chart.by, 1] : [1, chart.by];
      return (
        <Bars
          bars={[
            [before, 'Before'],
            [after, 'After'],
          ]}
        />
      );
    }
    case 'share':
      return (
        <svg className="nu-chart nu-waffle" viewBox="0 0 400 160">
          {Array.from({ length: 100 }, (_, index) => {
            const [x, y] = [(index % 25) * 16, Math.floor(index / 25) * 40];
            const full = Math.min(1, Math.max(0, chart.of - index));
            return (
              <g key={index}>
                <rect className="nu-ghost" x={x} y={y} width="13" height="36" />
                {full > 0 ? (
                  <rect
                    className={`nu-d${index % 10}`}
                    x={x}
                    y={y}
                    width="13"
                    height={(36 * full).toFixed(1)}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
      );
    case 'count':
      return <Dots value={chart.value} each={chart.each} />;
  }
}

function Bars({ bars }: { bars: [value: number, label: string][] }) {
  const most = Math.max(...bars.map(([value]) => value));
  return (
    <div className="nu-chart nu-bars" aria-hidden="true">
      {bars.map(([value, label], index) => (
        <div key={index}>
          <span className="nu-mono">{label}</span>
          <svg viewBox="0 0 1000 10" preserveAspectRatio="none">
            <rect className="nu-ghost" width="1000" height="10" />
            <rect
              className={index === 0 ? 'nu-was' : 'nu-is'}
              width={Math.max(4, (value / most) * 1000).toFixed(1)}
              height="10"
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

function Dots({ value, each }: { value: number; each: number }): ReactNode {
  const count = Math.max(1, Math.round(value / each));
  // Few are large and in a row; many are small and fill the width.
  const across = count <= 6 ? 6 : count <= 24 ? 12 : count <= 80 ? 20 : 30;
  const size = 400 / across;
  const rows = Math.ceil(count / across);
  return (
    <div className="nu-chart">
      <svg viewBox={`0 0 400 ${(rows * size).toFixed(1)}`} aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <circle
            key={index}
            className={`nu-d${index % 10}`}
            cx={((index % across) * size + size / 2).toFixed(1)}
            cy={(Math.floor(index / across) * size + size / 2).toFixed(1)}
            r={(size * 0.38).toFixed(1)}
          />
        ))}
      </svg>
      {each > 1 ? <p className="nu-mono nu-key">One dot is {number(each)}</p> : null}
    </div>
  );
}
