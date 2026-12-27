import Link from 'next/link';
import type { ReactElement, ReactNode } from 'react';
import { panelStyles as panel } from '@/components/forms';
import { Badge, ButtonLink, Card, Icon, PageHeader, Stack, type BadgeTone } from '@/components/ui';
import { indiaDate, writeDay, writeMoment } from '@/lib/india-time';
import { hostOfLink, isPlainHttpsLink } from '@/lib/web-link';
import { firstSentence } from '../first-sentence';
import { PARTS, type Part } from '../parts';
import { sayResume } from '../say-resume';
import { writeAmount } from '../sums';
import type {
  Anchor,
  AskQuestion,
  CompanyBrief,
  Fact,
  FactKind,
  Guesstimate,
  Point,
  PrepCase,
  PrepPack,
  PrepQuestion,
  PrepSource,
  PrepView,
  QuestionKind,
  Round,
} from '../types';
import { PartsNav } from './PartsNav';
import { PrepProgress, PrepUpkeep, RetryPrepButton } from './PrepControls';
import { PrintAll } from './PrintAll';
import styles from './prep.module.css';

/**
 * One pack, read a part at a time, as a page to read and not a pile of cards. Every statement about the company carries the numbers of
 * its sources, and every line written for the candidate says what in their resume, the job or the
 * company it rests on. All of it is outside or AI text, so it is only ever shown as text.
 */

type Ready = NonNullable<PrepView['ready']>;

const ROUND_LABEL: Record<Round, string> = {
  recruiter: 'Recruiter or HR',
  hiring_manager: 'Hiring manager',
  peer: 'Future teammates',
  leadership: 'Founder or senior leader',
};
const KIND_LABEL: Record<QuestionKind, string> = {
  cv: 'From your resume',
  role: 'About this job',
  company: 'About the company',
  behaviour: 'How you have handled things',
  tough: 'Hard ones to be ready for',
};
const FACT_LABEL: Record<FactKind, { text: string; tone: BadgeTone }> = {
  reported: { text: 'Reported', tone: 'green' },
  management: { text: 'Company says', tone: 'indigo' },
  press: { text: 'Press', tone: 'neutral' },
  estimate: { text: 'Estimate', tone: 'amber' },
};
const STATE_LABEL: Record<
  CompanyBrief['projects'][number]['state'],
  { text: string; tone: BadgeTone }
> = {
  on_track: { text: 'On track', tone: 'green' },
  late: { text: 'Late', tone: 'red' },
  done: { text: 'Done', tone: 'green' },
  planned: { text: 'Planned', tone: 'indigo' },
  not_known: { text: 'State not known', tone: 'neutral' },
};
const LISTING_LABEL: Record<CompanyBrief['listing'], string | null> = {
  listed: 'Listed company',
  private: 'Private company',
  part_of_group: 'Part of a larger group',
  unknown: null,
};

export function PrepReader({ prep, part }: { prep: PrepView; part: Part }) {
  const isWorking = prep.status === 'researching' || prep.status === 'writing';
  const { ready } = prep;
  const upkeep = isWorking ? null : (
    <PrepUpkeep
      prepId={prep.id}
      canAddJob={prep.roleId === null}
      aboutInterview={prep.aboutInterview}
    />
  );
  return (
    <Stack>
      <PageHeader
        back={{ href: '/prep', label: 'Interview prep' }}
        title={prep.roleTitle}
        subtitle={
          <>
            {prep.companyName}
            {prep.startsAt ? ` · Interview on ${writeMoment(prep.startsAt)}, India time` : null}
          </>
        }
      />
      {isWorking || prep.status === 'failed' ? (
        <Card>
          {isWorking ? <PrepProgress prepId={prep.id} status={prep.status} /> : null}
          {prep.status === 'failed' ? (
            <div className={styles.failed}>
              <p className={styles.alert} role="alert" data-testid="prep-failure">
                <Icon name="alert" size="sm" />
                <span>{prep.failure ?? 'Preparing this did not work.'}</span>
              </p>
              {ready ? <p className={panel.small}>What you had before is still below.</p> : null}
              <RetryPrepButton prepId={prep.id} />
            </div>
          ) : null}
        </Card>
      ) : null}
      {ready ? (
        <Reader prep={prep} ready={ready} part={part}>
          {upkeep}
        </Reader>
      ) : (
        upkeep
      )}
    </Stack>
  );
}

