'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveLinkedInAction, writeLinkedInAction } from '@/app/actions/linkedin';
import { ResumeHeader } from '@/components/ResumeHeader';
import { Avatar, Button, Icon, Stack, TextAreaField, useToast, ActionBar } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import {
  asText,
  jobsOf,
  judgeAbout,
  judgeHeadline,
  plainAbout,
  plainHeadlines,
  skillPlan,
  type Offered,
  type Reason,
} from '../../linkedin/plain';
import {
  ABOUT_MAX,
  ABOUT_OPENING,
  HEADLINE_MAX,
  JOB_MAX,
  type Choices,
  type Demand,
  type Makeover,
  type Wanted,
} from '../../linkedin/types';
import type { ResumeSource } from '../../types';
import styles from './linkedin.module.css';

const STEPS = ['headline', 'about', 'jobs', 'skills', 'finish'] as const;
type Step = (typeof STEPS)[number];
const STEP_LABEL: Record<Step, string> = {
  headline: 'Headline',
  about: 'About',
  jobs: 'Jobs',
  skills: 'Skills',
  finish: 'Last checks',
};
const SAVE_AFTER_MS = 700;

export interface LinkedInFacts {
  source: ResumeSource;
  wanted: Wanted;
  demand: Demand;
  /** The address of their web resume, when it is live. */
  webResume: string | null;
  /** Whether their resume carries a LinkedIn link. */
  hasLink: boolean;
  isWriterOn: boolean;
  toImprove: number;
}

