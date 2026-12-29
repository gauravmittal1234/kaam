import {
  Contact,
  Copy,
  Download,
  headings,
  inOrder,
  lettersOf,
  Lines,
  listAt,
  mainContact,
  part,
  place,
  Points,
  Seen,
  type DesignProps,
} from './parts';
import { randomFrom, seedOf } from './read';

/** Two halves. The left one stands still and turns with what is read on the right. */
export function Quiet({ doc, level, isPage, downloadHref, foot }: DesignProps) {
  const { Name, Title, Item } = headings(level);
  const reach = mainContact(doc);
  const plates = doc.order.flatMap((name) => {
    if (name === 'opening') return [];
    if (name === 'jobs' || name === 'projects')
      return (doc[name]?.items ?? []).map((job, index) => ({
        to: `${name}-${index + 1}`,
        big: job.company ?? job.title,
        small: job.dates,
      }));
    const title =
      name === 'skills' || name === 'studies' ? doc[name]?.title : listAt(doc, name)?.title;
    return title ? [{ to: name, big: title, small: null }] : [];
  });
  return (
    <div className="qu-halves">
      <header className="qu-left">
        <Rosette seed={seedOf(doc.name)} />
        <div className="qu-plates">
          <div className="qu-plate qu-first is-now" data-for="top">
            <Name className={`qu-name ${lettersOf(longestOf(doc.words))}`}>{doc.name}</Name>
            {doc.headline ? <p className="qu-headline">{doc.headline}</p> : null}
          </div>
          {plates.map((plate) => (
            <div key={plate.to} className="qu-plate wr-live" data-for={plate.to} aria-hidden="true">
              <p className={`qu-big ${lettersOf(longestOf(plate.big.split(/\s+/)))}`}>
                {plate.big}
              </p>
              {plate.small ? <p className="qu-headline">{plate.small}</p> : null}
            </div>
          ))}
        </div>
      </header>
      <div className="qu-right">
        <div className="qu-start" {...part('top', isPage)}>
          <Contact doc={doc} className="qu-contact" />
          <Download href={downloadHref} className="qu-button" />
          {doc.note ? <p className="qu-note">{doc.note}</p> : null}
        </div>
        {inOrder(doc, (name) => {
          const list = listAt(doc, name);
          if (name === 'opening' && doc.opening)
            return (
              <section className="qu-opening">
                <Title className="qu-title">{doc.opening.title}</Title>
                <p className="qu-lead">{doc.opening.first}</p>
                {doc.opening.rest.map((text, index) => (
                  <p key={index} className="qu-more">
                    {text}
                  </p>
                ))}
              </section>
            );
          if ((name === 'jobs' || name === 'projects') && doc[name])
            return (
              <section className="qu-part">
                <Title className="qu-title">{doc[name].title}</Title>
                {doc[name].items.map((job, index) => (
                  <article
                    key={index}
                    className="qu-job"
                    {...part(`${name}-${index + 1}`, isPage)}
                  >
                    <Item className="qu-role">{job.title}</Item>
                    <p className="qu-place">
                      {place(job) ? <span>{place(job)}</span> : null}
                      {job.dates ? <span>{job.dates}</span> : null}
                    </p>
                    <Points points={job.points} className="qu-points" />
                    <Seen job={job} className="qu-link" />
                  </article>
                ))}
              </section>
            );
          if (name === 'skills' && doc.skills)
            return (
              <section className="qu-part" {...part(name, isPage)}>
                <Title className="qu-title">{doc.skills.title}</Title>
                <ul className="qu-skills">
                  {doc.skills.names.map((skill, index) => (
                    <li key={index}>{skill}</li>
                  ))}
                </ul>
              </section>
            );
          if (name === 'studies' && doc.studies)
            return (
              <section className="qu-part" {...part(name, isPage)}>
                <Title className="qu-title">{doc.studies.title}</Title>
                {doc.studies.items.map((study, index) => (
                  <div key={index} className="qu-study">
                    <p className="qu-role">{study.title}</p>
                    <p className="qu-place">
                      {study.place ? <span>{study.place}</span> : null}
                      {study.dates ? <span>{study.dates}</span> : null}
                      {study.marks ? <span>{study.marks}</span> : null}
                    </p>
                  </div>
                ))}
              </section>
            );
          return list ? (
            <section className="qu-part" {...part(name, isPage)}>
              <Title className="qu-title">{list.title}</Title>
              <Lines list={list} className="qu-lines" />
            </section>
          ) : null;
        })}
        <footer className="qu-end">
          {reach ? (
            <div className={`qu-write wr-end ${lettersOf(reach.text)}`}>
              <a href={reach.href ?? undefined} rel="noopener noreferrer nofollow">
                {reach.text}
              </a>
              {reach.kind === 'link' ? null : <Copy text={reach.text} className="qu-copy" />}
            </div>
          ) : null}
          {foot}
        </footer>
      </div>
    </div>
  );
}

const longestOf = (words: string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '');

/**
 * Fine lines turned around one middle, as on a banknote or a share certificate. The wave comes
 * from the person's name, so each has their own; two layers turn against each other on the scroll.
 */
function Rosette({ seed }: { seed: number }) {
  const random = randomFrom(seed);
  const petals = 5 + Math.floor(random() * 5);
  const second = petals * (3 + Math.floor(random() * 2));
  const [deep, ripple] = [0.2 + random() * 0.14, 0.05 + random() * 0.06];
  const wave = (scale: number, sign: 1 | -1) => {
    const steps = 144;
    return Array.from({ length: steps }, (_, index) => {
      const angle = (index / steps) * Math.PI * 2;
      const far =
        scale * (1 + deep * Math.cos(petals * angle) + ripple * sign * Math.cos(second * angle));
      return `${index ? 'L' : 'M'}${(Math.cos(angle) * far).toFixed(1)} ${(Math.sin(angle) * far).toFixed(1)}`;
    }).join('');
  };
  const turns = 12;
  const id = `qu${seed.toString(36)}`;
  return (
    <svg className="qu-rosette" viewBox="-400 -400 800 800" aria-hidden="true">
      <defs>
        <path id={`${id}a`} vectorEffect="non-scaling-stroke" d={`${wave(290, 1)}Z`} />
        <path id={`${id}b`} vectorEffect="non-scaling-stroke" d={`${wave(190, -1)}Z`} />
      </defs>
      {(['a', 'b', 'a'] as const).map((which, layer) => (
        <g key={layer} className={`qu-turn${layer}`}>
          {Array.from({ length: turns }, (_, index) => (
            <use
              key={index}
              href={`#${id}${which}`}
              transform={`rotate(${((index * 360) / petals / turns).toFixed(2)})${layer === 2 ? ' scale(0.42)' : ''}`}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
