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
 * The three plans on one field, as on the website's price page: what a period holds is drawn, white
 * for free and coloured for the pass. A phone shows one at a time.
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
      <Button block variant="primary" onClick={() => setChosen(plan)}>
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
    <div className={styles.stage} data-audience={buying.audience} data-testid="plans">
      <div className={styles.field} aria-hidden="true" />
      <h1 className={phone.wide}>
        {isTeam ? 'Free to post.' : 'Free to start.'}
        <br />
        Pay once for more
      </h1>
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
        term="Every month, with no end date"
        months={[{ free: main.freePerMonth, pass: 0 }]}
        holds={`${main.freePerMonth === 1 ? main.one : main.many} a month`}
        note="All free"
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
        term={`Paid once, ${short.days} days`}
        months={[{ free: main.freePerMonth, pass: added(short) }]}
        holds={`${main.many} in ${short.days} days`}
        note={`${main.freePerMonth} free, and ${added(short)} from the pass`}
        lines={lines(1, short)}
        also={passNote}
        tone="short"
      >
        {button(short)}
      </PlanCard>
      <PlanCard
        id={long.key}
        isShown={shown === 2}
        name={long.name}
        price={long.pricePaise}
        term={`Paid once, ${long.days} days. ${formatRupees(Math.round(long.pricePaise / months / 100) * 100)} a month`}
        months={Array.from({ length: months }, (_, index) => ({
          free: main.freePerMonth,
          pass: Math.floor(added(long) / months) + (index < added(long) % months ? 1 : 0),
        }))}
        holds={`${main.many} in ${long.days} days`}
        note={`${main.freePerMonth * months} free, and ${added(long)} from the pass`}
        lines={lines(months, long)}
        also={passNote}
        tone="long"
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
  months,
  holds,
  note,
  lines,
  also,
  tone,
  children,
}: {
  id: string;
  /** On a phone. */
  isShown: boolean;
  name: string;
  price: number;
  term: string;
  months: { free: number; pass: number }[];
  holds: string;
  note: string;
  lines: { feature: Feature; count: number }[];
  also?: string | null;
  tone?: 'short' | 'long';
  children: ReactNode;
}) {
  const all = months.reduce((sum, { free, pass }) => sum + free + pass, 0);
  return (
    <section
      className={styles.card}
      data-shown={isShown || undefined}
      data-tone={tone}
      aria-labelledby={id}
      data-testid={id}
    >
      <div className={styles.tray}>
        <div className={styles.months} aria-hidden="true">
          {months.map(({ free, pass }, index) => (
            <div key={index}>
              {Array.from({ length: free + pass }, (_, page) => (
                <i key={page} data-pass={page >= free ? '' : undefined} />
              ))}
              {months.length > 1 ? <em>Month {index + 1}</em> : null}
            </div>
          ))}
        </div>
        <p>
          <b>{all}</b> <span>{holds}</span>
          <small>{note}</small>
        </p>
      </div>
      <h2 id={id}>{name}</h2>
      <p className={styles.price}>{formatRupees(price)}</p>
      <p className={styles.term}>{term}</p>
      <div className={styles.act}>{children}</div>
      <ul>
        {lines.map(({ feature, count }) => (
          <li key={feature.key}>
            <b>{count}</b> {countOf(feature, count).replace(/^\S+ /, '')}
          </li>
        ))}
        {also ? <li>{also}</li> : null}
      </ul>
    </section>
  );
}
