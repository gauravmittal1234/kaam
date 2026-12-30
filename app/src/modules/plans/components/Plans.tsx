'use client';

import { useState, type ReactNode } from 'react';
import { Button, Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { countOf, type Feature, type Plan } from '../plans';
import { formatRupees } from '../words';
import { BuyDialog, type BuyingProps } from './BuyDialog';
import { WishDialog, type WishAction } from './WishDialog';
import styles from './choose.module.css';

/**
 * The three plans side by side, as on the website's price page: the same lines in the same places,
 * so that two of them are compared by looking across. A phone shows one at a time.
 */
export function Plans({
  plans: [short, long],
  features,
  passNote,
  isOnSale,
  wish,
  wished,
  ...buying
}: BuyingProps & {
  plans: [Plan, Plan];
  features: Feature[];
  /** What else a pass changes, in one sentence. */ passNote: string | null;
  /** False while payments are not open: choosing a pass then asks to be told. */
  isOnSale: boolean;
  wish: WishAction;
  /** The plans they asked about, by their key. */
  wished: string[];
}) {
  const [shown, setShown] = useState(1);
  const [chosen, setChosen] = useState<Plan | null>(null);
  const [asked, setAsked] = useState(wished);
  const [main, ...rest] = features;
  if (!main) return null;
  const isTeam = buying.audience === 'hiring';
  const added = (plan: Plan) => plan.extras[main.key] ?? 0;
  const button = (plan: Plan) =>
    !isOnSale && asked.includes(plan.key) ? (
      <p className={styles.quiet} role="status">
        <Icon name="check" size="sm" /> We will tell you when it opens
      </p>
    ) : (
      <Button block variant={plan === long ? 'primary' : 'outline'} onClick={() => setChosen(plan)}>
        Choose {plan.days} days<span className="visually-hidden">: {plan.name}</span>
      </Button>
    );
  const lines = (months: number, plan: Plan | null) =>
    rest.map((feature) => ({
      feature,
      count: feature.freePerMonth * months + (plan?.extras[feature.key] ?? 0),
    }));
  const months = long.days / 30;
  return (
    <div className={styles.stage} data-testid="plans">
      <div className={`${styles.head} ${phone.wide}`}>
        <h1>{isTeam ? 'Free to post. Pay once for more' : 'Free to start. Pay once for more'}</h1>
        <p>A pass is paid once and never renews.</p>
      </div>
      <div className={styles.tabs} role="group" aria-label="Show a plan">
        {[
          { name: 'Free', pricePaise: 0 },
          { name: `${short.days} days`, pricePaise: short.pricePaise },
          { name: `${long.days} days`, pricePaise: long.pricePaise },
        ].map(({ name, pricePaise }, index) => (
          <button
            key={name}
            type="button"
            aria-pressed={shown === index}
            onClick={() => setShown(index)}
          >
            <span>{name}</span>
            <b>{formatRupees(pricePaise)}</b>
          </button>
        ))}
      </div>
      <PlanCard
        id="plan-free"
        isShown={shown === 0}
        name="Free"
        price={0}
        term="With no end date"
        holds={{
          count: main.freePerMonth,
          what: `${main.freePerMonth === 1 ? main.one : main.many} a month`,
        }}
        note="They start again every month"
        lines={lines(1, null)}
      >
        <p className={styles.quiet}>
          <Icon name="check" size="sm" /> You always have this
        </p>
      </PlanCard>
      <PlanCard
        id={short.key}
        isShown={shown === 1}
        name={short.name}
        price={short.pricePaise}
        term="Paid once"
        holds={{
          count: main.freePerMonth + added(short),
          what: `${main.many} in ${short.days} days`,
        }}
        note={`${main.freePerMonth} free, and ${added(short)} from the pass`}
        lines={lines(1, short)}
        also={passNote}
      >
        {button(short)}
      </PlanCard>
      <PlanCard
        id={long.key}
        isShown={shown === 2}
        name={long.name}
        price={long.pricePaise}
        term={`Paid once. ${formatRupees(Math.round(long.pricePaise / months / 100) * 100)} a month`}
        holds={{
          count: main.freePerMonth * months + added(long),
          what: `${main.many} in ${long.days} days`,
        }}
        note={`${main.freePerMonth * months} free, and ${added(long)} from the pass`}
        lines={lines(months, long)}
        also={passNote}
        isLongest
      >
        {button(long)}
      </PlanCard>
      {!chosen ? null : isOnSale ? (
        <BuyDialog {...buying} plan={chosen} onClose={() => setChosen(null)} />
      ) : (
        <WishDialog
          audience={buying.audience}
          plan={chosen}
          wish={wish}
          onAsked={() => {
            setAsked([...asked, chosen.key]);
            setChosen(null);
          }}
          onClose={() => setChosen(null)}
        />
      )}
    </div>
  );
}

function PlanCard({
  id,
  isShown,
  name,
  price,
  term,
  holds,
  note,
  lines,
  also,
  isLongest,
  children,
}: {
  id: string;
  /** On a phone. */
  isShown: boolean;
  name: string;
  price: number;
  term: string;
  /** What most people come for, said first. */
  holds: { count: number; what: string };
  note: string;
  lines: { feature: Feature; count: number }[];
  also?: string | null;
  isLongest?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={styles.card}
      data-shown={isShown || undefined}
      data-longest={isLongest || undefined}
      aria-labelledby={id}
      data-testid={id}
    >
      <h2 id={id}>{name}</h2>
      <p className={styles.price}>{formatRupees(price)}</p>
      <p className={styles.term}>{term}</p>
      <div className={styles.act}>{children}</div>
      <p className={styles.holds}>
        <b>{holds.count}</b> <span>{holds.what}</span>
        <small>{note}</small>
      </p>
      <ul>
        {lines.map(({ feature, count }) => (
          <li key={feature.key}>
            <Icon name="check" size="sm" />
            <span>
              <b>{count}</b> {countOf(feature, count).replace(/^\S+ /, '')}
            </span>
          </li>
        ))}
        {also ? (
          <li>
            <Icon name="check" size="sm" />
            <span>{also}</span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
