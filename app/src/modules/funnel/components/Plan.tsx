'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { saveFunnelGoalsAction } from '@/app/actions/funnel';
import { ButtonLink, Card, CardBody, CardHeader, SelectField } from '@/components/ui';
import { JobCard } from '@/components/job-card';
import { writeDay } from '@/lib/india-time';
import { ROLE_TYPE_LABEL, ROLE_TYPES, WEEKLY_GOAL, type RoleType } from '../rates';
import type { Reached } from '../reached';
import {
  currentStep,
  headline,
  paceOf,
  projected,
  STEP_LABEL,
  targetFor,
  type Counts,
  type Step,
} from '../targets';
import type { Week } from '../weeks';
import type { StepAction } from '../words';
import { Funnel } from './Funnel';
import styles from './funnel.module.css';
import { FunnelKey, SourceNote } from './parts';
import { WeeksChart } from './WeeksChart';

const AHEAD_MONTHS = 3;
const SAVE_AFTER_MS = 500;

const LIST_TITLE: Record<Step, string> = {
  applied: 'Newest applications',
  replied: 'Companies that replied',
  interview: 'Reached an interview',
  offer: 'Reached an offer',
};
const LIST_EMPTY: Record<Step, string> = {
  applied: 'What you send shows here.',
  replied: 'Replies show here as they come.',
  interview: 'An application shows here once a company wants to talk.',
  offer: 'Offers show here.',
};

export interface PlanProps {
  counts: Counts;
  roleType: RoleType;
  isRoleTypeKnown: boolean;
  weeklyGoal: number;
  weeks: Week[];
  actions: Record<Step, StepAction>;
  /** The newest few that reached each step. */
  lists: Record<Step, Reached[]>;
  unlinked: { interviews: number; offers: number };
  /** The logo of the company each application went to, by pitch, where there is one. */
  logos: Record<number, string>;
}

