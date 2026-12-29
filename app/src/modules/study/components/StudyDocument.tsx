import { Fragment, type ReactNode } from 'react';
import {
  factsOf,
  itemsOf,
  minutesToRead,
  sentencesOf,
  stepsOf,
  textOf,
  textsOf,
  type LineKey,
  type Study,
  type StudyItem,
  type StudyKind,
  type StudySection,
} from '../read';
import { Contents } from './Contents';
import { StudyPlan } from './StudyPlan';
import styles from './study.module.css';

/**
 * A structured case study on a screen: for the candidate who reviews it, the hiring team, and the
 * person who opens the shared page. Scanned by its headlines and figures, read in full below them.
 * Always text, never markup.
 */

export interface StudyDocumentProps {
  study: Study;
  /** One id on the page, for the links of the contents. */
  id: string;
  /** What stands for a sentence. Left out: the sentence. */
  say?: (sentence: string) => ReactNode;
  /** What is known about where a fact was read, opened on demand. */
  proofOf?: (sentence: string) => ReactNode | null;
  /** Around a part: its own button, or a form in its place. */
  frame?: (index: number, part: ReactNode) => ReactNode;
  /** The headings under the title: 2 on a page of its own, 3 inside a screen. */
  level?: 2 | 3;
  hasContents?: boolean;
  /** At the foot of the contents. */
  beside?: ReactNode;
}

const sectionId = (id: string, kind: StudyKind) => `${id}-${kind}`;

type Say = (text: string | null) => ReactNode;

export function StudyDocument({
  study,
  id,
  say = (sentence) => sentence,
  proofOf,
  frame = (_index, part) => part,
  level = 3,
  hasContents = false,
  beside,
}: StudyDocumentProps) {
  const write: Say = (text) =>
    sentencesOf(text ?? '').map((sentence, index) => (
      <Fragment key={index}>
        {index > 0 ? ' ' : null}
        {say(sentence)}
      </Fragment>
    ));
  const listed = study.sections.filter((section) => section.kind !== 'summary');
  const entries = listed.map((section) => ({
    id: sectionId(id, section.kind),
    name: section.name,
  }));
  return (
    <div className={styles.study} data-contents={hasContents || undefined} data-testid="study">
      {study.sections.map((section, index) =>
        section.kind === 'summary' ? (
          <Fragment key={index}>
            {frame(index, <Summary section={section} write={write} />)}
          </Fragment>
        ) : null,
      )}
      <div className={styles.columns}>
        {hasContents ? (
          <div className={styles.side}>
            <nav aria-label="In this case study">
              <p>{minutesToRead(study)} minute read</p>
              <Contents entries={entries} />
            </nav>
            <details className={styles.jump}>
              <summary>
                In this case study
                <span>{minutesToRead(study)} minute read</span>
              </summary>
              <Contents entries={entries} />
            </details>
            {beside}
          </div>
        ) : null}
        <div className={styles.main}>
          {study.sections.map((section, index) =>
            section.kind === 'summary' ? null : (
              <Fragment key={index}>
                {frame(
                  index,
                  <Part
                    section={section}
                    id={sectionId(id, section.kind)}
                    write={write}
                    proofOf={proofOf}
                    level={level}
                  />,
                )}
              </Fragment>
            ),
          )}
        </div>
      </div>
    </div>
  );
}

const SHORT: [LineKey, string][] = [
  ['problem', 'The problem'],
  ['proposal', 'What I propose'],
  ['first', 'First result to look for'],
];

function Summary({ section, write }: { section: StudySection; write: Say }) {
  const loose = textsOf(section.lines, 'text');
  return (
    <div className={styles.short} data-testid="study-summary">
      <dl>
        {SHORT.map(([key, name]) => {
          const text = textOf(section.lines, key);
          return text ? (
            <div key={key}>
              <dt>{name}</dt>
              <dd>{write(text)}</dd>
            </div>
          ) : null;
        })}
      </dl>
      {loose.map((text, index) => (
        <p key={index}>{write(text)}</p>
      ))}
    </div>
  );
}

function Part({
  section,
  id,
  write,
  proofOf,
  level,
}: {
  section: StudySection;
  id: string;
  write: Say;
  proofOf: StudyDocumentProps['proofOf'];
  level: 2 | 3;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section className={styles.part} data-kind={section.kind} id={id} tabIndex={-1}>
      <header>
        <Heading>{section.headline ? write(section.headline) : section.name}</Heading>
        {section.headline ? <p>{section.name}</p> : null}
      </header>
      <Words section={section} write={write} proofOf={proofOf} />
    </section>
  );
}