const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The parts at the left, the text in the middle, and what is in this part at the right. */
function Reader({
  prep,
  ready: stored,
  part,
  children,
}: {
  prep: PrepView;
  ready: Ready;
  part: Part;
  children: ReactNode;
}) {
  const ready = { ...stored, pack: sayResume(stored.pack) };
  const cite = { prepId: prep.id, sources: ready.sources };
  const blocks = blocksOf(part, ready, cite).filter((block) => !block.props.isEmpty);
  const at = PARTS.findIndex((each) => each.id === part);
  const next = PARTS[at + 1];
  const count: Partial<Record<Part, number>> = {
    questions: ready.pack.questions.length,
    ask: ready.pack.ask.length,
    practice: ready.pack.practice.guesstimates.length + ready.pack.practice.cases.length,
    sources: ready.sources.length,
  };
  return (
    <div className={styles.reader}>
      <PrintAll />
      <PartsNav key={part} className={styles.parts}>
        {PARTS.map((each) => (
          <Link
            key={each.id}
            href={`/prep/${prep.id}?part=${each.id}`}
            aria-current={each.id === part ? 'page' : undefined}
          >
            {each.label}{' '}
            {count[each.id] ? <span className={styles.count}>{count[each.id]}</span> : null}
          </Link>
        ))}
      </PartsNav>
      <div className={styles.text}>
        {ready.brief.isRightCompany ? null : (
          <p className={styles.alert} role="status">
            <Icon name="alert" size="sm" />
            <span>
              We are not sure these sources are about the right company. Check the first few before
              you rely on them.
            </span>
          </p>
        )}
        {part === 'start' && ready.pack.start.oneThing ? (
          <OneThing text={ready.pack.start.oneThing} />
        ) : null}
        <Card>{blocks}</Card>
        {part === 'sources' ? null : (
          <CitedHere numbers={numbersIn(part, ready)} sources={ready.sources} />
        )}
        {next ? (
          <div className={styles.onward}>
            <ButtonLink href={`/prep/${prep.id}?part=${next.id}`} variant="primary">
              Next: {next.label}
              <Icon name="next" size="sm" />
            </ButtonLink>
          </div>
        ) : null}
        {children}
      </div>
      <aside className={styles.aside} aria-label="In this part">
        {blocks.length > 1 ? (
          <>
            <p className={styles.asideTitle}>In this part</p>
            <ul>
              {blocks.map((block) => (
                <li key={block.props.title}>
                  <a href={`#${slug(block.props.title)}`}>{block.props.title}</a>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <p className={panel.small}>
          Company researched on {writeDay(indiaDate(ready.researchedAt))}.
        </p>
      </aside>
    </div>
  );
}

function blocksOf(part: Part, ready: Ready, cite: Cite): Block[] {
  if (part === 'company') return companyBlocks(ready.brief, cite);
  if (part === 'questions') return questionBlocks(ready.pack.questions, cite);
  if (part === 'ask') return askBlocks(ready.pack.ask, cite);
  if (part === 'practice') return practiceBlocks(ready.pack.practice, cite);
  if (part === 'sources') return sourceBlocks(ready.sources);
  return startBlocks(ready.pack, cite);
}

/** The numbers of every source a part cites, in order. */
function numbersIn(part: Part, ready: Ready): number[] {
  const { pack, brief } = ready;
  const content = {
    start: pack.start,
    company: brief,
    questions: pack.questions,
    ask: pack.ask,
    practice: pack.practice,
    sources: null,
  }[part];
  const found = new Set<number>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(item)) {
        for (const number of item) if (typeof number === 'number') found.add(number);
      } else walk(item);
    }
  };
  walk(content);
  return [...found].sort((a, b) => a - b);
}

/** At the end of a part: the pages behind its numbers. */
function CitedHere({ numbers, sources }: { numbers: number[]; sources: PrepSource[] }) {
  const known = numbers.flatMap((number) => {
    const source = sources[number - 1];
    return source && isPlainHttpsLink(source.url) ? [{ number, source }] : [];
  });
  if (known.length === 0) return null;
  return (
    <details className={styles.cited}>
      <summary>Sources for this part ({known.length})</summary>
      <ol>
        {known.map(({ number, source }) => (
          <li key={number} value={number}>
            <SourceLink source={source} />
          </li>
        ))}
      </ol>
    </details>
  );
}

function SourceLink({ source }: { source: PrepSource }) {
  return (
    <>
      {isPlainHttpsLink(source.url) ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.title || hostOfLink(source.url)}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        source.title
      )}
      <span className={styles.from}>{hostOfLink(source.url)}</span>
    </>
  );
}

