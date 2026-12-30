'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveFunnelGoalsAction } from '@/app/actions/funnel';
import { reach } from '@/components/forms';
import { Art, ButtonLink, Card, CardHeader, Icon, SelectField } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { JobCard } from '@/components/job-card';
import { writeDay } from '@/lib/india-time';
import { ROLE_TYPE_LABEL, ROLE_TYPES, WEEKLY_GOAL, type RoleType } from '../rates';
import type { Reached } from '../reached';
import {
  currentStep,
  paceLabels,
  paceOf,
  projected,
  STEP_LABEL,
  targetFor,
  weekHeadline,
  type Counts,
  type Step,
} from '../targets';
import type { StreakWeek } from '../weeks';
import type { StepAction } from '../words';
import { Funnel } from './Funnel';
import { GoalSlider } from './GoalSlider';
import { FunnelKey } from './parts';
import styles from './plan.module.css';
import { StreakCalendar } from './StreakCalendar';

const AHEAD_MONTHS = 3;
const SAVE_AFTER_MS = 500;

const LIST_TITLE: Record<Step, string> = {
  applied: 'Newest applications',
  replied: 'Heard back',
  interview: 'Reached an interview',
  offer: 'Reached an offer',
};
const LIST_EMPTY: Record<Step, string> = {
  applied: 'What you send shows here.',
  replied: 'Any answer from a company shows here.',
  interview: 'An application shows here once a company wants to talk.',
  offer: 'Offers show here.',
};

export interface PlanProps {
  counts: Counts;
  roleType: RoleType;
  isRoleTypeKnown: boolean;
  weeklyGoal: number;
  /** This week first, back to the first with something sent. */
  calendar: StreakWeek[];
  streak: number;
  /** YYYY-MM-DD, in India. */
  today: string;
  actions: Record<Step, StepAction>;
  /** The newest few that reached each step. */
  lists: Record<Step, Reached[]>;
  unlinked: { interviews: number; offers: number };
  /** What the stage of an application that heard back is called, where it is not that. */
  stageNames: Record<number, string>;
  /** The one thing to do now: a pitch to finish, or the best job with none yet. */
  next: ReactNode;
  /** The logo of the company each application went to, by pitch, where there is one. */
  logos: Record<number, string>;
}

/**
 * This week first: what is sent, what is left and the one job to do it with. Where the pace
 * leads is an average over months and says nothing about today, so it waits behind a press.
 */