export function LinkedInMakeover({
  facts,
  initial,
  isUsedUp = false,
  note = null,
}: {
  facts: LinkedInFacts;
  initial: Makeover;
  /** This month’s are used. `note` says when there is more. */
  isUsedUp?: boolean;
  note?: ReactNode;
}) {
  const { source, wanted, demand } = facts;
  const [makeover, setMakeover] = useState(initial);
  const [choices, setChoices] = useState(initial.choices);
  const [step, setStep] = useState<Step>('headline');
  const [isWriting, setIsWriting] = useState(false);
  const { failed, save } = useSaving(choices);
  const toast = useToast();
  const steps = useRef<HTMLElement>(null);
  const { written } = makeover;

  const plain = useMemo(
    () => ({
      headlines: plainHeadlines(source, wanted, demand),
      about: plainAbout(source, demand),
      jobs: jobsOf(source),
      skills: skillPlan(source, demand),
    }),
    [source, wanted, demand],
  );
  const headlines: Offered[] = [
    ...(written?.headlines ?? []).map((text) => ({ name: 'Written for you', text })),
    ...plain.headlines,
  ].slice(0, 3);
  const picked = headlines[choices.headline] ?? headlines[0];
  const headline = choices.headlineText ?? picked?.text ?? '';
  const about = choices.aboutText ?? written?.about ?? plain.about;
  const jobs = plain.jobs.map((job) => ({
    ...job,
    text: choices.jobTexts[job.key] ?? asText(written?.jobs[job.key] ?? job.lines),
  }));
  const checks = checksFor(facts);
  const parts: Record<Step, string[]> = {
    headline: ['headline'],
    about: ['about'],
    jobs: jobs.filter((job) => job.text).map((job) => `job:${job.key}`),
    skills: plain.skills.asked.length + plain.skills.rest.length > 0 ? ['skills'] : [],
    finish: checks.map((check) => check.id),
  };
  const all = STEPS.flatMap((each) => parts[each]);
  const isDone = (id: string) => choices.done.includes(id);
  const done = all.filter(isDone).length;

  function change(update: Partial<Choices>) {
    setChoices((now) => ({ ...now, ...update }));
  }
  const tick = (id: string, isOn: boolean) =>
    setChoices((now) => ({
      ...now,
      done: isOn ? [...new Set([...now.done, id])] : now.done.filter((one) => one !== id),
    }));
  function open(next: Step) {
    setStep(next);
    steps.current?.scrollIntoView({ block: 'nearest' });
  }

  async function write() {
    setIsWriting(true);
    await save();
    const result = await writeLinkedInAction().catch(() => ({
      ok: false as const,
      error: 'Not sent. Check your connection.',
    }));
    setIsWriting(false);
    if (!result.ok) return toast(result.error);
    setMakeover(result.makeover);
    setChoices(result.makeover.choices);
    setStep('headline');
    toast('Written. Read it before you use it.');
  }

  const isEdited =
    choices.headlineText !== null ||
    choices.aboutText !== null ||
    Object.keys(choices.jobTexts).length > 0;
  const next = STEPS[STEPS.indexOf(step) + 1];

  return (
    <Stack>
      <ResumeHeader
        current="linkedin"
        toImprove={facts.toImprove}
        subtitle={
          failed ? (
            <span role="status" className={styles.bad}>
              {failed}
            </span>
          ) : (
            'You paste. Rolish never touches LinkedIn.'
          )
        }
        actions={
          facts.isWriterOn ? (
            <div className={`${styles.write} ${phone.wide}`}>
              <Button
                variant={written ? 'outline' : 'primary'}
                busy={isWriting}
                disabled={isUsedUp || makeover.runsLeft === 0}
                onClick={write}
              >
                <Icon name="edit" size="sm" />
                {isWriting ? 'Writing' : written ? 'Write it again' : 'Write it better with AI'}
              </Button>
              <small>
                {isUsedUp
                  ? 'Used up for this month'
                  : makeover.runsLeft === 0
                    ? 'Used up for today'
                    : isEdited
                      ? 'Replaces your edits here'
                      : `${makeover.runsLeft} left today`}
              </small>
            </div>
          ) : null
        }
      />
      {failed ? (
        <p role="alert" className={`${styles.bad} ${phone.phone}`}>
          {failed}
        </p>
      ) : null}
      {note}
      <nav ref={steps} className={styles.steps} aria-label="Parts of your profile">
        <ol>
          {STEPS.map((each) => {
            const ids = parts[each];
            const count = ids.filter(isDone).length;
            const isAll = ids.length > 0 && count === ids.length;
            return (
              <li key={each} data-done={isAll || undefined}>
                <button
                  type="button"
                  aria-current={step === each ? 'step' : undefined}
                  onClick={() => open(each)}
                >
                  <span className={styles.dot} aria-hidden="true">
                    {isAll ? <Icon name="check" size="sm" /> : STEPS.indexOf(each) + 1}
                  </span>
                  <span>
                    {STEP_LABEL[each]}
                    <small>
                      {isAll ? 'Done' : ids.length > 1 ? `${count} of ${ids.length}` : 'To do'}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p data-testid="linkedin-done">
          <b>{done}</b> of {all.length} done
        </p>
      </nav>

      <div className={styles.desk}>
        <Preview
          source={source}
          step={step}
          headline={headline}
          about={about}
          jobs={jobs}
          skills={[...plain.skills.asked, ...plain.skills.rest].map(({ name }) => name)}
          isWriting={isWriting}
          onOpen={open}
        />

        <section
          className={styles.panel}
          aria-labelledby="linkedin-step"
          data-testid="linkedin-panel"
          key={step}
        >
          <h2 id="linkedin-step" className={phone.wide}>
            {STEP_LABEL[step]}
          </h2>
          {step === 'headline' ? (
            <>
              <p>{sayWho(Boolean(written?.headlines.length), makeover.isOld)}</p>
              <fieldset className={styles.options}>
                <legend className="visually-hidden">Choose a headline</legend>
                {headlines.map((option, index) => {
                  const isPicked = option === picked;
                  return (
                    <label key={option.text} data-picked={isPicked || undefined}>
                      <input
                        type="radio"
                        name="headline"
                        checked={isPicked}
                        onChange={() => change({ headline: index, headlineText: null })}
                      />
                      <span>
                        <small>{option.name}</small>
                        <b>{option.text}</b>
                        {isPicked ? (
                          <>
                            {option.care ? <em>{option.care}</em> : null}
                            <Reasons
                              reasons={judgeHeadline(option.text, wanted, demand).filter(
                                ({ isGood }) => isGood,
                              )}
                            />
                          </>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
              <Editor
                label="Make it yours"
                value={headline}
                max={HEADLINE_MAX}
                rows={3}
                onChange={(text) => change({ headlineText: text })}
              />
              <Use
                id="headline"
                what="headline"
                text={headline}
                isMain={written !== null}
                isDone={isDone('headline')}
                onTick={tick}
              />
              <Now
                label="Your headline on LinkedIn today"
                value={choices.nowHeadline}
                max={400}
                onChange={(nowHeadline) => change({ nowHeadline })}
                before={judgeHeadline(choices.nowHeadline, wanted, demand)}
                after={judgeHeadline(headline, wanted, demand)}
                afterText={headline}
              />
            </>
          ) : null}
          {step === 'about' ? (
            <>
              <p>{sayWho(Boolean(written?.about), makeover.isOld)}</p>
              <Editor
                label="About"
                value={about}
                max={ABOUT_MAX}
                rows={14}
                onChange={(text) => change({ aboutText: text })}
              />
              <Reasons reasons={judgeAbout(about, wanted, demand)} />
              {jobs.every((job) => job.lines.length === 0) ? (
                <p className={styles.gap}>
                  Your profile says little yet. <Link href="/profile">Add what you did</Link>
                </p>
              ) : null}
              <Use
                id="about"
                what="About text"
                text={about}
                isMain={written !== null}
                isDone={isDone('about')}
                onTick={tick}
              />
              <Now
                label="Your About text on LinkedIn today"
                value={choices.nowAbout}
                max={4000}
                onChange={(nowAbout) => change({ nowAbout })}
                before={judgeAbout(choices.nowAbout, wanted, demand)}
                after={judgeAbout(about, wanted, demand)}
                afterText={about}
              />
            </>
          ) : null}
          {step === 'jobs' ? (
            <>
              <p>
                {written && Object.keys(written.jobs).length > 0
                  ? 'Reworded by AI, one line for one line. Every figure is yours.'
                  : 'Your own lines, the strongest first.'}
              </p>
              {jobs.length === 0 ? (
                <p className={styles.gap}>
                  No job on your profile yet. <Link href="/profile">Add one</Link>
                </p>
              ) : null}
              {jobs.map((job) => (
                <div key={job.key} className={styles.job}>
                  <h3>
                    {job.title}
                    <small>
                      {job.company}
                      {job.dates ? ` · ${job.dates}` : ''}
                    </small>
                  </h3>
                  {job.lines.length === 0 ? (
                    <p className={styles.gap}>
                      Nothing said about this job yet. <Link href="/profile">Add what you did</Link>
                    </p>
                  ) : (
                    <>
                      <Editor
                        label={`What you did at ${job.company}`}
                        hideLabel
                        value={job.text}
                        max={JOB_MAX}
                        rows={Math.min(10, 2 + job.lines.length * 2)}
                        onChange={(text) =>
                          change({ jobTexts: { ...choices.jobTexts, [job.key]: text } })
                        }
                      />
                      {job.lines.length < 2 ? (
                        <p className={styles.gap}>
                          One line is thin. <Link href="/profile">Add another result</Link>
                        </p>
                      ) : null}
                      <Use
                        id={`job:${job.key}`}
                        what={`text for ${job.company}`}
                        text={job.text}
                        isDone={isDone(`job:${job.key}`)}
                        onTick={tick}
                      />
                    </>
                  )}
                </div>
              ))}
            </>
          ) : null}
          {step === 'skills' ? (
            <Skills
              plan={plain.skills}
              jobs={demand.jobs}
              isDone={isDone('skills')}
              onTick={tick}
            />
          ) : null}
          {step === 'finish' ? (
            <>
              <p className={phone.wide}>Small things on LinkedIn itself. Tick each one off.</p>
              <ul className={styles.checks}>
                {checks.map((check) => (
                  <li key={check.id} data-done={isDone(check.id) || undefined}>
                    <label>
                      <input
                        type="checkbox"
                        checked={isDone(check.id)}
                        onChange={(event) => tick(check.id, event.target.checked)}
                      />
                      <span>
                        <b>{check.title}</b>
                        <span className={phone.wide}>{check.tip}</span>
                      </span>
                    </label>
                    {check.copy ? (
                      <CopyButton what={check.title} text={check.copy} isSmall />
                    ) : null}
                    {check.href ? <Link href={check.href}>{check.go}</Link> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {next ? (
            <Button variant="ghost" className={styles.next} onClick={() => open(next)}>
              Next: {STEP_LABEL[next]}
              <Icon name="next" size="sm" />
            </Button>
          ) : null}
        </section>
      </div>
      {facts.isWriterOn ? (
        <div className={phone.foot}>
          <ActionBar isPhoneOnly note={isEdited ? 'Replaces your edits here' : undefined}>
            <Button
              variant={written ? 'outline' : 'primary'}
              busy={isWriting}
              disabled={isUsedUp || makeover.runsLeft === 0}
              onClick={write}
            >
              <Icon name="edit" size="sm" />
              {isWriting ? 'Writing' : written ? 'Write again' : 'Write with AI'}
            </Button>
          </ActionBar>
        </div>
      ) : null}
    </Stack>
  );
}

const sayWho = (isAi: boolean, isOld: boolean) =>
  !isAi ? (
    'Your own facts, put in order.'
  ) : isOld ? (
    'Written before you changed your profile. Write it again to take that in.'
  ) : (
    <>
      Written by AI from your profile.
      <span className={phone.wide}> What your profile does not say was left out.</span>
    </>
  );

/** Choices are saved shortly after the last change, and before the AI is asked. */
function useSaving(choices: Choices) {
  const [failed, setFailed] = useState<string | null>(null);
  const saved = useRef(choices);
  const newest = useRef(choices);
  async function save() {
    const sending = newest.current;
    if (saved.current === sending) return;
    const result = await saveLinkedInAction(sending).catch(() => ({
      ok: false as const,
      error: 'Not saved. Check your connection.',
    }));
    if (result.ok) saved.current = sending;
    setFailed(result.ok ? null : result.error);
  }
  useEffect(() => {
    newest.current = choices;
    const timer = setTimeout(() => void save(), SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [choices]);
  // Leaving within that moment does not lose the last tick.
  useEffect(() => () => void save(), []);
  return { failed, save };
}

// --- the profile as others will see it ------------------------------------------------

function Preview({
  source,
  step,
  headline,
  about,
  jobs,
  skills,
  isWriting,
  onOpen,
}: {
  source: ResumeSource;
  step: Step;
  headline: string;
  about: string;
  jobs: { key: string; title: string; company: string; dates: string | null; text: string }[];
  skills: string[];
  isWriting: boolean;
  onOpen: (step: Step) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  // The part in hand is brought into view inside the profile; the window stays where it is.
  useEffect(() => {
    const part = page.current?.querySelector<HTMLElement>(`[data-part="${step}"]`);
    if (!page.current || !part) return;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    page.current.scrollTo({
      top: Math.max(0, part.offsetTop - 24),
      behavior: isStill ? 'auto' : 'smooth',
    });
  }, [step]);
  const isCut = about.length > ABOUT_OPENING;
  const cutAt = isCut ? about.lastIndexOf(' ', ABOUT_OPENING) : about.length;
  return (
    <div
      ref={page}
      className={styles.preview}
      data-page-first
      role="region"
      aria-label="Preview of your profile"
      aria-busy={isWriting}
      data-testid="linkedin-preview"
      data-step={step}
      // A shortcut for the pointer: every part can be opened from the steps above too.
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('button')) return;
        const part = target.closest('[data-part]')?.getAttribute('data-part');
        const to = STEPS.find((each) => each === part);
        if (to) onOpen(to);
      }}
    >
      <div className={styles.person} data-part="headline">
        <div className={styles.cover} />
        <Avatar name={source.fullName} size="xl" />
        <div>
          <h3>{source.fullName}</h3>
          <p key={headline} className={styles.headline}>
            {headline || 'Your headline'}
          </p>
          {source.location ? <p className={styles.quiet}>{source.location}</p> : null}
        </div>
      </div>
      <div className={styles.block} data-part="about">
        <h3>About</h3>
        <p className={styles.about}>
          {about.slice(0, cutAt)}
          {isCut ? (
            <>
              {isOpen ? (
                <>
                  <span className={styles.cut}>The rest shows after “see more”</span>
                  <span className={styles.rest}>{about.slice(cutAt).trimStart()}</span>
                </>
              ) : (
                '… '
              )}
              <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
                {isOpen ? 'see less' : 'see more'}
              </button>
            </>
          ) : null}
        </p>
      </div>
      <div className={styles.block} data-part="jobs">
        <h3>Experience</h3>
        {jobs.length === 0 ? <p className={styles.quiet}>Your jobs stand here.</p> : null}
        <ul>
          {jobs.map((job) => (
            <li key={job.key}>
              <b>{job.title}</b>
              <span>
                {job.company}
                {job.dates ? ` · ${job.dates}` : ''}
              </span>
              {job.text ? <p>{job.text}</p> : null}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.block} data-part="skills">
        <h3>Skills</h3>
        {skills.length === 0 ? <p className={styles.quiet}>Your skills stand here.</p> : null}
        <ul className={styles.chips}>
          {skills.slice(0, 12).map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// --- parts of the panel ---------------------------------------------------------------

function Reasons({ reasons }: { reasons: Reason[] }) {
  return (
    <ul className={styles.reasons}>
      {reasons.map(({ isGood, text }) => (
        <li key={text} data-good={isGood || undefined}>
          <Icon name={isGood ? 'check' : 'dash'} size="sm" />
          <span>
            {isGood ? null : <span className="visually-hidden">Missing: </span>}
            {text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Editor({
  label,
  hideLabel,
  value,
  max,
  rows,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  value: string;
  max: number;
  rows: number;
  onChange: (text: string) => void;
}) {
  return (
    <div className={styles.editor}>
      <TextAreaField
        name="text"
        label={label}
        hideLabel={hideLabel}
        value={value}
        rows={rows}
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className={styles.count} data-near={value.length > max * 0.95 || undefined}>
        {value.length} of {max}
      </span>
    </div>
  );
}

function CopyButton({
  what,
  text,
  isMain,
  isSmall,
  onCopied,
}: {
  what: string;
  text: string;
  isMain?: boolean;
  isSmall?: boolean;
  onCopied?: () => void;
}) {
  const toast = useToast();
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);
  return (
    <Button
      size={isSmall ? 'sm' : 'md'}
      variant={isMain ? 'primary' : 'outline'}
      aria-label={`Copy ${what}`}
      disabled={!text.trim()}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setIsCopied(true);
          onCopied?.();
        } catch {
          toast('Your browser did not allow copying. Select the text instead.');
        }
      }}
    >
      <Icon name={isCopied ? 'check' : 'copy'} size="sm" />
      {isCopied ? 'Copied' : 'Copy'}
    </Button>
  );
}

/** Copy it, paste it there, tick it here. */
function Use({
  id,
  what,
  text,
  isMain,
  isDone,
  onTick,
}: {
  id: string;
  what: string;
  text: string;
  isMain?: boolean;
  isDone: boolean;
  onTick: (id: string, isOn: boolean) => void;
}) {
  return (
    <div className={styles.use} data-done={isDone || undefined}>
      <CopyButton what={what} text={text} isMain={isMain && !isDone} />
      <label>
        <input
          type="checkbox"
          checked={isDone}
          onChange={(event) => onTick(id, event.target.checked)}
        />
        <span>
          It is on LinkedIn<span className="visually-hidden">: {what}</span>
        </span>
      </label>
    </div>
  );
}

/** What is there today beside what would be, each judged by the same rules. */
function Now({
  label,
  value,
  max,
  onChange,
  before,
  after,
  afterText,
}: {
  label: string;
  value: string;
  max: number;
  onChange: (text: string) => void;
  before: Reason[];
  after: Reason[];
  afterText: string;
}) {
  const [isOpen, setIsOpen] = useState(value !== '');
  if (!isOpen) {
    return (
      <Button variant="ghost" className={styles.next} onClick={() => setIsOpen(true)}>
        <Icon name="plus" size="sm" />
        Compare<span className={phone.wide}> with what is there now</span>
      </Button>
    );
  }
  return (
    <div className={styles.now}>
      <TextAreaField
        name="now"
        label={label}
        hint="Paste it here. It stays between you and this page."
        value={value}
        rows={3}
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
      />
      {value.trim() ? (
        <div className={styles.versus} data-testid="linkedin-versus">
          <div>
            <h4>Now</h4>
            <p>{value}</p>
            <Reasons reasons={before} />
          </div>
          <div>
            <h4>After</h4>
            <p>{afterText}</p>
            <Reasons reasons={after} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Skills({
  plan,
  jobs,
  isDone,
  onTick,
}: {
  plan: ReturnType<typeof skillPlan>;
  jobs: number;
  isDone: boolean;
  onTick: (id: string, isOn: boolean) => void;
}) {
  const own = [...plan.asked, ...plan.rest].map(({ name }) => name);
  const row = (name: string, count: number, isOwn: boolean): ReactNode => (
    <li key={name}>
      <span>{name}</span>
      {count > 0 ? (
        <>
          <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
            <rect width="100" height="6" />
            <rect width={(count / jobs) * 100} height="6" data-own={isOwn || undefined} />
          </svg>
          <small>
            {count} of {jobs} jobs
          </small>
        </>
      ) : null}
    </li>
  );
  if (own.length === 0 && plan.missing.length === 0) {
    return (
      <p className={styles.gap}>
        No skill on your profile yet. <Link href="/profile">Add your skills</Link>
      </p>
    );
  }
  return (
    <>
      <p>
        {jobs > 0
          ? `Counted in ${jobs} open ${jobs === 1 ? 'job' : 'jobs'} that ${jobs === 1 ? 'fits' : 'fit'} you.`
          : 'In the order your work shows them. Once jobs fit you, what they ask for comes first.'}
      </p>
      {plan.asked.length > 0 ? (
        <>
          <h3 className={styles.sub}>Put these first</h3>
          <ol className={styles.skills}>
            {plan.asked.map(({ name, count }) => row(name, count, true))}
          </ol>
        </>
      ) : null}
      {plan.rest.length > 0 ? (
        <>
          <h3 className={styles.sub}>{plan.asked.length > 0 ? 'Then these' : 'Your skills'}</h3>
          <p className={styles.quiet}>{plan.rest.map(({ name }) => name).join(', ')}</p>
        </>
      ) : null}
      {own.length > 0 ? (
        <Use
          id="skills"
          what="skills in this order"
          text={own.join('\n')}
          isDone={isDone}
          onTick={onTick}
        />
      ) : null}
      {plan.missing.length > 0 ? (
        <>
          <h3 className={styles.sub}>Asked for, and not on your profile</h3>
          <ul className={styles.skills}>
            {plan.missing.map(({ name, count }) => row(name, count, false))}
          </ul>
          <p className={styles.gap}>
            Add one only if you can do it. <Link href="/profile">Add it to your profile</Link>
          </p>
        </>
      ) : null}
    </>
  );
}

interface Check {
  id: string;
  title: string;
  tip: string;
  copy?: string;
  href?: string;
  go?: string;
}
function checksFor({ source, wanted, webResume, hasLink }: LinkedInFacts): Check[] {
  return [
    {
      id: 'quiet',
      title: 'Keep the edits quiet',
      tip: 'In the settings, under visibility, turn off sharing profile updates while you change things.',
    },
    {
      id: 'photo',
      title: 'A clear photo of your face',
      tip: 'Plain background, good light, only you in it.',
    },
    {
      id: 'link',
      title: 'A short address for your profile',
      tip: 'Your name instead of a row of digits. It is under public profile settings.',
    },
    ...(source.location
      ? [
          {
            id: 'city',
            title: `Location set to ${source.location}`,
            tip: 'Recruiters search by city.',
          },
        ]
      : []),
    ...(wanted.roles.length > 0
      ? [
          {
            id: 'open',
            title: 'Open to work, for recruiters only',
            tip: `Put in: ${wanted.roles.slice(0, 5).join(', ')}. Choose recruiters only if your employer should not see it.`,
          },
        ]
      : []),
    webResume
      ? {
          id: 'web',
          title: 'Your web resume in your contact info',
          tip: webResume.replace(/^https?:\/\//, ''),
          copy: webResume,
        }
      : {
          id: 'web',
          title: 'A web resume to link to',
          tip: 'One page of your own, to put in your contact info.',
          href: '/resume/web',
          go: 'Set it up',
        },
    ...(hasLink
      ? []
      : [
          {
            id: 'back',
            title: 'Your LinkedIn address on your resume',
            tip: 'So that whoever reads one finds the other.',
            href: '/resume#contact',
            go: 'Add it',
          },
        ]),
    {
      id: 'dates',
      title: 'Same titles and dates as your resume',
      tip: 'People compare the two.',
    },
  ];
}
