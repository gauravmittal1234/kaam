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
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';

/** A drawn morning on a rooftop. The kite goes up as the page goes down. */
export function Kite({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  return (
    <>
      <Scene />
      <div className="ki-page">
        <header className="ki-top">
          <Name className={`ki-name ${lettersOf(longestOf(doc.words))}`}>{doc.name}</Name>
          {doc.headline ? <p className="ki-headline">{doc.headline}</p> : null}
          {doc.note ? <p className="ki-note">{doc.note}</p> : null}
          <div className="ki-ways">
            <Download href={downloadHref} className="ki-button" />
            <Contact doc={doc} className="ki-contact" />
          </div>
        </header>
        {inOrder(doc, (name) => {
          const list = listAt(doc, name);
          if (name === 'opening' && doc.opening)
            return (
              <section className="ki-paper" {...part(name, isPage)} data-in="">
                <Title className="ki-title">{doc.opening.title}</Title>
                <p className="ki-first">{doc.opening.first}</p>
                {doc.opening.rest.map((text, index) => (
                  <p key={index} className="ki-more">
                    {text}
                  </p>
                ))}
              </section>
            );
          if ((name === 'jobs' || name === 'projects') && doc[name])
            return (
              <section className="ki-many" {...part(name, isPage)}>
                {doc[name].items.map((job, index) => (
                  <div key={index} className="ki-paper" data-in="">
                    {index === 0 ? <Title className="ki-title">{doc[name]?.title}</Title> : null}
                    <article>
                      <Item className="ki-role">{job.title}</Item>
                      {place(job) || job.dates ? (
                        <p className="ki-place">
                          {[place(job), job.dates].filter(Boolean).join(', ')}
                        </p>
                      ) : null}
                      {job.lead ? (
                        <>
                          <p
                            className={`ki-big is-${figureSize(job.lead.figure)}`}
                            aria-hidden="true"
                            data-count=""
                          >
                            <Big figure={job.lead.figure} />
                          </p>
                          <p className="ki-lead">
                            <Line text={job.lead.text} />
                          </p>
                        </>
                      ) : null}
                      <Points points={job.points} className="ki-points" />
                      <Seen job={job} className="ki-link" />
                    </article>
                  </div>
                ))}
              </section>
            );
          if (name === 'skills' && doc.skills)
            return (
              <section className="ki-washing" {...part(name, isPage)}>
                <Title className="ki-title ki-onsky">{doc.skills.title}</Title>
                <ul className="ki-skills">
                  {doc.skills.names.map((skill, index) => (
                    <li key={index}>
                      <span>{skill}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          if (name === 'studies' && doc.studies)
            return (
              <section className="ki-paper" {...part(name, isPage)} data-in="">
                <Title className="ki-title">{doc.studies.title}</Title>
                {doc.studies.items.map((study, index) => (
                  <div key={index} className="ki-study">
                    <p className="ki-role">{study.title}</p>
                    <p className="ki-place">
                      {[study.place, study.dates, study.marks].filter(Boolean).join(', ')}
                    </p>
                  </div>
                ))}
              </section>
            );
          return list ? (
            <section className="ki-paper is-small" {...part(name, isPage)} data-in="">
              <Title className="ki-title">{list.title}</Title>
              <Lines list={list} className="ki-lines" />
            </section>
          ) : null;
        })}
        <footer className="ki-end">
          {reach ? (
            <div className={`ki-paper ki-write wr-end ${lettersOf(reach.text)}`}>
              <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                {reach.text}
              </a>
              {reach.kind === 'link' ? null : <Copy text={reach.text} className="ki-copy" />}
            </div>
          ) : null}
          {foot ? <div className="ki-foot">{foot}</div> : null}
        </footer>
      </div>
    </>
  );
}

const longestOf = (words: string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '');

/** [left, width, top, colour, columns of windows] */
type House = [x: number, width: number, top: number, colour: number, windows: number];
const FAR: House[] = [
  [-20, 150, 700, 0, 0],
  [120, 90, 660, 0, 0],
  [205, 130, 712, 0, 0],
  [330, 80, 640, 0, 0],
  [405, 140, 690, 0, 0],
  [540, 90, 654, 0, 0],
  [625, 130, 700, 0, 0],
  [750, 100, 646, 0, 0],
  [845, 150, 694, 0, 0],
  [990, 90, 630, 0, 0],
  [1075, 140, 684, 0, 0],
  [1210, 100, 650, 0, 0],
  [1305, 160, 700, 0, 0],
];
const NEAR: House[] = [
  [-30, 210, 770, 1, 3],
  [172, 150, 730, 2, 2],
  [316, 216, 786, 3, 3],
  [524, 130, 752, 4, 2],
  [646, 250, 716, 1, 4],
  [888, 170, 776, 2, 2],
  [1050, 200, 738, 3, 3],
  [1244, 230, 772, 4, 3],
];

function Houses({ rows }: { rows: House[] }): ReactNode {
  return rows.map(([x, width, top, colour, windows]) => (
    <g key={x}>
      <path className={`ki-h${colour}`} d={`M${x} ${top}h${width}v900h${-width}z`} />
      {windows ? (
        <>
          <path className="ki-ledge" d={`M${x - 6} ${top - 14}h${width + 12}v18h${-width - 12}z`} />
          {Array.from({ length: windows * 2 }, (_, index) => {
            const gap = width / windows;
            const left = x + gap * (index % windows) + gap / 2 - 15;
            const y = top + 34 + Math.floor(index / windows) * 78;
            return (
              <path
                key={index}
                className={(index * 7 + colour) % 5 === 1 ? 'ki-lit' : 'ki-window'}
                d={`M${left} ${y + 15}a15 15 0 0 1 30 0v30h-30z`}
              />
            );
          })}
        </>
      ) : null}
    </g>
  ));
}

/** The picture behind the page. It says nothing that the words do not, so it is only drawn. */
function Scene() {
  return (
    <div className="ki-sky" aria-hidden="true">
      <div className="ki-dusk" />
      <svg className="ki-scene" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice">
        <g className="ki-stars">
          {Array.from({ length: 46 }, (_, index) => (
            <circle
              key={index}
              cx={(index * 397) % 1440}
              cy={(index * 211) % 560}
              r={1 + (index % 3) * 0.8}
            />
          ))}
        </g>
        <circle className="ki-sun" cx="560" cy="640" r="118" />
        <g className="ki-cloud ki-cloud1">
          <path d="M880 190c4-34 52-46 74-20 20-34 78-28 86 12 34-8 62 12 62 38H848c-6-18 12-32 32-30z" />
        </g>
        <g className="ki-cloud ki-cloud2">
          <path d="M250 520c4-26 40-36 58-16 16-26 60-22 66 10 26-6 48 8 48 28H226c-4-14 8-24 24-22z" />
        </g>
        <g className="ki-cloud ki-cloud3">
          <path d="M1180 470c4-26 40-36 58-16 16-26 60-22 66 10 26-6 48 8 48 28h-196c-4-14 8-24 24-22z" />
        </g>
        <g className="ki-others">
          <path className="ki-k1" d="M1010 420l16 20-16 24-16-24z" />
          <path className="ki-k3" d="M1296 300l12 15-12 18-12-18z" />
          <path className="ki-k2" d="M520 470l10 13-10 15-10-15z" />
        </g>
        <path className="ki-string" d="M742 604Q940 548 1120 330" />
        <g className="ki-flyer" transform="translate(1120 330)">
          <g className="ki-sway">
            <g className="ki-loop">
              <path className="ki-tail" d="M0 96q-26 36 0 70t0 72q-22 28-4 56" />
              <path
                className="ki-k3"
                d="M0 160l-20-12v24zM0 160l20-12v24zM0 232l-18-11v22zM0 232l18-11v22z"
              />
              <path className="ki-k1" d="M0-112L92 0 0 104-92 0z" />
              <path className="ki-k2" d="M0-112L92 0H0z" />
              <path className="ki-k2" d="M0 104L-92 0H0z" />
              <circle className="ki-k3" r="25" />
              <path className="ki-k1" d="M0 84l25 30h-50z" />
              <path className="ki-stick" d="M0-112V104M-92 0q92-54 184 0" />
            </g>
          </g>
        </g>
        <g className="ki-far">
          <Houses rows={FAR} />
          <path
            className="ki-h0"
            d="M960 630v-30a45 45 0 0 1 90 0v30zM1002 556h6v-26h-6zM356 640v-34l24-26 24 26v34z"
          />
        </g>
        <g className="ki-near">
          <Houses rows={NEAR} />
          {/* A water tank, a stair head, plants and a dish */}
          <path className="ki-tank" d="M206 716v-54q0-10 38-10t38 10v54zM206 676h76M206 692h76" />
          <path className="ki-h2" d="M1090 724v-74h84v74z" />
          <path className="ki-ledge" d="M1082 640h100v14h-100z" />
          <path className="ki-window" d="M1116 724v-46h30v46z" />
          <path className="ki-pot" d="M676 702l5-24h24l5 24zM846 702l4-20h20l4 20z" />
          <path
            className="ki-leaf"
            d="M693 678q-26-14-22-40 18 6 22 26 2-28 18-38 10 28-12 52zM860 682q-18-10-16-30 14 4 16 20 4-22 16-26 6 22-10 36z"
          />
          {/* Washing on a line */}
          <path className="ki-line" d="M322 772v-74M526 740v-66M322 700Q424 734 526 676" />
          <path className="ki-k1" d="M352 709l44 8-6 46-40-6z" />
          <path className="ki-k3" d="M412 719l34-4 4 58-32 2z" />
          <path className="ki-k2" d="M462 710l34-14 8 34-32 14z" />
          {/* The one who flies it */}
          <g className="ki-person">
            <path className="ki-legs" d="M720 702l4-46h14l2 46zM746 702l-2-46h14l4 46z" />
            <path className="ki-kurta" d="M714 668q-2-52 8-66 18-12 36 0 12 16 10 66z" />
            <path className="ki-arm" d="M726 612q-14-2-10-26l24-0M756 612q8-6-14-8" />
            <circle className="ki-skin" cx="740" cy="576" r="18" />
            <path className="ki-hair" d="M721 578q-3-24 19-24t19 24q-8-10-19-10t-19 10z" />
            <path className="ki-spool" d="M732 596h20v16h-20z" />
          </g>
        </g>
      </svg>
    </div>
  );
}
