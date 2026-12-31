import Link from 'next/link';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  Icon,
  Segmented,
  Stack,
  BackLink,
  type BadgeTone,
} from '@/components/ui';
import { CompanyLink } from '@/modules/company-pages/components/CompanyLink';
import { indiaDate, writeNearDay, writeMoment } from '@/lib/india-time';
import { countdown } from '../countdown';
import { firstSentence } from '../first-sentence';
import { TABS, type Part } from '../parts';
import { sayResume } from '../say-resume';
import type {
  AskQuestion,
  CompanyBrief,
  Guesstimate,
  PrepCase,
  PrepPack,
  PrepQuestion,
  PrepSource,
  PrepView,
  QuestionKind,
  Round,
} from '../types';
import { AskPicks } from './AskPicks';
import { Calculator } from './Calculator';
import { Deck, type Slide } from './Deck';
import {
  Basis,
  Block,
  CitedHere,
  Cites,
  Facts,
  MoneyTable,
  Points,
  Section,
  SourceLink,
  numbersIn,
  type Cite,
  type Ready,
} from './pieces';
import { Practise } from './Practise';
import { PrepProgress, PrepUpkeep, UnfinishedPrep } from './PrepControls';
import { PrintAll } from './PrintAll';
import { SheetPart } from './SheetPart';
import { MoneyColumns } from './MoneyColumns';
import { keyOf } from './store-key';
import styles from './prep.module.css';

/**
 * One pack, read a part at a time: a briefing in cards, the company at a glance, questions to
 * say aloud. All of it is outside or AI text, so it is only ever shown as text.
 */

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

export function PrepReader({
  prep,
  part,
  now = new Date(),
}: {
  prep: PrepView;
  part: Part;
  now?: Date;
}) {
  const isWorking = prep.status === 'researching' || prep.status === 'writing';
  const isFailed = prep.status === 'failed';
  const { ready } = prep;
  const off = prep.startsAt ? countdown(prep.startsAt, now) : null;
  return (
    <Stack>
      <header className={styles.head}>
        <BackLink href="/prep" label="Interview prep" />
        <div>
          <CompanyMark name={prep.companyName} logo={null} size="lg" />
          <div>
            <h1>{prep.roleTitle}</h1>
            <p>
              <CompanyLink id={prep.companyId} name={prep.companyName} />
              {prep.startsAt ? ` · Interview on ${writeMoment(prep.startsAt)}, India time` : null}
            </p>
          </div>
          {off && off !== 'Done' ? <strong className={styles.off}>{off}</strong> : null}
          {ready ? (
            <ButtonLink
              href={`/prep/${prep.id}/practice`}
              variant="primary"
              className={styles.practise}
            >
              <Icon name="mic" size="sm" />
              Practice interview
            </ButtonLink>
          ) : null}
        </div>
      </header>
      {isWorking ? (
        <Card>
          <PrepProgress prepId={prep.id} status={prep.status} />
        </Card>
      ) : null}
      {isFailed ? (
        <UnfinishedPrep
          prepId={prep.id}
          failure={prep.failure}
          canAddJob={prep.roleId === null}
          needsJob={prep.roleId === null && !prep.hasJobText}
          aboutInterview={prep.aboutInterview}
          hasOld={ready !== null}
        />
      ) : null}
      {ready ? <Reader prep={prep} ready={ready} part={part} /> : null}
      {isWorking || isFailed ? null : (
        <div className={styles.upkeep} data-wide={(ready && part === 'company') || undefined}>
          <PrepUpkeep
            prepId={prep.id}
            canAddJob={prep.roleId === null}
            aboutInterview={prep.aboutInterview}
          />
        </div>
      )}
    </Stack>
  );
}

