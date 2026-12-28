import styles from './Charts.module.css';

/**
 * Small pictures of numbers, drawn with SVG. One colour each: they show one thing. Every one
 * says the same in words, for a screen reader and for whoever cannot read the shape. They take
 * only numbers that exist: with nothing to show, leave the chart out.
 */
export type ChartTone = 'indigo' | 'marigold' | 'green' | 'ink';

const share = (value: number, of: number) => (of > 0 ? Math.min(1, Math.max(0, value / of)) : 0);
const inWords = (value: number) => value.toLocaleString('en-IN');
/** SVG attributes with no more digits than the eye can use. */
const short = (value: number) => Math.round(value * 100) / 100;

/** Amounts to compare: one bar for each, longest amount at full width, the figure at its end. */
export function Bars({
  label,
  items,
  tone = 'indigo',
}: {
  /** What is counted, as the name of the chart. */
  label: string;
  items: {
    key: string;
    label: string;
    value: number;
    /** The figure as it is written, when it is not a plain number: "₹24 lakh". */
    text?: string;
    /** The one the reader should look at. The others go quiet. */
    isMain?: boolean;
  }[];
  tone?: ChartTone;
}) {
  const most = Math.max(0, ...items.map((item) => item.value));
  const hasMain = items.some((item) => item.isMain);
  return (
    <ul className={styles.bars} aria-label={label} data-tone={tone}>
      {items.map((item) => (
        <li key={item.key} data-quiet={(hasMain && !item.isMain) || undefined}>
          <span>{item.label}</span>
          <svg aria-hidden="true" width="100%" height="8">
            <rect width="100%" height="8" rx="4" className={styles.track} />
            {item.value > 0 ? (
              <rect
                width={`${short(Math.max(2, share(item.value, most) * 100))}%`}
                height="8"
                rx="4"
                className={styles.fill}
              />
            ) : null}
          </svg>
          <b>{item.text ?? inWords(item.value)}</b>
        </li>
      ))}
    </ul>
  );
}

/** How far something is, as a ring with the figure in it. */
export function ProgressRing({
  label,
  value,
  of,
  text,
  size = 64,
  tone = 'indigo',
}: {
  /** Read out with the figures: "Profile: 3 of 5". */
  label: string;
  value: number;
  of: number;
  /** In the middle. Without it: the value. Four characters at most. */
  text?: string;
  size?: 40 | 64 | 96;
  tone?: ChartTone;
}) {
  const width = size === 40 ? 4 : size === 64 ? 6 : 8;
  const radius = (size - width) / 2;
  const around = 2 * Math.PI * radius;
  const done = share(value, of) * around;
  return (
    <svg
      role="img"
      aria-label={`${label}: ${inWords(value)} of ${inWords(of)}`}
      className={styles.ring}
      data-tone={tone}
      data-size={size}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
    >
      <g fill="none" strokeWidth={width} transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={radius} className={styles.ringTrack} />
        {done > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            className={styles.ringFill}
            strokeDasharray={`${short(done)} ${short(around)}`}
            strokeLinecap="round"
          />
        ) : null}
      </g>
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central">
        {text ?? inWords(value)}
      </text>
    </svg>
  );
}

/** Steps on the way to an end, as a line in parts. 1.5: the second is half done. More than eight steps: one unbroken line. */
export function ProgressStrip({
  label,
  value,
  of,
  isLabelShown,
  tone = 'indigo',
}: {
  label: string;
  value: number;
  of: number;
  isLabelShown?: boolean;
  tone?: ChartTone;
}) {
  const parts = of <= 8 ? of : 1;
  const gap = parts > 1 ? 1.2 : 0;
  const width = (100 - gap * (parts - 1)) / Math.max(1, parts);
  return (
    <div className={styles.strip} data-tone={tone}>
      {isLabelShown ? <span aria-hidden="true">{label}</span> : null}
      <svg role="img" aria-label={label} width="100%" height="6">
        {Array.from({ length: parts }, (_, index) => (
          <rect
            key={index}
            x={`${short(index * (width + gap))}%`}
            width={`${short(width)}%`}
            height="6"
            rx="3"
            className={parts > 1 && index < Math.floor(value) ? styles.fill : styles.track}
          />
        ))}
        {parts > 1 && value % 1 > 0 ? (
          <rect
            x={`${short(Math.floor(value) * (width + gap))}%`}
            width={`${short(width * (value % 1))}%`}
            height="6"
            rx="3"
            className={styles.fill}
          />
        ) : null}
        {parts === 1 && value > 0 ? (
          <rect
            width={`${short(share(value, of) * 100)}%`}
            height="6"
            rx="3"
            className={styles.fill}
          />
        ) : null}
      </svg>
    </div>
  );
}

