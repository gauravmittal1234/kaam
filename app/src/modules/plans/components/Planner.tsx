'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ASKS, leastFor, MOST_WEEKS, type Least, type Need, type Part } from '../need';
import { countOf, type Audience, type Feature } from '../plans';
import { formatRupees, listOf } from '../words';
import styles from './planner.module.css';

/**
 * How much somebody would need, and the least that covers it, said in one line. It starts at a need
 * that is free. The website's price page asks and answers the same.
 */
export function Planner({ audience, features }: { audience: Audience; features: Feature[] }) {
  const asked = features.filter((feature) => ASKS[feature.key]);
  const [need, setNeed] = useState<Need>(() =>
    Object.fromEntries(asked.map(({ key }) => [key, ASKS[key]?.start ?? 0])),
  );
  const [weeks, setWeeks] = useState(4);
  const least = leastFor(audience, need, weeks);
  const [main] = least.parts;
  if (!main) return null;
  return (
    <section className={styles.planner} aria-labelledby="planner" data-testid="planner">
      <h2 id="planner">
        {audience === 'hiring' ? 'What does our hiring need?' : 'What does my week need?'}
      </h2>
      <div className={styles.answer} role="status" data-testid="planner-answer">
        <p>{verdictOf(least)}</p>
        <p>{reasonOf(least)}</p>
      </div>
      <div className={styles.bars}>
        {asked.map(({ key }) => (
          <Bar
            key={key}
            label={ASKS[key]?.label ?? ''}
            least={0}
            most={ASKS[key]?.most ?? 1}
            value={need[key] ?? 0}
            onChange={(value) => setNeed({ ...need, [key]: value })}
          />
        ))}
        <Bar
          label="For how many weeks"
          least={1}
          most={MOST_WEEKS}
          value={weeks}
          onChange={setWeeks}
        />
      </div>
      <Weeks part={main} audience={audience} />
    </section>
  );
}

function verdictOf({ passes, starts, pricePaise, isShort }: Least): string {
  const [first] = passes;
  if (isShort) return 'This is more than a pass holds';
  if (!first) return 'Free is enough';
  // The hyphen in a name does not break the line.
  const name = first.name.replace('-', '\u2011');
  const price = formatRupees(pricePaise);
  return passes.length > 1
    ? `Take two ${name}es, ${price}, in weeks ${starts.join(' and ')}`
    : `Take the ${name}, ${price}, in week ${starts[0]}`;
}

function reasonOf({ passes, parts, isShort }: Least): string {
  const [first] = passes;
  if (isShort) {
    const gone = parts.filter((part) => part.none > 0);
    return `Even the ${first?.name} leaves you short of ${listOf(gone.map((part) => countOf(part.feature, part.none)))}. Fewer, better ones may do more for you.`;
  }
  if (!first) return 'You pay nothing. A pass would add nothing you need here.';
  return passes.length > 1
    ? 'That is the first week when something free runs out, and again after the first pass has ended.'
    : 'That is the first week when something free runs out. It never renews.';
}

function Bar({
  label,
  least,
  most,
  value,
  onChange,
}: {
  label: string;
  least: number;
  most: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // Set from code: the content policy allows no style in the page itself.
  useEffect(() => {
    input.current?.style.setProperty('--full', String((value - least) / (most - least)));
  }, [value, least, most]);
  return (
    <div className={styles.bar}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{value}</output>
      <input
        ref={input}
        id={id}
        type="range"
        min={least}
        max={most}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

const WIDE = 480;
const HIGH = 150;

/** A column for each week and a block for each one, with its colour saying where it comes from. */
function Weeks({ part, audience }: { part: Part; audience: Audience }) {
  const { weeks, feature, total, free, pass, none } = part;
  const column = WIDE / weeks.length;
  const row = HIGH / Math.max(2, ...weeks.map((week) => week.length));
  return (
    <figure className={styles.weeks} data-audience={audience}>
      <svg
        viewBox={`0 0 ${WIDE} ${HIGH + 26}`}
        role="img"
        aria-label={`${countOf(feature, total)}: ${free} free, ${pass} from a pass, ${none} not covered.`}
        data-testid="planner-picture"
      >
        {weeks.map((week, x) => (
          <g key={x}>
            {week.map((from, y) => (
              <rect
                key={y}
                data-from={from}
                x={x * column + 3}
                y={HIGH - (y + 1) * row + 2}
                width={column - 6}
                height={row - 4}
                rx="4"
              />
            ))}
            <path d={`M${x * column + 3} ${HIGH + 1}h${column - 6}`} />
            <text x={(x + 0.5) * column} y={HIGH + 21}>
              {x + 1}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        <span data-from="free">{free} free</span>
        {pass > 0 ? <span data-from="pass">{pass} from the pass</span> : null}
        {none > 0 ? <span data-from="none">{none} not covered</span> : null}
        <span>Weeks. Each block is one {feature.one}.</span>
      </figcaption>
    </figure>
  );
}