export function Plan(props: PlanProps) {
  const { counts, actions, lists, unlinked } = props;
  const [roleType, setRoleType] = useState(props.roleType);
  const [weekly, setWeekly] = useState(props.weeklyGoal);
  const [step, setStep] = useState<Step>(() => currentStep(counts));
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(props.weeklyGoal);
  const waiting = useRef<number | null>(null);

  const sentThisWeek = props.calendar[0]?.count ?? 0;
  const target = useMemo(() => targetFor(roleType, counts), [roleType, counts]);
  const ahead = useMemo(
    () => projected(weekly, counts, target, AHEAD_MONTHS),
    [weekly, counts, target],
  );
  const pace = paceOf(weekly, counts, target);
  const more = Math.min(WEEKLY_GOAL.max, weekly + 2);
  const quicker = more > weekly ? paceOf(more, counts, target) : null;

  const save = async (goals: { roleType?: RoleType; weeklyGoal?: number }) => {
    const result = await reach(() => saveFunnelGoalsAction(goals));
    setNote(result.ok ? { text: 'Saved', isError: false } : { text: result.error, isError: true });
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
  const changeWeekly = (to: number | ((from: number) => number)) => {
    // A drag sends steps faster than the page is drawn: each one adds to the last.
    const wanted = typeof to === 'number' ? to : to(latest.current);
    const value = Math.min(WEEKLY_GOAL.max, Math.max(WEEKLY_GOAL.min, wanted));
    if (value === latest.current) return;
    latest.current = value;
    setWeekly(value);
    setNote(null);
    waiting.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushNow.current(), SAVE_AFTER_MS);
  };

  // The word its own page uses: a team that shortlisted them did more than answer.
  const nameOf = (item: Reached) => {
    const last = item.steps.at(-1) as Step;
    return (last === 'replied' && props.stageNames[item.pitchId]) || STEP_LABEL[last];
  };
  const outside = unlinked.interviews + unlinked.offers;
  const list = lists[step];
  return (
    <>
      <Card className={styles.hero} data-edge>
        <div className={styles.head}>
          <div className={styles.say}>
            <p className={`${styles.week} ${phone.wide}`}>This week</p>
            <h2 data-testid="funnel-headline">{weekHeadline(sentThisWeek, weekly)}</h2>
          </div>
          <div>
            <GoalSlider value={weekly} onChange={changeWeekly} />
            <p
              className={styles.saved}
              role="status"
              data-error={note?.isError || undefined}
              data-testid="funnel-saved"
            >
              {note?.text}
            </p>
          </div>
        </div>
        {props.next}
      </Card>
      <Card data-edge>
        <details className={styles.forecast} data-testid="funnel-forecast">
          <summary>
            <span>
              <b>Where this pace leads</b>
              <span className={phone.wide}> Interviews and an offer, going by averages</span>
            </span>
            <Icon name="down" size="sm" />
          </summary>
          <div className={styles.inside}>
            <p className={styles.pace} data-testid="funnel-pace">
              {pace.interviews}, and {pace.offer}
            </p>
            {quicker ? (
              <p className={styles.quicker} data-testid="funnel-quicker">
                <Icon name="send" size="sm" />
                <span>
                  Send {more - weekly} more a week:{' '}
                  {quicker.interviews === pace.interviews
                    ? quicker.offer
                    : `${quicker.interviews.toLowerCase()}, and ${quicker.offer}`}
                </span>
              </p>
            ) : null}
            <Funnel
              counts={counts}
              target={target}
              ahead={ahead}
              actions={actions}
              outside={unlinked}
              step={step}
              onStep={setStep}
              handles={{
                labels: paceLabels(weekly, counts, target),
                onDrag: (by) => changeWeekly((value) => value + by),
              }}
            />
            <div className={styles.under}>
              <FunnelKey target={target} ahead={`In ${AHEAD_MONTHS} months at your pace`} />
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
            </div>
          </div>
        </details>
      </Card>
      <div className={styles.two}>
        <Card className={styles.calendar} data-edge>
          <StreakCalendar
            weeks={props.calendar}
            goal={weekly}
            today={props.today}
            streak={props.streak}
          />
        </Card>
        <Card className={styles.reachedCard} data-edge data-testid="funnel-list">
          <CardHeader
            title={LIST_TITLE[step]}
            actions={
              counts[step] > list.length ? (
                <ButtonLink href="/tracker" variant="ghost" size="sm">
                  All {counts[step].toLocaleString('en-IN')}
                </ButtonLink>
              ) : undefined
            }
          />
          {list.length === 0 ? (
            <div className={styles.none}>
              <Art
                name={
                  step === 'offer' ? 'offer' : step === 'interview' ? 'interview' : 'applications'
                }
              />
              <p>{LIST_EMPTY[step]}</p>
            </div>
          ) : (
            <ul className={styles.list}>
              {list.map((item) => (
                <JobCard
                  key={item.pitchId}
                  look="row"
                  level={3}
                  company={item.companyName}
                  logo={props.logos[item.pitchId]}
                  title={<Link href={`/tracker/${item.pitchId}`}>{item.roleTitle}</Link>}
                  detail={`Sent ${writeDay(item.day)}`}
                  status={
                    item.steps.length > 1 ? <p className={styles.reached}>{nameOf(item)}</p> : null
                  }
                />
              ))}
            </ul>
          )}
          {outside > 0 ? (
            <p className={styles.outside}>
              {outside === 1 ? '1 you added is' : `${outside} you added are`} not counted here.{' '}
              <Link href="/offers">See {outside === 1 ? 'it' : 'them'}</Link>
            </p>
          ) : null}
        </Card>
      </div>
    </>
  );
}