// --- shared pieces -----------------------------------------------------------------

interface Cite {
  prepId: number;
  sources: PrepSource[];
}

/** The numbers after a statement. Each opens the page it came from. */
function Cites({ numbers, cite }: { numbers: number[]; cite: Cite }) {
  const known = [...new Set(numbers)].flatMap((number) => {
    const source = cite.sources[number - 1];
    return source && isPlainHttpsLink(source.url) ? [{ number, source }] : [];
  });
  if (known.length === 0) return null;
  return (
    <span className={styles.cites}>
      {known.map(({ number, source }) => (
        <a
          key={number}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`${source.title || 'Source'} (${hostOfLink(source.url)})`}
        >
          <span className="visually-hidden">Source </span>
          {number}
          <span className="visually-hidden">, {hostOfLink(source.url)}, opens in a new tab</span>
        </a>
      ))}
    </span>
  );
}

/** One sentence to hold on to. What the AI wrote after it is a tap away. */
function OneThing({ text }: { text: string }) {
  const { first, rest } = firstSentence(text);
  return (
    <div className={styles.lead} data-testid="one-thing">
      <p className={styles.leadLabel}>If they remember one thing about you</p>
      <p className={styles.leadText}>{first}</p>
      {rest ? (
        <details className={styles.leadMore}>
          <summary>Read more</summary>
          <p>{rest}</p>
        </details>
      ) : null}
    </div>
  );
}

const QUOTED = { cv: 'your resume', job: 'the job' } as const;

/** The line something rests on, copied from the resume or the job. Closed until it is asked for. */
function Quote({ from, quote }: { from: 'cv' | 'job'; quote: string }) {
  return (
    <details className={styles.quote}>
      <summary>From {QUOTED[from]}</summary>
      <p>“{quote}”</p>
    </details>
  );
}

/** What a question rests on. The resume and the job are quoted; the company is cited. */
function Basis({ anchor, cite, isTucked }: { anchor: Anchor; cite: Cite; isTucked?: boolean }) {
  if (anchor.from === 'company') {
    return (
      <p className={styles.basis}>
        From what is known about the company <Cites numbers={anchor.sources} cite={cite} />
      </p>
    );
  }
  if (isTucked) return <Quote from={anchor.from} quote={anchor.quote} />;
  return (
    <p className={styles.basis}>
      {anchor.from === 'cv' ? 'Your resume' : 'The job'}: “{anchor.quote}”
    </p>
  );
}

const SHOWN_FIRST = 3;

