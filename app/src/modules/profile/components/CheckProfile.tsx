'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { saveCheckProgressAction, saveProfileAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  CompanyMark,
  Dialog,
  Drawer,
  Icon,
  PageHeader,
  Segmented,
  useToast,
} from '@/components/ui';
import {
  TOP_FACTS,
  isNeeded,
  uncheckedIn,
  type CheckAnswers,
  type Reading,
  type TopFact,
} from '../checks';
import { LIMITS, type CheckProgress, type ProfileInput } from '../types';
import { CheckStep } from './CheckStep';
import { EntryDrawer } from './EntryDrawer';
import { AboutFields, SkillFields } from './ProfileFields';
import { ResumeText } from './ResumeText';
import { FIELD, period, when } from './review';
import { SetupStep } from './SetupStep';
import { closestLine, linesWith, listSteps, type Step } from './steps';
import { goToField, useProfileDraft } from './use-profile-draft';
import styles from './check.module.css';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const ABOUT_FIELDS: string[] = [FIELD.name, FIELD.headline, FIELD.location, FIELD.summary];
const KEEP_AFTER_MS = 300;

const refsOf = (entry: { ref: string | null; highlights?: { ref: string | null }[] }) =>
  [entry.ref, ...(entry.highlights ?? []).map((line) => line.ref)].filter((ref) => ref !== null);

/** What is still to be looked at, as it is now and not as it was at the start. */
function toLookAt(left: number, all: number, isAfterFound: boolean): string {
  if (left < all) return `${left} of ${all} ${left === 1 ? 'is' : 'are'} still to be looked at.`;
  if (!isAfterFound) return all === 1 ? 'Look at it.' : 'Look at each one.';
  return all === 1
    ? 'Look first at the one we could not find.'
    : `Look first at the ${all} we could not find.`;
}

/**
 * What was read from a resume, beside the resume itself. Only the lines that were not found in it
 * are asked about, one at a time; the rest is a summary that opens to be changed. The server
 * keeps the answers, and saves no line that has none.
 */
