'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type PointerEvent } from 'react';
import { Problem, useRun } from '@/components/forms';
import { leaveFor } from '@/components/forms/leave-for';
import { Button, Card, Dialog, Icon } from '@/components/ui';
import type { ActionResult } from '@/app/actions/as-candidate';
import { indiaDate, writeDay } from '@/lib/india-time';
import type { Buying } from '../passes';
import {
  addsOf,
  countOf,
  whatCovers,
  type Answer,
  type Audience,
  type Feature,
  type Need,
  type Plan,
} from '../plans';
import { formatRupees, listOf } from '../words';
import { PassCard } from './PassCard';
import choose from './choose.module.css';
import styles from './plans.module.css';

export type BuyAction = (input: unknown) => Promise<ActionResult<Buying & { path: string }>>;

const DAY_MS = 24 * 60 * 60_000;
const MOST = { perWeek: 8, weeks: 12 };
const START = { perWeek: 1, weeks: 4 };
interface PlannerProps {
  audience: Audience;
  plans: Plan[];
  features: Feature[];
  isOnSale: boolean;
  isTest: boolean;
  taxLine: string | null;
  refundLine: string;
  buy: BuyAction;
  now: Date;
  /** When the pass they have now ends: another one follows it. */
  latestEnd: Date | null;
  /** Passes bought in the last day, by their key: a second one may be a mistake. */
  boughtToday: string[];
  /** Where they were working, for the way back. */
  back: string | null;
}

/**
 * Free and the passes beside each other, then how much of the main thing somebody would need: a
 * column for each week, a mark for each pitch, and its colour says where it comes from. It starts
 * at a need that is free, and the answer is the least that covers it.
 */
export function Planner(props: PlannerProps) {
  const { audience, plans, features, isOnSale } = props;
  const [need, setNeed] = useState(START);
  const [buying, setBuying] = useState<Plan | null>(null);
  const main = features[0];
  if (!main) return null;
  const answer = whatCovers(audience, need);
  return (
    <>
      <div className={choose.plans} data-testid="plans">
        <section className={choose.free} aria-labelledby="plan-free">
          <header>
            <h2 id="plan-free">Free</h2>
            <b className={choose.price}>₹0</b>
            <p>No end date</p>
          </header>
          <h3>Each month</h3>
          <ul className={choose.gives}>
            {features.map((feature) => (
              <li key={feature.key}>
                <b>{feature.freePerMonth}</b>
                <span>{feature.freePerMonth === 1 ? feature.one : feature.many}</span>
              </li>
            ))}
          </ul>
          <p className={choose.have}>
            <Icon name="check" size="sm" />
            You always have this
          </p>
        </section>
        {plans.map((plan, index) => (
          <section
            key={plan.key}
            className={choose.pass}
            data-long={index > 0 ? '' : undefined}
            aria-labelledby={plan.key}
            data-testid={plan.key}
          >
            <header>
              <h2 id={plan.key}>{plan.name}</h2>
              <b className={choose.price}>{formatRupees(plan.pricePaise)}</b>
              <p>{payingOf(plan)}</p>
            </header>
            <h3>On top of free, for any of the {plan.days} days</h3>
            <ul className={choose.gives}>
              {features.map((feature) => (
                <li key={feature.key}>
                  <b>+{plan.extras[feature.key] ?? 0}</b>
                  <span>{feature.many}</span>
                </li>
              ))}
            </ul>
            {isOnSale ? (
              <Button block variant="primary" onClick={() => setBuying(plan)}>
                Choose this one<span className="visually-hidden">: {plan.name}</span>
              </Button>
            ) : (
              <p className={choose.have}>Not on sale yet</p>
            )}
          </section>
        ))}
      </div>
      <p className={choose.fine}>
        A pass is added to what is free. You pay once: it never renews, and it ends by itself.
      </p>

      <Card className={styles.planner} data-testid="planner">
        <div className={styles.ask}>
          <h2>How much do you need?</h2>
          <Slider
            label={`${main.label} a week`}
            value={need.perWeek}
            most={MOST.perWeek}
            onChange={(perWeek) => setNeed({ ...need, perWeek })}
          />
          <Slider
            label={audience === 'hiring' ? 'Weeks of hiring' : 'Weeks of searching'}
            value={need.weeks}
            most={MOST.weeks}
            onChange={(weeks) => setNeed({ ...need, weeks })}
          />
          <div className={styles.answer} aria-live="polite" data-testid="planner-answer">
            <p className={styles.verdict}>{verdictOf(answer)}</p>
            <p>{reasonOf(answer, main)}</p>
          </div>
        </div>
        <Picture answer={answer} main={main} onPick={setNeed} />
      </Card>
      {buying ? <BuyDialog {...props} plan={buying} onClose={() => setBuying(null)} /> : null}
    </>
  );
}

const payingOf = ({ days, pricePaise }: Plan): string =>
  days > 30
    ? `Once, for ${days} days. About ${formatRupees(Math.round((pricePaise * 30) / days / 100) * 100)} for each 30`
    : `Once, for ${days} days`;

function verdictOf({ kind, plan }: Answer): string {
  if (kind === 'free') return 'Free is enough';
  return kind === 'plan' ? `The ${plan?.name} covers it` : 'More than one pass holds';
}