/** The funnel, large, beside the pace they set. Moving the pace moves the drawing. */
export function Plan(props: PlanProps) {
  const { counts, weeks, actions, lists, unlinked } = props;
  const [roleType, setRoleType] = useState(props.roleType);
  const [weekly, setWeekly] = useState(props.weeklyGoal);
  const [step, setStep] = useState<Step>(() => currentStep(counts));
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<number | null>(null);

  const target = useMemo(() => targetFor(roleType, counts), [roleType, counts]);
  const ahead = useMemo(
    () => projected(weekly, counts, target, AHEAD_MONTHS),
    [weekly, counts, target],
  );
  const pace = paceOf(weekly, counts, target);
  const isEmpty = counts.applied === 0;
  const part = (weekly - WEEKLY_GOAL.min) / (WEEKLY_GOAL.max - WEEKLY_GOAL.min);

  const save = async (goals: { roleType?: RoleType; weeklyGoal?: number }) => {
    try {
      const result = await saveFunnelGoalsAction(goals);
      setNote(
        result.ok ? { text: 'Saved', isError: false } : { text: result.error, isError: true },
      );
    } catch {
      setNote({ text: 'That was not saved. Check your connection and try again.', isError: true });
    }
  };
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    if (waiting.current === null) return;
    const weeklyGoal = waiting.current;
    waiting.current = null;
    void save({ weeklyGoal });
  };
  // Leaving the page within the half second still keeps the goal.
  const flushNow = useRef(flush);
  useEffect(() => {
    flushNow.current = flush;
  });
  useEffect(() => () => flushNow.current(), []);
  const changeWeekly = (value: number) => {
    setWeekly(value);
    setNote(null);
    waiting.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushNow.current(), SAVE_AFTER_MS);
  };

  const outside = unlinked.interviews + unlinked.offers;
  return (
    <div className={styles.plan}>
      <div className={styles.main}>
        <Card className={styles.planFunnel}>
          <div className={styles.planBody}>
            <h2 className={styles.headline} data-testid="funnel-headline">
              {headline(counts, target)}
            </h2>
            <Funnel
              counts={counts}
              target={target}
              ahead={ahead}
              actions={isEmpty ? null : actions}
              isLarge
              step={step}
              onStep={setStep}
            />
            {isEmpty ? (
              <ButtonLink href="/matches" variant="primary" className={styles.first}>
                See jobs that fit you
              </ButtonLink>
            ) : null}
            <FunnelKey target={target} ahead={`In ${AHEAD_MONTHS} months at your pace`} />
          </div>
        </Card>
        {isEmpty ? null : (
          <Card className={styles.planList} data-testid="funnel-list">
            <CardHeader
              title={LIST_TITLE[step]}
              actions={
                <ButtonLink href="/tracker" variant="ghost" size="sm">
                  All applications
                </ButtonLink>
              }
            />
            {lists[step].length === 0 ? (
              <CardBody className={styles.quiet}>{LIST_EMPTY[step]}</CardBody>
            ) : (
              <ul className={styles.list}>
                {lists[step].map((item) => (
                  <JobCard
                    key={item.pitchId}
                    look="row"
                    level={3}
                    company={item.companyName}
                    logo={props.logos[item.pitchId]}
                    title={<Link href={`/tracker/${item.pitchId}`}>{item.roleTitle}</Link>}
                    status={
                      <p className={styles.reached}>
                        {STEP_LABEL[item.steps.at(-1) as Step]}
                        <span>
                          {item.steps.length > 1 ? 'Sent ' : ''}
                          {writeDay(item.day)}
                        </span>
                      </p>
                    }
                  />
                ))}
              </ul>
            )}
            {counts[step] > lists[step].length && lists[step].length > 0 ? (
              <p className={styles.listFoot}>
                The newest {lists[step].length} of {counts[step].toLocaleString('en-IN')}.
              </p>
            ) : null}
          </Card>
        )}
        <Card className={styles.planSource}>
          <SourceNote target={target} />
        </Card>
      </div>
      <div className={styles.aside}>
        <Card className={styles.planPace}>
          <CardHeader title="Your pace" />
          <CardBody>
            <div className={styles.paceHead}>
              <label htmlFor="weekly-goal">Pitches a week</label>
              <output htmlFor="weekly-goal">{weekly}</output>
            </div>
            <div className={styles.slider}>
              <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                <rect className={styles.track} width="100" height="6" />
                <rect className={styles.bar} width={part * 100} height="6" />
              </svg>
              <input
                id="weekly-goal"
                type="range"
                min={WEEKLY_GOAL.min}
                max={WEEKLY_GOAL.max}
                value={weekly}
                aria-valuetext={`${weekly} a week. ${pace.interviews}, and ${pace.offer}.`}
                onChange={(event) => changeWeekly(Number(event.target.value))}
              />
            </div>
            <div className={styles.ends} aria-hidden="true">
              <span>{WEEKLY_GOAL.min}</span>
              <span>{WEEKLY_GOAL.max}</span>
            </div>
            <p className={styles.pace} data-testid="funnel-pace">
              {pace.interviews}, and {pace.offer}
            </p>
            <p className={styles.quiet}>{target.basis}. An average, not a promise.</p>
            <SelectField
              label="Role type"
              name="roleType"
              className={styles.role}
              value={roleType}
              hint={
                props.isRoleTypeKnown || roleType !== props.roleType
                  ? undefined
                  : 'We could not tell this from the roles you want. Choose the nearest one.'
              }
              onChange={(event) => {
                const next = event.target.value as RoleType;
                setRoleType(next);
                setNote(null);
                void save({ roleType: next });
              }}
            >
              {ROLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ROLE_TYPE_LABEL[type]}
                </option>
              ))}
            </SelectField>
            <p
              className={styles.saved}
              role="status"
              data-error={note?.isError || undefined}
              data-testid="funnel-saved"
            >
              {note?.text}
            </p>
          </CardBody>
        </Card>
        <Card className={styles.planWeeks}>
          <CardHeader title="Your last 8 weeks" />
          <CardBody>
            <WeeksChart weeks={weeks} goal={weekly} />
          </CardBody>
        </Card>
        {outside > 0 ? (
          <Card className={styles.planOutside}>
            <CardBody className={styles.quiet}>
              {outside === 1
                ? 'One interview or offer you added belongs to no application here, so the funnel leaves it out.'
                : `${outside} interviews or offers you added belong to no application here, so the funnel leaves them out.`}{' '}
              <Link href="/offers">See them</Link>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
