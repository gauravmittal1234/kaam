import Link from 'next/link';
import type { ReactNode } from 'react';
import { panelStyles as panel } from '@/components/forms';
import { Badge, Card, CardHeader, type BadgeTone } from '@/components/ui';
import { indiaDate, writeDay, writeMoment } from '@/lib/india-time';
import { hostOfLink, isPlainHttpsLink } from '@/lib/web-link';
import { PARTS, type Part } from '../parts';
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
import { PrepProgress, PrepUpkeep, RetryPrepButton } from './PrepControls';
import styles from './prep.module.css';

/**
 * One pack, read a part at a time. Every statement about the company carries the numbers of
 * its sources, and every line written for the candidate says what in their CV, the job or the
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
  cv: 'From your CV',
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
  return (
    <div className={panel.stack}>
      <Link href="/prep" className={panel.back}>
        ← Interview prep
      </Link>
      <Card>
        <CardHeader
          level={1}
          title={prep.roleTitle}
          subtitle={
            <>
              {prep.companyName}
              {prep.startsAt ? ` · Interview on ${writeMoment(prep.startsAt)}, India time` : null}
              {prep.ready
                ? ` · Company researched on ${writeDay(indiaDate(prep.ready.researchedAt))}`
                : null}
            </>
          }
        />
        {isWorking ? <PrepProgress prepId={prep.id} status={prep.status} /> : null}
        {prep.status === 'failed' ? (
          <div className={panel.section}>
            <p className={panel.warn} role="alert" data-testid="prep-failure">
              {prep.failure ?? 'Preparing this did not work.'}
            </p>
            {prep.ready ? <p className={panel.small}>What you had before is still below.</p> : null}
            <RetryPrepButton prepId={prep.id} />
          </div>
        ) : null}
        {prep.ready ? (
          <>
            {prep.ready.brief.isRightCompany ? null : (
              <div className={panel.section}>
                <p className={panel.warn} role="status">
                  We are not sure these sources are about the right company. Check the first few
                  before you rely on them.
                </p>
              </div>
            )}
            <nav className={styles.parts} aria-label="Parts of your preparation">
              {PARTS.map((each) => (
                <Link
                  key={each.id}
                  href={`/prep/${prep.id}?part=${each.id}`}
                  aria-current={each.id === part ? 'page' : undefined}
                  scroll={false}
                >
                  {each.label}
                </Link>
              ))}
            </nav>
          </>
        ) : null}
      </Card>
      {prep.ready ? <PartBody prepId={prep.id} part={part} ready={prep.ready} /> : null}
      {isWorking ? null : (
        <Card>
          <div className={panel.section}>
            <PrepUpkeep
              prepId={prep.id}
              canAddJob={prep.roleId === null}
              aboutInterview={prep.aboutInterview}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

function PartBody({ prepId, part, ready }: { prepId: number; part: Part; ready: Ready }) {
  const cite = { prepId, sources: ready.sources };
  if (part === 'company') return <Company brief={ready.brief} cite={cite} />;
  if (part === 'questions') return <Questions questions={ready.pack.questions} cite={cite} />;
  if (part === 'ask') return <Ask ask={ready.pack.ask} cite={cite} />;
  if (part === 'practice') return <PracticePart practice={ready.pack.practice} cite={cite} />;
  if (part === 'sources') return <Sources sources={ready.sources} />;
  return <Start pack={ready.pack} cite={cite} />;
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

/** What a question rests on. The CV and the job are quoted; the company is cited. */
function Basis({ anchor, cite }: { anchor: Anchor; cite: Cite }) {
  if (anchor.from === 'company') {
    return (
      <p className={styles.basis}>
        From what is known about the company <Cites numbers={anchor.sources} cite={cite} />
      </p>
    );
  }
  return (
    <p className={styles.basis}>
      {anchor.from === 'cv' ? 'Your CV' : 'The job'}: “{anchor.quote}”
    </p>
  );
}