function reasonOf({ kind, plan, total, free, pass }: Answer, main: Feature): string {
  const all = countOf(main, total);
  if (kind === 'free') return `${all}, and each month’s free ones cover them. Buy nothing.`;
  const covered = `${free} are free and ${pass} come from the pass`;
  return kind === 'plan'
    ? `${all}: ${covered}. It costs ${formatRupees(plan?.pricePaise ?? 0)} once, about ₹${Math.round((plan?.pricePaise ?? 0) / 100 / pass)} for each one that is not free.`
    : `${all}: with the ${plan?.name}, ${covered}. That leaves ${total - free - pass}. You can buy a second pass when the first is used up.`;
}

function Slider({
  label,
  value,
  most,
  onChange,
}: {
  label: string;
  value: number;
  most: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{value}</output>
      <input
        id={id}
        type="range"
        min={1}
        max={most}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

const STEP = 34;
const DOT = 26;

/**
 * Every place there could be one is drawn faintly, so that the shape of the need is seen. Pressing
 * or dragging on it asks for that much; the two sliders do the same for the keyboard.
 */
function Picture({
  answer,
  main,
  onPick,
}: {
  answer: Answer;
  main: Feature;
  onPick: (need: Need) => void;
}) {
  const { weeks, total, free, pass } = answer;
  const height = MOST.perWeek * STEP;
  const kinds = new Set(weeks.flat());
  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const scale = (MOST.weeks * STEP) / box.width;
    const within = (value: number, most: number) => Math.min(most, Math.max(1, value));
    onPick({
      weeks: within(Math.ceil(((event.clientX - box.left) * scale) / STEP), MOST.weeks),
      perWeek: within(
        MOST.perWeek - Math.floor(((event.clientY - box.top) * scale) / STEP),
        MOST.perWeek,
      ),
    });
  };
  return (
    <figure className={styles.picture}>
      <svg
        viewBox={`0 0 ${MOST.weeks * STEP} ${height + 22}`}
        role="img"
        aria-label={`${countOf(main, total)} over ${weeks.length} ${weeks.length === 1 ? 'week' : 'weeks'}: ${free} free, ${pass} from a pass, ${total - free - pass} not covered.`}
        data-testid="planner-picture"
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId);
          pick(event);
        }}
        onPointerMove={(event) => {
          if (event.pointerType === 'mouse' && event.buttons === 1) pick(event);
        }}
      >
        {Array.from({ length: MOST.weeks }, (_, week) => (
          <g key={week}>
            {Array.from({ length: MOST.perWeek }, (_, row) => (
              <rect
                key={row}
                x={week * STEP + (STEP - DOT) / 2}
                y={height - (row + 1) * STEP + (STEP - DOT) / 2}
                width={DOT}
                height={DOT}
                rx="7"
                data-from={weeks[week]?.[row]}
              />
            ))}
            <text
              x={week * STEP + STEP / 2}
              y={height + 16}
              data-on={week < weeks.length || undefined}
            >
              {week + 1}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <span>Week by week. Press a square to try it.</span>
        <span data-from="free">Free</span>
        {kinds.has('pass') ? <span data-from="pass">From the pass</span> : null}
        {kinds.has('none') ? <span data-from="none">Not covered</span> : null}
      </figcaption>
    </figure>
  );
}

function BuyDialog({
  audience,
  plan,
  isTest,
  taxLine,
  refundLine,
  buy,
  now,
  latestEnd,
  boughtToday,
  back,
  onClose,
}: PlannerProps & { plan: Plan; onClose: () => void }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [isLeaving, setLeaving] = useState(false);
  const isStacked = latestEnd !== null && latestEnd > now;
  // It runs to the end of its last day, as the server counts it.
  const lastDay = writeDay(
    indiaDate(
      new Date(
        isStacked
          ? latestEnd.getTime() - 1 + plan.days * DAY_MS
          : now.getTime() + plan.days * DAY_MS,
      ),
    ),
  );
  const pay = () =>
    run(
      () => buy({ plan: plan.key, pricePaise: plan.pricePaise, back }),
      ({ checkout, path }) => {
        if (!checkout) return router.push(`${path}?payment=paid`);
        setLeaving(true);
        leaveFor(checkout);
      },
    );
  return (
    <Dialog
      isOpen
      isLocked={pending || isLeaving}
      onClose={onClose}
      title="Check it before you pay"
      size="small"
      actions={
        <>
          <Button variant="primary" busy={pending || isLeaving} onClick={pay}>
            Pay {formatRupees(plan.pricePaise)}
            {isTest ? ' (test)' : ''}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
        </>
      }
    >
      <div className={styles.buying}>
        {boughtToday.includes(plan.key) ? (
          <p className={styles.twice} role="note">
            <Icon name="info" size="sm" />A {plan.name} was bought in the last 24 hours. This is a
            second one, and is paid for as well.
          </p>
        ) : null}
        <PassCard
          tone="on"
          label={plan.name}
          title={formatRupees(plan.pricePaise)}
          foot={
            <p>
              {isStacked
                ? `${plan.days} days after the pass you have: until the end of ${lastDay}`
                : `From now until the end of ${lastDay}`}
            </p>
          }
        >
          <p>{listOf(addsOf(audience, plan.extras))} more, from today</p>
        </PassCard>
        <ul>
          <li>
            Paid once{taxLine ? `. ${taxLine}` : ', and that is the whole amount'}. It never renews.
          </li>
          <li>You pay on Razorpay’s page. We never see your card or UPI details.</li>
          <li>{refundLine}</li>
        </ul>
        <Problem error={error} />
      </div>
    </Dialog>
  );
}