function Words({
  section,
  write,
  proofOf,
}: {
  section: StudySection;
  write: Say;
  proofOf: StudyDocumentProps['proofOf'];
}) {
  const { lead, items } = itemsOf(section);
  const prose = textsOf(lead, 'text').map((text, index) => (
    <p key={index} className={styles.prose}>
      {write(text)}
    </p>
  ));
  switch (section.kind) {
    case 'problem':
      return <Problem section={section} write={write} proofOf={proofOf} />;
    case 'proof':
      return (
        <>
          {prose}
          <ul className={styles.proofs}>
            {items.map((item, index) => (
              <Proof key={index} item={item} write={write} />
            ))}
          </ul>
        </>
      );
    case 'options':
      return (
        <>
          {prose}
          <ul className={styles.options}>
            {items.map((item, index) => (
              <Option key={index} item={item} write={write} />
            ))}
          </ul>
        </>
      );
    case 'plan':
      return (
        <>
          {prose}
          <StudyPlan
            steps={stepsOf(section).map((step) => ({
              weeks: step.weeks,
              name: step.name,
              title: write(step.name),
              actions: step.actions.map((action) => write(action)),
              outcome: step.outcome ? write(step.outcome) : null,
            }))}
          />
        </>
      );
    case 'measures':
      return (
        <>
          {prose}
          <Measures items={items} start={textOf(section.lines, 'start')} write={write} />
        </>
      );
    case 'risks':
      return (
        <>
          {prose}
          <dl className={styles.risks}>
            {items.map((item, index) => (
              <div key={index}>
                <dt>{write(item[0]?.text ?? null)}</dt>
                <dd>{write(textsOf(item, 'answer').join(' '))}</dd>
              </div>
            ))}
          </dl>
        </>
      );
    case 'week':
    case 'questions':
      return (
        <ol className={styles.counted}>
          {section.lines.map((line, index) => (
            <li key={index}>
              <span>{write(line.text)}</span>
            </li>
          ))}
        </ol>
      );
    case 'needs':
      return (
        <ul className={styles.needs}>
          {section.lines.map((line, index) => (
            <li key={index}>{write(line.text)}</li>
          ))}
        </ul>
      );
    default:
      return section.lines.map((line, index) => (
        <p key={index} className={styles.prose}>
          {write(line.text)}
        </p>
      ));
  }
}

function Problem({
  section,
  write,
  proofOf,
}: {
  section: StudySection;
  write: Say;
  proofOf: StudyDocumentProps['proofOf'];
}) {
  const facts = factsOf(section);
  const who = textOf(section.lines, 'who');
  const cost = textOf(section.lines, 'cost');
  return (
    <>
      {textsOf(section.lines, 'text').map((text, index) => (
        <p key={index} className={styles.prose}>
          {write(text)}
        </p>
      ))}
      {facts.length > 0 ? (
        <div className={styles.facts}>
          <h4>What points to it</h4>
          <ul>
            {facts.map((fact, index) => {
              const proof = proofOf?.(fact.text);
              return (
                <li key={index}>
                  {proof ? (
                    <details>
                      <summary>
                        <span>{write(fact.text)}</span>
                        <small>{fact.source ?? 'Source'}</small>
                      </summary>
                      <div>{proof}</div>
                    </details>
                  ) : (
                    <div>
                      <span>{write(fact.text)}</span>
                      {fact.source ? <small>{fact.source}</small> : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {who || cost ? (
        <dl className={styles.asides}>
          {who ? (
            <div>
              <dt>Who feels it</dt>
              <dd>{write(who)}</dd>
            </div>
          ) : null}
          {cost ? (
            <div>
              <dt>What it may cost, as I read it</dt>
              <dd>{write(cost)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </>
  );
}

function Proof({ item, write }: { item: StudyItem; write: Say }) {
  const figure = textOf(item, 'figure');
  return (
    <li data-figure={figure ? (figure.length > 14 ? 'long' : 'short') : undefined}>
      {/* The sentence beside it says it again, in full. */}
      {figure ? (
        <strong aria-hidden="true">
          {/\d to \S*\d/.test(figure)
            ? figure.split(/ to (?=\S*\d)/).map((part, index) => (
                <Fragment key={index}>
                  {index > 0 ? <i> to </i> : null}
                  {part}
                </Fragment>
              ))
            : figure}
        </strong>
      ) : null}
      <div>
        <p>{write(item[0]?.text ?? null)}</p>
        {textsOf(item, 'here').map((text, index) => (
          <p key={index}>{write(text)}</p>
        ))}
      </div>
    </li>
  );
}

function Option({ item, write }: { item: StudyItem; write: Say }) {
  const isPicked = item[0]?.key === 'picked';
  const gain = textOf(item, 'gain');
  const price = textOf(item, 'price');
  return (
    <li data-picked={isPicked || undefined}>
      <div>
        <h4>
          {write(item[0]?.text ?? null)}
          <span>{isPicked ? 'My pick' : 'Not first'}</span>
        </h4>
        <p>{write(textOf(item, 'what'))}</p>
        <p className={styles.why}>{write(textOf(item, 'why'))}</p>
      </div>
      <dl>
        {gain ? (
          <div>
            <dt>What it gives</dt>
            <dd>{write(gain)}</dd>
          </div>
        ) : null}
        {price ? (
          <div>
            <dt>What it costs</dt>
            <dd>{write(price)}</dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

const MEASURE: Partial<Record<LineKey, string>> = {
  main: 'Main measure',
  support: 'Supporting',
  guard: 'Guard: can stop the plan',
};

function Measures({
  items,
  start,
  write,
}: {
  items: StudyItem[];
  start: string | null;
  write: Say;
}) {
  // Roles are written out: laid out as cards on a phone, a table is no longer read as one.
  return (
    <>
      <table className={styles.measures} role="table">
        <thead role="rowgroup">
          <tr role="row">
            {['Measure', 'What it counts', 'Where it comes from', 'How often'].map((name) => (
              <th key={name} role="columnheader" scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {items.map((item, index) => (
            <tr key={index} role="row" data-main={item[0]?.key === 'main' || undefined}>
              <th role="rowheader" scope="row">
                {write(item[0]?.text ?? null)}
                <span>{MEASURE[item[0]?.key ?? 'support']}</span>
              </th>
              <td role="cell">{write(textOf(item, 'counts'))}</td>
              <td role="cell" data-label="From">
                {write(textOf(item, 'where'))}
              </td>
              <td role="cell" data-label="Looked at">
                {write(textOf(item, 'often'))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {start ? (
        <p className={styles.start}>
          <b>Starting points and targets</b> {start}
        </p>
      ) : null}
    </>
  );
}