function Points({ points, cite }: { points: Point[]; cite: Cite }) {
  if (points.length === 0) return null;
  return (
    <ul className={styles.points}>
      {points.map((point, index) => (
        <li key={index}>
          {point.text} <Cites numbers={point.sources} cite={cite} />
          {(point.from === 'cv' || point.from === 'job') && point.quote ? (
            <span className={styles.from}>
              {point.from === 'cv' ? 'Your CV' : 'The job'}: “{point.quote}”
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** A card of a part. Nothing is drawn when there is nothing in it. */
function Block({
  title,
  subtitle,
  isEmpty = false,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  isEmpty?: boolean;
  children: ReactNode;
}) {
  if (isEmpty) return null;
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      {children}
    </Card>
  );
}

const Section = ({ children }: { children: ReactNode }) => (
  <section className={panel.section}>{children}</section>
);

const NotEnough = ({ children }: { children: ReactNode }) => (
  <Card>
    <Section>
      <p className={panel.small}>{children}</p>
    </Section>
  </Card>
);

// --- read this first ---------------------------------------------------------------

function Start({ pack, cite }: { pack: PrepPack; cite: Cite }) {
  const { start } = pack;
  const part = (id: Part, label: string) => (
    <Link href={`/prep/${cite.prepId}?part=${id}`}>{label}</Link>
  );
  return (
    <>
      {start.oneThing ? (
        <Card className={styles.lead}>
          <p className={styles.leadLabel}>If they remember one thing about you</p>
          <p className={styles.leadText}>{start.oneThing}</p>
        </Card>
      ) : null}
      <Block title="Know these before you walk in" isEmpty={start.essentials.length === 0}>
        <Section>
          <Points points={start.essentials} cite={cite} />
        </Section>
      </Block>
      <Block
        title="Tell me about yourself"
        subtitle="The points to make, in order. Say them in your own words."
        isEmpty={start.intro.length === 0}
      >
        <Section>
          <Points points={start.intro} cite={cite} />
        </Section>
      </Block>
      <Block
        title="Why this company, and why you"
        isEmpty={start.whyCompany.length + start.whyYou.length === 0}
      >
        <Section>
          <h3>Why this company</h3>
          <Points points={start.whyCompany} cite={cite} />
          <h3>Why you</h3>
          <Points points={start.whyYou} cite={cite} />
        </Section>
      </Block>
      <Block
        title="Where they may doubt you"
        subtitle="Better that you raise it well than that they find it."
        isEmpty={start.gaps.length === 0}
      >
        {start.gaps.map((gap, index) => (
          <Section key={index}>
            <p className={styles.strong}>{gap.gap}</p>
            <Basis anchor={gap.anchor} cite={cite} />
            <p className={styles.body}>{gap.howToHandle}</p>
          </Section>
        ))}
      </Block>
      <Block title="What each interviewer looks for" isEmpty={start.rounds.length === 0}>
        {start.rounds.map((round, index) => (
          <Section key={index}>
            <p className={styles.strong}>{ROUND_LABEL[round.round]}</p>
            <p className={styles.body}>{round.looksFor}</p>
            <Points points={round.howToShowIt} cite={cite} />
          </Section>
        ))}
      </Block>
      <Block title="How to use the time you have">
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
      </Block>
    </>
  );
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

function Company({ brief, cite }: { brief: CompanyBrief; cite: Cite }) {
  const listing = LISTING_LABEL[brief.listing];
  return (
    <>
      <Block title="In short" subtitle={listing}>
        <Section>
          <p className={styles.body}>
            {brief.summary.text} <Cites numbers={brief.summary.sources} cite={cite} />
          </p>
          <h3>What to make of it</h3>
          <p className={styles.body}>
            {brief.thesis.text} <Cites numbers={brief.thesis.sources} cite={cite} />
          </p>
        </Section>
      </Block>
      <Block title="How it makes money" isEmpty={brief.business.length === 0}>
        <Section>
          <Facts facts={brief.business} cite={cite} />
        </Section>
      </Block>
      <Block
        title="The numbers"
        subtitle="“Reported” is from filings or results. Say which when you quote one."
        isEmpty={brief.money.length + brief.moneyTable.rows.length === 0}
      >
        <Section>
          <MoneyTable table={brief.moneyTable} cite={cite} />
          <Facts facts={brief.money} cite={cite} />
        </Section>
      </Block>
      <Block title="In the news" isEmpty={brief.news.length === 0}>
        {brief.news.map((item, index) => (
          <Section key={index}>
            {item.date ? <p className={styles.meta}>{item.date}</p> : null}
            <p className={styles.body}>
              {item.text} <Cites numbers={item.sources} cite={cite} />
            </p>
            <p className={styles.why}>Why it matters to you: {item.whyItMatters}</p>
          </Section>
        ))}
      </Block>
      <Block title="Projects, now and coming" isEmpty={brief.projects.length === 0}>
        {brief.projects.map((project, index) => (
          <Section key={index}>
            <div className={panel.between}>
              <p className={styles.strong}>{project.name}</p>
              <Badge tone={STATE_LABEL[project.state].tone}>
                {STATE_LABEL[project.state].text}
              </Badge>
            </div>
            <p className={styles.body}>
              {project.detail} <Cites numbers={project.sources} cite={cite} />
            </p>
          </Section>
        ))}
      </Block>
      <Block title="Founders and leaders" isEmpty={brief.people.length === 0}>
        {brief.people.map((person, index) => (
          <Section key={index}>
            <p className={styles.strong}>
              {person.name} <span className={panel.small}>{person.role}</span>
            </p>
            <p className={styles.body}>
              {person.background} <Cites numbers={person.sources} cite={cite} />
            </p>
            {person.caresAbout ? (
              <p className={styles.why}>What they talk about: {person.caresAbout}</p>
            ) : null}
          </Section>
        ))}
      </Block>
      <Block title="Who they compete with" isEmpty={brief.competitors.length === 0}>
        {brief.competitors.map((competitor, index) => (
          <Section key={index}>
            <p className={styles.strong}>{competitor.name}</p>
            <p className={styles.body}>
              {competitor.difference} <Cites numbers={competitor.sources} cite={cite} />
            </p>
          </Section>
        ))}
      </Block>
      <Block title="Risks and open questions" isEmpty={brief.risks.length === 0}>
        <Section>
          <Facts facts={brief.risks} cite={cite} />
        </Section>
      </Block>
      <Block
        title="What people say about interviewing here"
        subtitle="Posted by candidates, so take it as a hint."
        isEmpty={brief.interviewReports.length === 0}
      >
        <Section>
          <Facts facts={brief.interviewReports} cite={cite} />
        </Section>
      </Block>
      <Block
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
      </Block>
    </>
  );
}

// --- questions ---------------------------------------------------------------------

function Questions({ questions, cite }: { questions: PrepQuestion[]; cite: Cite }) {
  const kinds = (Object.keys(KIND_LABEL) as QuestionKind[]).filter((kind) =>
    questions.some((question) => question.kind === kind),
  );
  return kinds.map((kind) => (
    <Block key={kind} title={KIND_LABEL[kind]} subtitle="Answer aloud first, then open it.">
      {questions
        .filter((question) => question.kind === kind)
        .map((question, index) => (
          <details key={index} className={styles.question} data-testid="prep-question">
            <summary>{question.question}</summary>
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

function Ask({ ask, cite }: { ask: AskQuestion[]; cite: Cite }) {
  if (ask.length === 0) {
    return <NotEnough>No question here could be backed by a source, so none is shown.</NotEnough>;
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
    <Card data-testid="prep-estimate">
      <CardHeader title={estimate.question} subtitle={estimate.whyThisOne} />
      <Section>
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
      </Section>
    </Card>
  );
}

function CaseCard({ item, cite }: { item: PrepCase; cite: Cite }) {
  return (
    <Card data-testid="prep-case">
      <CardHeader title={item.title} />
      <Section>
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
      </Section>
    </Card>
  );
}

function PracticePart({ practice, cite }: { practice: PrepPack['practice']; cite: Cite }) {
  if (practice.guesstimates.length + practice.cases.length === 0) {
    return (
      <NotEnough>
        No estimate or case could be built from this job and company without making things up. Add
        the job description, if you have it, and write this again.
      </NotEnough>
    );
  }
  return (
    <>
      {practice.likelihood ? (
        <Card>
          <CardHeader title="Will they give you one?" />
          <Section>
            <p className={styles.body}>{practice.likelihood}</p>
          </Section>
        </Card>
      ) : null}
      {practice.guesstimates.map((estimate, index) => (
        <Estimate key={index} estimate={estimate} cite={cite} />
      ))}
      {practice.cases.map((item, index) => (
        <CaseCard key={index} item={item} cite={cite} />
      ))}
    </>
  );
}

function Sources({ sources }: { sources: PrepSource[] }) {
  return (
    <Block
      title="Sources"
      subtitle="The numbers beside each statement point here. Open the ones you mean to quote."
    >
      <Section>
        <ol className={styles.sources}>
          {sources.map((source, index) => (
            <li key={index}>
              {isPlainHttpsLink(source.url) ? (
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.title || hostOfLink(source.url)}
                </a>
              ) : (
                source.title
              )}
              <span className={styles.from}>{hostOfLink(source.url)}</span>
            </li>
          ))}
        </ol>
      </Section>
    </Block>
  );
}