/** `isShort`: the first three, and the rest behind "Show all". */
function Points({ points, cite, isShort }: { points: Point[]; cite: Cite; isShort?: boolean }) {
  if (points.length === 0) return null;
  const cut = isShort ? Math.min(SHOWN_FIRST, points.length) : points.length;
  const list = (some: Point[]) => (
    <ul className={styles.points}>
      {some.map((point, index) => (
        <li key={index}>
          {point.text} <Cites numbers={point.sources} cite={cite} />
          {(point.from === 'cv' || point.from === 'job') && point.quote ? (
            <Quote from={point.from} quote={point.quote} />
          ) : null}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {list(points.slice(0, cut))}
      {cut < points.length ? (
        <details className={styles.rest}>
          <summary>
            <span data-when="closed">Show all {points.length}</span>
            <span data-when="open">Show fewer</span>
          </summary>
          {list(points.slice(cut))}
        </details>
      ) : null}
    </>
  );
}

interface BlockProps {
  title: string;
  subtitle?: ReactNode;
  /** Nothing is drawn, and it is not in the list at the side. */
  isEmpty?: boolean;
  testId?: string;
  children: ReactNode;
}
type Block = ReactElement<BlockProps>;

/** One titled piece of a part. */
function Block({ title, subtitle, isEmpty = false, testId, children }: BlockProps) {
  if (isEmpty) return null;
  return (
    <section className={styles.block} id={slug(title)} data-testid={testId}>
      <h2>{title}</h2>
      {subtitle ? <p className={styles.blockSub}>{subtitle}</p> : null}
      {children}
    </section>
  );
}

const Section = ({ children }: { children: ReactNode }) => (
  <div className={styles.item}>{children}</div>
);

// --- read this first ---------------------------------------------------------------

function startBlocks(pack: PrepPack, cite: Cite): Block[] {
  const { start } = pack;
  const part = (id: Part, label: string) => (
    <Link href={`/prep/${cite.prepId}?part=${id}`}>{label}</Link>
  );
  return [
    <Block key="1" title="Know these before you walk in" isEmpty={start.essentials.length === 0}>
      <Section>
        <Points points={start.essentials} cite={cite} isShort />
      </Section>
    </Block>,
    <Block
      key="2"
      title="Tell me about yourself"
      subtitle="The points to make, in order. Say them in your own words."
      isEmpty={start.intro.length === 0}
    >
      <Section>
        <Points points={start.intro} cite={cite} isShort />
      </Section>
    </Block>,
    <Block
      key="3"
      title="Why this company, and why you"
      isEmpty={start.whyCompany.length + start.whyYou.length === 0}
    >
      <Section>
        <h3>Why this company</h3>
        <Points points={start.whyCompany} cite={cite} isShort />
        <h3>Why you</h3>
        <Points points={start.whyYou} cite={cite} isShort />
      </Section>
    </Block>,
    <Block
      key="4"
      title="Where they may doubt you"
      subtitle="Better that you raise it well than that they find it."
      isEmpty={start.gaps.length === 0}
    >
      {start.gaps.map((gap, index) => (
        <Section key={index}>
          <p className={styles.strong}>{gap.gap}</p>
          <Basis anchor={gap.anchor} cite={cite} isTucked />
          <p className={styles.body}>{gap.howToHandle}</p>
        </Section>
      ))}
    </Block>,
    <Block key="5" title="What each interviewer looks for" isEmpty={start.rounds.length === 0}>
      {start.rounds.map((round, index) => (
        <Section key={index}>
          <p className={styles.strong}>{ROUND_LABEL[round.round]}</p>
          <p className={styles.body}>{round.looksFor}</p>
          <Points points={round.howToShowIt} cite={cite} isShort />
        </Section>
      ))}
    </Block>,
    <Block key="6" title="How to use the time you have">
      <Section>
        <dl className={styles.plan}>
          <dt>30 minutes</dt>
          <dd>
            This page, then say your introduction aloud twice. Pick two{' '}
            {part('ask', 'questions to ask')}.
          </dd>
          <dt>2 hours</dt>
          <dd>
            Also read {part('company', 'the company')} and answer five of the{' '}
            {part('questions', 'questions to expect')} aloud before you open their answers.
          </dd>
          <dt>A day or more</dt>
          <dd>
            Also work through {part('practice', 'the estimates and cases')} on paper, and open the{' '}
            {part('sources', 'sources')} behind anything you plan to quote.
          </dd>
        </dl>
      </Section>
    </Block>,
  ];
}

// --- the company -------------------------------------------------------------------

function Facts({ facts, cite }: { facts: Fact[]; cite: Cite }) {
  return (
    <ul className={styles.facts}>
      {facts.map((fact, index) => (
        <li key={index}>
          <p className={styles.body}>
            {fact.text} <Cites numbers={fact.sources} cite={cite} />
          </p>
          <p className={styles.meta}>
            <Badge tone={FACT_LABEL[fact.kind].tone}>{FACT_LABEL[fact.kind].text}</Badge>
            {fact.when}
          </p>
        </li>
      ))}
    </ul>
  );
}

function MoneyTable({ table, cite }: { table: CompanyBrief['moneyTable']; cite: Cite }) {
  if (table.rows.length === 0 || table.periods.length === 0) return null;
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Figures by period">
      <table className={styles.table}>
        <caption>
          {table.unit} <Cites numbers={table.sources} cite={cite} />
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Figure</span>
            </th>
            {table.periods.map((period, index) => (
              <th key={index} scope="col">
                {period}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{row.label}</th>
              {table.periods.map((_period, column) => (
                <td key={column}>{row.values[column] || 'Not found'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function companyBlocks(brief: CompanyBrief, cite: Cite): Block[] {
  const listing = LISTING_LABEL[brief.listing];
  return [
    <Block key="1" title="In short" subtitle={listing}>
      <Section>
        <p className={styles.body}>
          {brief.summary.text} <Cites numbers={brief.summary.sources} cite={cite} />
        </p>
        <h3>What to make of it</h3>
        <p className={styles.body}>
          {brief.thesis.text} <Cites numbers={brief.thesis.sources} cite={cite} />
        </p>
      </Section>
    </Block>,
    <Block key="2" title="How it makes money" isEmpty={brief.business.length === 0}>
      <Section>
        <Facts facts={brief.business} cite={cite} />
      </Section>
    </Block>,
    <Block
      key="3"
      title="The numbers"
      subtitle="“Reported” is from filings or results. Say which when you quote one."
      isEmpty={brief.money.length + brief.moneyTable.rows.length === 0}
    >
      <Section>
        <MoneyTable table={brief.moneyTable} cite={cite} />
        <Facts facts={brief.money} cite={cite} />
      </Section>
    </Block>,
    <Block key="4" title="In the news" isEmpty={brief.news.length === 0}>
      {brief.news.map((item, index) => (
        <Section key={index}>
          {item.date ? <p className={styles.meta}>{item.date}</p> : null}
          <p className={styles.body}>
            {item.text} <Cites numbers={item.sources} cite={cite} />
          </p>
          <p className={styles.why}>
            <strong>Why it matters to you: </strong>
            {item.whyItMatters}
          </p>
        </Section>
      ))}
    </Block>,
    <Block key="5" title="Projects, now and coming" isEmpty={brief.projects.length === 0}>
      {brief.projects.map((project, index) => (
        <Section key={index}>
          <div className={panel.between}>
            <p className={styles.strong}>{project.name}</p>
            <Badge tone={STATE_LABEL[project.state].tone}>{STATE_LABEL[project.state].text}</Badge>
          </div>
          <p className={styles.body}>
            {project.detail} <Cites numbers={project.sources} cite={cite} />
          </p>
        </Section>
      ))}
    </Block>,
    <Block key="6" title="Founders and leaders" isEmpty={brief.people.length === 0}>
      {brief.people.map((person, index) => (
        <Section key={index}>
          <p className={styles.strong}>
            {person.name} <span className={panel.small}>{person.role}</span>
          </p>
          <p className={styles.body}>
            {person.background} <Cites numbers={person.sources} cite={cite} />
          </p>
          {person.caresAbout ? (
            <p className={styles.why}>
              <strong>What they talk about: </strong>
              {person.caresAbout}
            </p>
          ) : null}
        </Section>
      ))}
    </Block>,
    <Block key="7" title="Who they compete with" isEmpty={brief.competitors.length === 0}>
      {brief.competitors.map((competitor, index) => (
        <Section key={index}>
          <p className={styles.strong}>{competitor.name}</p>
          <p className={styles.body}>
            {competitor.difference} <Cites numbers={competitor.sources} cite={cite} />
          </p>
        </Section>
      ))}
    </Block>,
    <Block key="8" title="Risks and open questions" isEmpty={brief.risks.length === 0}>
      <Section>
        <Facts facts={brief.risks} cite={cite} />
      </Section>
    </Block>,
    <Block
      key="9"
      title="What people say about interviewing here"
      subtitle="Posted by candidates, so take it as a hint."
      isEmpty={brief.interviewReports.length === 0}
    >
      <Section>
        <Facts facts={brief.interviewReports} cite={cite} />
      </Section>
    </Block>,
    <Block
      key="10"
      title="What we could not find"
      subtitle="Do not guess at these in the room. Some make good questions."
      isEmpty={brief.gaps.length === 0}
    >
      <Section>
        <ul className={styles.points}>
          {brief.gaps.map((gap, index) => (
            <li key={index}>{gap}</li>
          ))}
        </ul>
      </Section>
    </Block>,
  ];
}

// --- questions ---------------------------------------------------------------------

function questionBlocks(questions: PrepQuestion[], cite: Cite): Block[] {
  const kinds = (Object.keys(KIND_LABEL) as QuestionKind[]).filter((kind) =>
    questions.some((question) => question.kind === kind),
  );
  return kinds.map((kind) => (
    <Block key={kind} title={KIND_LABEL[kind]} subtitle="Answer aloud first, then open it.">
      {questions
        .filter((question) => question.kind === kind)
        .map((question, index) => (
          <details key={index} className={styles.question} data-testid="prep-question">
            <summary>
              <span>{question.question}</span>
              <Icon name="down" size="sm" />
            </summary>
            <div className={styles.answer}>
              <Basis anchor={question.anchor} cite={cite} />
              <p className={styles.body}>
                <strong>Why they ask: </strong>
                {question.whyAsked}
              </p>
              <h3>What to say</h3>
              <Points points={question.answer} cite={cite} />
              <p className={styles.body}>
                <strong>They may then ask: </strong>
                {question.followUp}
              </p>
              <p className={styles.trap}>
                <strong>Avoid: </strong>
                {question.trap}
              </p>
            </div>
          </details>
        ))}
    </Block>
  ));
}

function askBlocks(ask: AskQuestion[], cite: Cite): Block[] {
  if (ask.length === 0) {
    return [
      <Block key="none" title="Nothing to ask yet">
        <p className={styles.body}>
          No question here could be backed by a source, so none is shown.
        </p>
      </Block>,
    ];
  }
  const rounds = (Object.keys(ROUND_LABEL) as Round[]).filter((round) =>
    ask.some((question) => question.to === round),
  );
  return rounds.map((round) => (
    <Block key={round} title={`Ask the ${ROUND_LABEL[round].toLowerCase()}`.replace(' hr', ' HR')}>
      {ask
        .filter((question) => question.to === round)
        .map((question, index) => (
          <Section key={index}>
            <p className={styles.askText} data-testid="prep-ask">
              {question.question}
            </p>
            <Basis anchor={question.anchor} cite={cite} />
            <p className={styles.body}>{question.whyItIsSharp}</p>
            <dl className={styles.listen}>
              <dt>A good sign</dt>
              <dd>{question.goodAnswer}</dd>
              <dt>A warning sign</dt>
              <dd>{question.warningSign}</dd>
            </dl>
          </Section>
        ))}
    </Block>
  ));
}

// --- estimates and cases -------------------------------------------------------------

const SIGN = { multiply: '×', divide: '÷', add: '+', subtract: '−' } as const;

function Estimate({ estimate, cite }: { estimate: Guesstimate; cite: Cite }) {
  const label = new Map([
    ...estimate.inputs.map((input) => [input.id, input.label] as const),
    ...estimate.steps.map((step) => [step.id, step.label] as const),
  ]);
  return (
    <>
      <Basis anchor={estimate.anchor} cite={cite} />
      <details className={styles.working}>
        <summary>See one way to work it out</summary>
        <h3>Start from</h3>
        <ul className={styles.inputs}>
          {estimate.inputs.map((input) => (
            <li key={input.id}>
              <span>
                {input.label}
                <span className={styles.from}>
                  {input.basis === 'assumption' ? 'Assumed: ' : ''}
                  {input.reason} <Cites numbers={input.sources} cite={cite} />
                </span>
              </span>
              <strong>{writeAmount(input.value, input.unit)}</strong>
            </li>
          ))}
        </ul>
        <h3>Then</h3>
        <ol className={styles.inputs}>
          {estimate.steps.map((step, index) => (
            <li key={step.id}>
              <span>
                {step.label}
                <span className={styles.from}>
                  {label.get(step.left)} {SIGN[step.operation]} {label.get(step.right)}
                </span>
              </span>
              <strong>{writeAmount(estimate.results[index] ?? 0, step.unit)}</strong>
            </li>
          ))}
        </ol>
        {estimate.soundness ? (
          <p className={styles.body}>
            <strong>Does it make sense? </strong>
            {estimate.soundness}
          </p>
        ) : null}
        {estimate.goDeeper ? (
          <p className={styles.body}>
            <strong>If they push further: </strong>
            {estimate.goDeeper}
          </p>
        ) : null}
      </details>
    </>
  );
}

function Case({ item, cite }: { item: PrepCase; cite: Cite }) {
  return (
    <>
      <p className={styles.body}>{item.prompt}</p>
      <Basis anchor={item.anchor} cite={cite} />
      <h3>What you already know</h3>
      <Points points={item.known} cite={cite} />
      <details className={styles.working}>
        <summary>See how to work through it</summary>
        <ol className={styles.approach}>
          {item.approach.map((step, index) => (
            <li key={index}>
              <strong>{step.step}</strong>
              <span className={styles.body}>{step.detail}</span>
            </li>
          ))}
        </ol>
        <h3>What a strong answer lands on</h3>
        <p className={styles.body}>{item.strongAnswer}</p>
        <h3>How they may push back</h3>
        <ul className={styles.points}>
          {item.pushback.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      </details>
    </>
  );
}

function practiceBlocks(practice: PrepPack['practice'], cite: Cite): Block[] {
  if (practice.guesstimates.length + practice.cases.length === 0) {
    return [
      <Block key="none" title="No estimate or case yet">
        <p className={styles.body}>
          None could be built from this job and company without making things up. Add the job
          description, if you have it, and write this again.
        </p>
      </Block>,
    ];
  }
  return [
    <Block key="likelihood" title="Will they give you one?" isEmpty={!practice.likelihood}>
      <p className={styles.body}>{practice.likelihood}</p>
    </Block>,
    ...practice.guesstimates.map((estimate, index) => (
      <Block
        key={`estimate-${index}`}
        title={estimate.question}
        subtitle={estimate.whyThisOne}
        testId="prep-estimate"
      >
        <Estimate estimate={estimate} cite={cite} />
      </Block>
    )),
    ...practice.cases.map((item, index) => (
      <Block key={`case-${index}`} title={item.title} testId="prep-case">
        <Case item={item} cite={cite} />
      </Block>
    )),
  ];
}

function sourceBlocks(sources: PrepSource[]): Block[] {
  return [
    <Block
      key="sources"
      title="Sources"
      subtitle="The numbers beside each statement point here. Open the ones you mean to quote."
    >
      <ol className={styles.sources}>
        {sources.map((source, index) => (
          <li key={index}>
            <SourceLink source={source} />
          </li>
        ))}
      </ol>
    </Block>,
  ];
}