/** A range on a scale, such as pay, and where one figure falls in or beside it. */
export function RangeBar({
  label,
  low,
  high,
  marker,
  format = inWords,
}: {
  /** "Pay a year". */
  label: string;
  low: number;
  high: number;
  /** The figure to compare with: "What you asked for". */
  marker?: { value: number; label: string };
  format?: (value: number) => string;
}) {
  const values = marker ? [low, high, marker.value] : [low, high];
  const least = Math.min(...values);
  const most = Math.max(...values);
  // A little room at both ends, so that a figure outside the range is seen to be outside.
  const room = Math.max(1, (most - least) * 0.12);
  const at = (value: number) => short(share(value - least + room, most - least + room * 2) * 100);
  const where = marker
    ? marker.value < low
      ? 'below the range'
      : marker.value > high
        ? 'above the range'
        : 'inside the range'
    : null;
  return (
    <figure className={styles.range}>
      <figcaption>
        <span className="visually-hidden">{label}: </span>
        <b>{low === high ? format(low) : `${format(low)} to ${format(high)}`}</b>
        {marker ? (
          <span>
            <i aria-hidden="true" />
            {marker.label} {format(marker.value)}
            <span className="visually-hidden">, {where}</span>
          </span>
        ) : null}
      </figcaption>
      <svg aria-hidden="true" width="100%" height="24">
        <rect y="8" width="100%" height="8" rx="4" className={styles.track} />
        <rect
          x={`${at(low)}%`}
          y="8"
          width={`${short(Math.max(1.5, at(high) - at(low)))}%`}
          height="8"
          rx="4"
          className={styles.fill}
        />
        {marker ? (
          <svg x={`${at(marker.value)}%`} overflow="visible">
            <circle cy="12" r="8" className={styles.marker} />
          </svg>
        ) : null}
      </svg>
    </figure>
  );
}

/** How a number has moved, small enough for a row or a table cell. Oldest first. */
export function Sparkline({
  label,
  points,
  width = 96,
  height = 28,
  tone = 'indigo',
}: {
  /** What is counted and over how long: "New applicants, last 14 days". */
  label: string;
  points: number[];
  width?: number;
  height?: number;
  tone?: ChartTone;
}) {
  const last = points.at(-1);
  if (last === undefined) return null;
  const most = Math.max(1, ...points);
  const edge = 4;
  const step = points.length > 1 ? (width - edge * 2) / (points.length - 1) : 0;
  const place = points.map((value, index) => [
    short(edge + index * step),
    short(height - edge - share(value, most) * (height - edge * 2)),
  ]);
  const line = place.map((point) => point.join(' ')).join(' L');
  const [endX, endY] = place.at(-1) as [number, number];
  const total = points.reduce((sum, value) => sum + value, 0);
  const words = `${label}: ${inWords(total)} in all, most in one step ${inWords(Math.max(...points))}, last ${inWords(last)}`;
  return (
    <svg
      role="img"
      aria-label={words}
      className={styles.spark}
      data-tone={tone}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
    >
      <title>{words}</title>
      <path d={`M${line} L${endX} ${height} L${edge} ${height}Z`} className={styles.area} />
      <path d={`M${line}`} className={styles.sparkLine} />
      <circle cx={endX} cy={endY} r="3" className={styles.fill} />
    </svg>
  );
}