export function CheckProfile({
  read,
  progress,
  text,
  file,
  resumeFileId,
  isSetup,
}: {
  read: Reading;
  /** How far they got the last time. */
  progress: CheckProgress | null;
  /** The resume's own words. */
  text: string | null;
  /** Where the file they gave can be opened, when it was a file. */
  file: { href: string; name: string } | null;
  resumeFileId: number;
  isSetup: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const draft = useProfileDraft(progress?.input ?? read.input, read.sources);
  const [answers, setAnswers] = useState<CheckAnswers>(progress?.answers ?? {});
  /** The step that was gone to. Null: the first that is still open. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [entry, setEntry] = useState<string | null>(null);
  const [editing, setEditing] = useState({ about: false, skills: false });
  const [active, setActive] = useState<string[]>([]);
  const [isLeaving, setLeaving] = useState(false);
  const [isResumeShown, setResumeShown] = useState(false);
  /** On a phone one of the two is on the screen. Each is come back to where it was left. */
  const [side, setSide] = useState<'read' | 'resume'>('read');
  const leftAt = useRef({ read: 0, resume: 0 });
  const [error, setError] = useState<string | null>(null);
  /** They wanted to confirm with lines left: how often, so that each time is said anew. */
  const [asked, setAsked] = useState(0);
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);

  const input = draft.build();
  const unchecked = new Set(uncheckedIn(input, read, answers));
  const steps = listSteps(draft, read);
  const isOpen = (step: Step) => step.refs.some((ref) => unchecked.has(ref));
  const open = steps.filter(isOpen);
  const step = steps.find((each) => each.key === chosen) ?? open[0] ?? null;
  const at = step ? steps.indexOf(step) : -1;
  const isOut = (ref: string | null) => ref !== null && answers[ref] === 'out';
  /** Settled, and in the profile. What is still asked is not shown twice. */
  const isIn = ({ ref }: { ref: string | null }) => !isOut(ref) && !(ref && unchecked.has(ref));

  useKeptProgress(resumeFileId, { answers, input });

  // ---- the resume beside it ----
  const lines = useMemo(() => (text ?? '').split('\n'), [text]);
  const near = step && isOpen(step) ? closestLine(lines, step.said) : null;
  const found = linesWith(
    lines,
    active.flatMap((ref) => read.sources[ref] ?? []),
  );
  const paper = <ResumeText lines={lines} found={found} near={active.length > 0 ? null : near} />;
  /** Its lines are marked on the resume while it is looked at. */
  const look = (refs: string[]) => ({
    onPointerEnter: () => setActive(refs),
    onPointerLeave: () => setActive([]),
    onFocus: () => setActive(refs),
    onBlur: () => setActive([]),
  });

  function turnTo(next: 'read' | 'resume') {
    leftAt.current[side] = window.scrollY;
    flushSync(() => setSide(next));
    window.scrollTo({ top: leftAt.current[next], behavior: 'instant' });
  }

  // ---- the steps ----
  function show(key: string | null) {
    flushSync(() => {
      setChosen(key);
      setSide('read');
    });
    const heading = title.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const top = heading.getBoundingClientRect().top;
    if (top < 80 || top > window.innerHeight * 0.6) heading.scrollIntoView({ block: 'center' });
  }

  function answer(given: CheckAnswers) {
    setError(null);
    setAsked(0);
    const next = { ...answers, ...given };
    for (const name of TOP_FACTS) {
      // A fact at the top has one place to stand, so leaving it out empties it.
      if (given[name] === 'out') draft.patchAbout({ [name]: '' });
      if (given[name] === 'right' && !draft.about[name].trim())
        draft.patchAbout({ [name]: read.input[name] ?? '' });
    }
    setAnswers(next);
    const left = new Set(uncheckedIn(input, read, next));
    const isLeft = (each: Step) => each.refs.some((ref) => left.has(ref));
    const following = steps.slice(at + 1).find(isLeft) ?? steps.find(isLeft);
    show(following?.key ?? null);
  }

  function rewrite(words: string) {
    if (!step) return;
    const [ref] = step.refs;
    if (!ref) return;
    if (!words) {
      answer({ [ref]: 'out' });
      return;
    }
    if (step.kind === 'fact') draft.patchAbout({ [ref as TopFact]: words });
    else {
      const job = draft.jobs.find((each) => each.uid === step.entry);
      const line = job?.highlights.find((each) => each.ref === ref);
      if (job && line) draft.patchLine(job.uid, line.uid, words);
    }
    answer({ [ref]: 'right' });
  }

  /** The step that asks about this job or school, if one does. */
  const stepOf = (uid: string) =>
    steps.find((each) => each.entry === uid && (each.kind === 'job' || each.kind === 'school'));

  // ---- confirming ----
  function goTo({ entry: uid, target }: { entry?: string; target: string }) {
    flushSync(() => setSide('read'));
    if (uid) flushSync(() => setEntry(uid));
    else if (ABOUT_FIELDS.includes(target))
      flushSync(() => setEditing({ ...editing, about: true }));
    else if (target === FIELD.skill) flushSync(() => setEditing({ ...editing, skills: true }));
    goToField(target);
  }

  function confirm(isRestLeftOut: boolean) {
    setError(null);
    const trouble = draft.findTrouble();
    if (open[0] && !isRestLeftOut) {
      setAsked(asked + 1);
      show(open[0].key);
      return;
    }
    if (trouble) {
      flushSync(() => setLeaving(false));
      goTo(trouble);
      return;
    }
    start(async () => {
      const result = await reach(() =>
        saveProfileAction(draft.build(true), resumeFileId, { answers, isRestLeftOut }),
      );
      setLeaving(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast('Profile confirmed.');
      router.push(result.next);
      router.refresh();
    });
  }

  const jobs = draft.jobs.filter(isIn);
  const schools = draft.schools.filter(isIn);
  const skills = draft.skills.filter(isIn);
  const topFact = (name: TopFact) => (unchecked.has(name) ? '' : draft.about[name].trim());
  const missing = draft
    .listMissing()
    // What was left out on purpose is not asked for again.
    .filter(({ key, entry: uid }) => {
      const job = draft.jobs.find((each) => each.uid === uid);
      return !isOut(key) && !isOut(job?.ref ?? null);
    });
  // Inside a drawer nothing is asked again.
  const quiet = { ...draft, isUnsure: () => false, agreed: new Set(Object.keys(read.sources)) };
  const leftOut = steps.filter((each) => each.refs.every(isOut)).length;
  /** Lines that stand in the resume word for word. They are confirmed together, by the one button. */
  const foundCount = Object.values(read.sources).filter((source) => source !== null).length;
  const canLeaveRest = open.length > 0 && !open.some(({ refs }) => refs.some(isNeeded));

  return (
    <>
      <div className={styles.page} data-paper={text ? '' : undefined} data-side={side}>
        <div className={styles.top}>
          {isSetup ? <SetupStep step="resume" part={0.75} /> : null}
          <PageHeader
            title="Check your profile"
            subtitle={
              steps.length === 0
                ? 'We found every line in your resume. Look it over, then confirm.'
                : open.length === 0
                  ? 'You have looked at every line we could not find. Confirm when all of it is right.'
                  : [
                      foundCount > 0
                        ? `We found ${plural(foundCount, 'detail')} in your resume: one press at the end confirms ${foundCount === 1 ? 'it' : 'them'}.`
                        : 'We could not find these lines in your resume.',
                      toLookAt(open.length, steps.length, foundCount > 0),
                    ].join(' ')
            }
          />
        </div>

        {text ? (
          <div className={styles.switch}>
            <Segmented
              label="What to look at"
              isBlock
              options={[
                { value: 'read', label: 'What we read' },
                { value: 'resume', label: 'Your resume' },
              ]}
              current={side}
              onChange={turnTo}
            />
          </div>
        ) : null}

        {text ? (
          <section className={styles.paper} aria-label="Your resume">
            <div className={styles.paperTop}>
              <h2>Your resume, as you gave it</h2>
              {file ? <a href={file.href}>{file.name}</a> : null}
            </div>
            {paper}
          </section>
        ) : null}

        <div className={styles.facts}>
          {step ? (
            <CheckStep
              // Each line starts closed, also when the same one is come back to.
              key={step.key}
              step={step}
              at={at + 1}
              count={steps.length}
              isOpen={isOpen(step)}
              answers={answers}
              skills={draft.skills}
              near={near === null ? null : (lines[near]?.replace(/^[\s•*-]+/, '').trim() ?? null)}
              title={title}
              asked={isOpen(step) ? asked : 0}
              left={open.length}
              onMove={(by) => {
                setAsked(0);
                show(steps[at + by]?.key ?? null);
              }}
              onAnswer={answer}
              onRewrite={rewrite}
              onEdit={() => setEntry(step.entry ?? null)}
              onShowResume={text ? () => setResumeShown(true) : null}
            />
          ) : steps.length > 0 ? (
            <div className={styles.done} data-testid="profile-checked">
              <Icon name="check" />
              <div>
                <h2 ref={title} tabIndex={-1}>
                  Every line is checked
                </h2>
                <p>
                  {leftOut > 0
                    ? `${plural(leftOut, 'line')} left out. Nothing else is waiting for you.`
                    : 'Nothing else is waiting for you.'}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => show(steps[0]?.key ?? null)}>
                Look again
              </Button>
            </div>
          ) : null}

          <Card className={styles.summary} role="region" aria-label="Your profile so far">
            <Part
              title="About you"
              action={
                <EditToggle
                  what="about you"
                  isOpen={editing.about}
                  onPress={() => setEditing({ ...editing, about: !editing.about })}
                />
              }
            >
              {editing.about ? (
                <AboutFields draft={quiet} />
              ) : (
                <div className={styles.says} {...look([...TOP_FACTS])}>
                  <h4>{topFact('fullName') || 'Your name'}</h4>
                  {topFact('headline') ? <p>{topFact('headline')}</p> : null}
                  {topFact('location') ? (
                    <p className={styles.meta}>{topFact('location')}</p>
                  ) : null}
                  {topFact('summary') ? <p>{topFact('summary')}</p> : null}
                </div>
              )}
            </Part>

            <Part
              title="Experience"
              count={jobs.length}
              action={
                draft.jobs.length < LIMITS.experience ? (
                  <Button
                    id={FIELD.addJob}
                    size="sm"
                    variant="ghost"
                    aria-label="Add a job"
                    onClick={() => setEntry(draft.addJob())}
                  >
                    <Icon name="plus" size="sm" />
                    Add
                  </Button>
                ) : null
              }
            >
              {jobs.map((job) => {
                const kept = job.highlights.filter(isIn);
                return (
                  <Entry
                    key={job.uid}
                    what={`job ${draft.jobs.indexOf(job) + 1}`}
                    mark={job.company || job.title || '?'}
                    title={job.title || 'No job title yet'}
                    subtitle={job.company || 'No company yet'}
                    meta={[
                      period(
                        when(Number(job.startYear) || null, Number(job.startMonth) || null),
                        when(Number(job.endYear) || null, Number(job.endMonth) || null),
                        job.isCurrent,
                      ),
                      job.location,
                    ]}
                    look={look(refsOf(job))}
                    onEdit={() => setEntry(job.uid)}
                  >
                    {kept.length > 0 ? (
                      <ul className={styles.lines} aria-label="What you did there">
                        {kept.map((line) => (
                          <li key={line.uid} {...look(line.ref ? [line.ref] : refsOf(job))}>
                            {line.text}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </Entry>
                );
              })}
            </Part>

            <Part
              title="Education"
              count={schools.length}
              action={
                draft.schools.length < LIMITS.education ? (
                  <Button
                    id={FIELD.addEducation}
                    size="sm"
                    variant="ghost"
                    aria-label="Add education"
                    onClick={() => setEntry(draft.addSchool())}
                  >
                    <Icon name="plus" size="sm" />
                    Add
                  </Button>
                ) : null
              }
            >
              {schools.map((school) => (
                <Entry
                  key={school.uid}
                  what={`education ${draft.schools.indexOf(school) + 1}`}
                  mark={school.institution || '?'}
                  title={school.institution || 'No school or college yet'}
                  subtitle={[school.degree, school.fieldOfStudy].filter(Boolean).join(', ')}
                  meta={[period(school.startYear || null, school.endYear || null, false)]}
                  look={look(refsOf(school))}
                  onEdit={() => setEntry(school.uid)}
                />
              ))}
            </Part>

            <Part
              title="Skills"
              count={skills.length}
              action={
                <EditToggle
                  what="skills"
                  isOpen={editing.skills}
                  onPress={() => {
                    if (editing.skills) draft.addTypedSkill();
                    setEditing({ ...editing, skills: !editing.skills });
                  }}
                />
              }
            >
              {editing.skills ? (
                <SkillFields draft={{ ...quiet, skills, sources: {} }} />
              ) : skills.length > 0 ? (
                <ul
                  className={styles.skills}
                  aria-label="Skills"
                  {...look(draft.skills.flatMap(refsOf))}
                >
                  {skills.map((skill) => (
                    <li key={skill.uid}>{skill.name}</li>
                  ))}
                </ul>
              ) : null}
            </Part>

            {missing.length > 0 ? (
              <Part title="Worth adding">
                <ul className={styles.missing}>
                  {missing.map((each) => (
                    <li key={each.key}>
                      {each.text}
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Add: ${each.text}`}
                        onClick={() => goTo(each)}
                      >
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              </Part>
            ) : null}
          </Card>

          <ActionBar
            note={
              error ? (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              ) : open.length > 0 ? (
                <div className={styles.left}>
                  {plural(open.length, 'line')} left to check
                  {canLeaveRest ? (
                    <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
                      {open.length === 1
                        ? 'Leave out the one I did not check'
                        : `Leave out the ${open.length} I did not check`}
                    </Button>
                  ) : null}
                </div>
              ) : (
                'You can change any of it later.'
              )
            }
          >
            <Button
              variant={open.length > 0 ? 'outline' : 'primary'}
              busy={pending}
              onClick={() => confirm(false)}
            >
              {pending ? 'Confirming' : 'Confirm profile'}
            </Button>
          </ActionBar>
        </div>
      </div>

      <Dialog
        title={
          open.length === 1 ? 'Leave out one line?' : `Leave out ${plural(open.length, 'line')}?`
        }
        isOpen={isLeaving}
        isLocked={pending}
        onClose={() => setLeaving(false)}
        actions={
          <>
            <Button variant="primary" busy={pending} onClick={() => confirm(true)}>
              Leave out and confirm
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setLeaving(false)}>
              Keep checking
            </Button>
          </>
        }
      >
        <p>These will not be in your profile. You can add them later.</p>
        <ul className={styles.leaving}>
          {open.map((each) => (
            <li key={each.key}>
              {each.said}
              {each.under ? <span> and its {plural(each.under, 'line')}</span> : null}
            </li>
          ))}
        </ul>
      </Dialog>
      <Drawer title="Your resume" isOpen={isResumeShown} onClose={() => setResumeShown(false)}>
        {paper}
      </Drawer>
      <EntryDrawer
        draft={quiet}
        entry={entry}
        onClose={() => setEntry(null)}
        onDone={(uid) => {
          const asked = stepOf(uid);
          if (asked && isOpen(asked)) answer({ [asked.key]: 'right' });
        }}
        onRemove={(uid) => {
          const asked = stepOf(uid);
          if (asked) answer({ [asked.key]: 'out' });
          return Boolean(asked);
        }}
      />
    </>
  );
}

/**
 * Sends what was answered and typed soon after it changes, one at a time and always the newest,
 * so that somebody can leave halfway and come back. Confirming does not depend on it.
 */
function useKeptProgress(
  resumeFileId: number,
  progress: { answers: CheckAnswers; input: ProfileInput },
) {
  const now = JSON.stringify(progress);
  const kept = useRef(now);
  const wanted = useRef(now);
  const isSending = useRef(false);
  const send = useRef(() => {});
  useEffect(() => {
    send.current = () => {
      if (isSending.current || wanted.current === kept.current) return;
      const sent = wanted.current;
      isSending.current = true;
      void reach(() => saveCheckProgressAction(resumeFileId, JSON.parse(sent))).then((result) => {
        isSending.current = false;
        // Not kept: it goes with the next change.
        if (!result.ok) return;
        kept.current = sent;
        send.current();
      });
    };
  }, [resumeFileId]);
  useEffect(() => {
    wanted.current = now;
    const timer = setTimeout(() => send.current(), KEEP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [now]);
  useEffect(() => () => send.current(), []);
  // Closing the page waits for nothing, so the browser is given what is not kept yet.
  useEffect(() => {
    const leave = () => {
      if (wanted.current === kept.current) return;
      navigator.sendBeacon(`/api/profile/resume/${resumeFileId}/check`, wanted.current);
    };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, [resumeFileId]);
}

function Part({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={styles.part}>
      <div className={styles.partTop}>
        <h3>
          {title}
          {count ? <span> {count}</span> : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function EditToggle({
  what,
  isOpen,
  onPress,
}: {
  what: string;
  isOpen: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-expanded={isOpen}
      aria-label={isOpen ? `Close ${what}` : `Edit ${what}`}
      onClick={onPress}
    >
      <Icon name={isOpen ? 'check' : 'edit'} size="sm" />
      {isOpen ? 'Close' : 'Edit'}
    </Button>
  );
}

/** One job or school as it was read. */
function Entry({
  what,
  mark,
  title,
  subtitle,
  meta,
  look,
  onEdit,
  children,
}: {
  /** "job 1": names the group and its button. */
  what: string;
  mark: string;
  title: string;
  subtitle: string;
  meta: (string | null)[];
  look: object;
  onEdit: () => void;
  children?: ReactNode;
}) {
  const facts = meta.filter(Boolean).join(' · ');
  return (
    <fieldset
      className={styles.entry}
      aria-label={what.charAt(0).toUpperCase() + what.slice(1)}
      {...look}
    >
      <CompanyMark name={mark} />
      <div className={styles.says}>
        <h4>{title}</h4>
        {subtitle ? <p>{subtitle}</p> : null}
        {facts ? <p className={styles.meta}>{facts}</p> : null}
        {children}
      </div>
      <Button size="sm" variant="ghost" aria-label={`Edit ${what}`} onClick={onEdit}>
        <Icon name="edit" size="sm" />
        Edit
      </Button>
    </fieldset>
  );
}