/** The parts in a line, and the open one under it. */
function Reader({ prep, ready: stored, part }: { prep: PrepView; ready: Ready; part: Part }) {
  const ready = { ...stored, pack: sayResume(stored.pack) };
  const cite = { prepId: prep.id, sources: ready.sources };
  const { pack, brief } = ready;
  const to = (id: Part) => `/prep/${prep.id}?part=${id}`;
  const asked = part === 'ask' || part === 'questions';
  return (
    <>
      <PrintAll />
      <nav className={styles.parts} aria-label="Parts of your preparation">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={to(tab.id)}
            aria-current={tab.holds.includes(part) ? 'page' : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {asked ? (
        <div className={styles.column}>
          <Segmented
            isBlock
            label="Who asks"
            current={part}
            options={[
              {
                value: 'questions',
                label: 'They may ask',
                count: pack.questions.length,
                href: to('questions'),
              },
              { value: 'ask', label: 'You ask them', count: pack.ask.length, href: to('ask') },
            ]}
          />
        </div>
      ) : null}
      {brief.isRightCompany ? null : (
        <p className={styles.alert} role="status">
          <Icon name="alert" size="sm" />
          <span>
            We are not sure these sources are about the right company. Check the first few before
            you rely on them.
          </span>
        </p>
      )}
      {part === 'start' ? <Deck slides={slidesOf(pack, brief, cite)} /> : null}
      {part === 'company' ? <Company brief={brief} cite={cite} /> : null}
      {part === 'questions' ? (
        <Questions
          questions={pack.questions}
          cite={cite}
          storeKey={keyOf(prep.id, prep.writtenAt, 'said')}
        />
      ) : null}
      {part === 'ask' ? (
        <Ask ask={pack.ask} cite={cite} storeKey={keyOf(prep.id, prep.writtenAt, 'ask')} />
      ) : null}
      {part === 'practice' ? <Practice practice={pack.practice} cite={cite} /> : null}
      {part === 'sources' ? <Sources sources={ready.sources} /> : null}
      <div className={styles.under} data-wide={part === 'company' || undefined}>
        {part === 'sources' ? null : (
          <CitedHere numbers={numbersIn(part, ready)} sources={ready.sources} />
        )}
        <p>
          Researched {writeNearDay(indiaDate(ready.researchedAt))}.{' '}
          {part === 'sources' || ready.sources.length === 0 ? null : (
            <Link href={to('sources')}>
              {ready.sources.length === 1
                ? 'The one source'
                : `All ${ready.sources.length} sources`}
            </Link>
          )}
        </p>
      </div>
    </>
  );
}

// --- the briefing ------------------------------------------------------------------

function slidesOf(pack: PrepPack, brief: CompanyBrief, cite: Cite): Slide[] {
  const { start } = pack;
  const to = (id: Part) => `/prep/${cite.prepId}?part=${id}`;
  const { first, rest } = firstSentence(start.oneThing);
  const slides: (Slide & { isEmpty?: boolean })[] = [
    {
      id: 'know',
      title: 'Know these',
      from: 5,
      isEmpty: start.essentials.length === 0 && !first,
      content: (
        <>
          {first ? (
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
          ) : null}
          <div className={styles.know}>
            <Block title="Know these before you walk in" isEmpty={start.essentials.length === 0}>
              <Points points={start.essentials} cite={cite} isShort />
            </Block>
            <MoneyColumns table={brief.moneyTable} />
          </div>
        </>
      ),
    },
    {
      id: 'intro',
      title: 'Your introduction',
      from: 5,
      isEmpty: start.intro.length === 0,
      content: (
        <Block
          title="Tell me about yourself"
          subtitle="The points to make, in order. Say them in your own words."
        >
          <Points points={start.intro} cite={cite} isOrdered />
        </Block>
      ),
    },
    {
      id: 'why',
      title: 'Why them, why you',
      from: 15,
      isEmpty: start.whyCompany.length + start.whyYou.length === 0,
      content: (
        <Block title="Why this company, and why you">
          <h3>Why this company</h3>
          <Points points={start.whyCompany} cite={cite} isShort />
          <h3>Why you</h3>
          <Points points={start.whyYou} cite={cite} isShort />
        </Block>
      ),
    },
    {
      id: 'doubts',
      title: 'Their doubts',
      from: 15,
      isEmpty: start.gaps.length === 0,
      content: (
        <Block
          title="Where they may doubt you"
          subtitle="Better that you raise it well than that they find it."
        >
          {start.gaps.map((gap, index) => (
            <Section key={index}>
              <p className={styles.strong}>{gap.gap}</p>
              <Basis anchor={gap.anchor} cite={cite} isTucked />
              <p className={styles.body}>{gap.howToHandle}</p>
            </Section>
          ))}
        </Block>
      ),
    },
    {
      id: 'rounds',
      title: 'Who you meet',
      from: 15,
      isEmpty: start.rounds.length === 0,
      content: (
        <Block title="What each interviewer looks for">
          {start.rounds.map((round, index) => (
            <details key={index} className={styles.round} name="round" open={index === 0}>
              <summary>
                {ROUND_LABEL[round.round]}
                <Icon name="down" size="sm" />
              </summary>
              <p className={styles.body}>{round.looksFor}</p>
              <Points points={round.howToShowIt} cite={cite} isShort />
            </details>
          ))}
        </Block>
      ),
    },
    {
      id: 'more',
      title: 'With an hour',
      from: 60,
      content: (
        <Block title="With an hour, do these too">
          <ul className={styles.todo}>
            {(
              [
                ['company', 'Read the company', 'What it earns, what is new, who runs it'],
                ['questions', 'Say five answers aloud', 'Then open what to say'],
                ['ask', 'Pick two questions to ask', 'They go on a card to take along'],
                ['practice', 'Work one estimate on paper', 'Then check it with the calculator'],
              ] as const
            ).map(([id, title, about]) => (
              <li key={id}>
                <Link href={to(id)}>
                  <span>
                    <b>{title}</b>
                    <small>{about}</small>
                  </span>
                  <Icon name="next" size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        </Block>
      ),
    },
  ];
  return slides.flatMap(({ isEmpty, ...slide }) => (isEmpty ? [] : [slide]));
}

// --- the company -------------------------------------------------------------------

function Company({ brief, cite }: { brief: CompanyBrief; cite: Cite }) {
  const listing = LISTING_LABEL[brief.listing];
  return (
    <div className={styles.company}>
      <section className={styles.short}>
        <div>
          {listing ? <p className={styles.listing}>{listing}</p> : null}
          <h2>In short</h2>
          <p className={styles.big}>
            {brief.summary.text} <Cites numbers={brief.summary.sources} cite={cite} />
          </p>
          <div className={styles.thesis}>
            <h3>What to make of it</h3>
            <p>
              {brief.thesis.text} <Cites numbers={brief.thesis.sources} cite={cite} />
            </p>
          </div>
        </div>
        <MoneyColumns table={brief.moneyTable} isDark />
      </section>
      <div className={styles.sheet}>
        <SheetPart
          title="The numbers"
          note="“Reported” is from filings or results. Say which when you quote one."
          isEmpty={brief.money.length + brief.moneyTable.rows.length === 0}
          isOpen
        >
          <MoneyTable table={brief.moneyTable} cite={cite} />
          <Facts facts={brief.money} cite={cite} />
        </SheetPart>
        <SheetPart title="How it makes money" isEmpty={brief.business.length === 0}>
          <Facts facts={brief.business} cite={cite} />
        </SheetPart>
        <SheetPart title="In the news" isEmpty={brief.news.length === 0}>
          <ol className={styles.timeline}>
            {brief.news.map((item, index) => (
              <li key={index}>
                {item.date ? <p className={styles.meta}>{item.date}</p> : null}
                <p className={styles.body}>
                  {item.text} <Cites numbers={item.sources} cite={cite} />
                </p>
                <p className={styles.why}>
                  <strong>Why it matters to you: </strong>
                  {item.whyItMatters}
                </p>
              </li>
            ))}
          </ol>
        </SheetPart>
        <SheetPart title="Projects, now and coming" isEmpty={brief.projects.length === 0}>
          {brief.projects.map((project, index) => (
            <Section key={index}>
              <div className={styles.named}>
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
        </SheetPart>
        <SheetPart title="Founders and leaders" isEmpty={brief.people.length === 0}>
          {brief.people.map((person, index) => (
            <Section key={index}>
              <div className={styles.person}>
                <Avatar name={person.name} />
                <p>
                  <b>{person.name}</b>
                  {person.role}
                </p>
              </div>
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
        </SheetPart>
        <SheetPart title="Who they compete with" isEmpty={brief.competitors.length === 0}>
          {brief.competitors.map((competitor, index) => (
            <p key={index} className={styles.body}>
              <strong>{competitor.name}: </strong>
              {competitor.difference} <Cites numbers={competitor.sources} cite={cite} />
            </p>
          ))}
        </SheetPart>
        <SheetPart title="Risks and open questions" isEmpty={brief.risks.length === 0}>
          <Facts facts={brief.risks} cite={cite} />
        </SheetPart>
        <SheetPart
          title="Interviewing here"
          note="Posted by candidates, so take it as a hint."
          isEmpty={brief.interviewReports.length === 0}
        >
          <Facts facts={brief.interviewReports} cite={cite} />
        </SheetPart>
        <SheetPart
          title="What we could not find"
          note="Do not guess at these in the room. Some make good questions."
          isEmpty={brief.gaps.length === 0}
        >
          <ul className={styles.points}>
            {brief.gaps.map((gap, index) => (
              <li key={index}>{gap}</li>
            ))}
          </ul>
        </SheetPart>
      </div>
    </div>
  );
}

// --- questions ---------------------------------------------------------------------

function Questions({
  questions,
  cite,
  storeKey,
}: {
  questions: PrepQuestion[];
  cite: Cite;
  storeKey: string;
}) {
  if (questions.length === 0) {
    return (
      <Nothing title="No questions yet">
        None could be backed by your resume, the job or a source, so none is shown.
      </Nothing>
    );
  }
  return (
    <Practise
      storeKey={storeKey}
      questions={questions.map((question) => ({
        question: question.question,
        kind: KIND_LABEL[question.kind],
        answer: (
          <div className={styles.answer}>
            <h3>What to say</h3>
            <Points points={question.answer} cite={cite} />
            <p className={styles.trap}>
              <strong>Avoid: </strong>
              {question.trap}
            </p>
            <p className={styles.body}>
              <strong>Why they ask: </strong>
              {question.whyAsked}
            </p>
            <p className={styles.body}>
              <strong>They may then ask: </strong>
              {question.followUp}
            </p>
            <Basis anchor={question.anchor} cite={cite} />
          </div>
        ),
      }))}
    />
  );
}

function Ask({ ask, cite, storeKey }: { ask: AskQuestion[]; cite: Cite; storeKey: string }) {
  if (ask.length === 0) {
    return (
      <Nothing title="Nothing to ask yet">
        No question here could be backed by a source, so none is shown.
      </Nothing>
    );
  }
  return (
    <AskPicks
      storeKey={storeKey}
      questions={ask.map((question) => ({
        question: question.question,
        to: ROUND_LABEL[question.to].toLowerCase().replace(' hr', ' HR'),
        about: (
          <>
            <p className={styles.body}>{question.whyItIsSharp}</p>
            <details className={styles.listen}>
              <summary>What to listen for</summary>
              <dl>
                <dt>A good sign</dt>
                <dd>{question.goodAnswer}</dd>
                <dt>A warning sign</dt>
                <dd>{question.warningSign}</dd>
              </dl>
            </details>
            <Basis anchor={question.anchor} cite={cite} />
          </>
        ),
      }))}
    />
  );
}

function Nothing({ title, children }: { title: string; children: string }) {
  return (
    <div className={styles.column}>
      <Block title={title}>
        <p className={styles.body}>{children}</p>
      </Block>
    </div>
  );
}

// --- estimates and cases -------------------------------------------------------------

function Estimate({ estimate, cite }: { estimate: Guesstimate; cite: Cite }) {
  return (
    <>
      <Basis anchor={estimate.anchor} cite={cite} />
      <details className={styles.working}>
        <summary>See one way to work it out</summary>
        <Calculator
          estimate={{
            inputs: estimate.inputs,
            steps: estimate.steps,
            results: estimate.results,
          }}
        />
        <details className={styles.listen}>
          <summary>Where the numbers come from</summary>
          <ul className={styles.points}>
            {estimate.inputs.map((input) => (
              <li key={input.id}>
                <strong>{input.label}: </strong>
                {input.basis === 'assumption' ? 'Assumed: ' : ''}
                {input.reason} <Cites numbers={input.sources} cite={cite} />
              </li>
            ))}
          </ul>
        </details>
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

function Practice({ practice, cite }: { practice: PrepPack['practice']; cite: Cite }) {
  if (practice.guesstimates.length + practice.cases.length === 0) {
    return (
      <Nothing title="No estimate or case yet">
        None could be built from this job and company without making things up. Add the job
        description, if you have it, and write this again.
      </Nothing>
    );
  }
  return (
    <div className={styles.column}>
      {practice.likelihood ? (
        <p className={styles.likelihood}>
          <Icon name="info" size="sm" />
          <span>
            <strong>Will they give you one? </strong>
            {practice.likelihood}
          </span>
        </p>
      ) : null}
      {practice.guesstimates.map((estimate, index) => (
        <Block
          key={`estimate-${index}`}
          title={estimate.question}
          subtitle={estimate.whyThisOne}
          testId="prep-estimate"
        >
          <Estimate estimate={estimate} cite={cite} />
        </Block>
      ))}
      {practice.cases.map((item, index) => (
        <Block key={`case-${index}`} title={item.title} testId="prep-case">
          <Case item={item} cite={cite} />
        </Block>
      ))}
    </div>
  );
}

function Sources({ sources }: { sources: PrepSource[] }) {
  return (
    <div className={styles.column}>
      <Block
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
      </Block>
    </div>
  );
}
