import { fillOf, funnelPath } from './shape';
import { STEP_LABEL, STEPS, type Counts } from './targets';

/**
 * "Your search in one picture": what is on it, and how it is drawn on a canvas. Only counts are
 * taken in, so no company, job or pay can be on it. A name is there only when it is handed in.
 */

export const PICTURE_SIZE = { width: 1200, height: 1200 } as const;

export interface PictureFacts {
  counts: Counts;
  /** Weeks in a row with something sent. */
  streak: number;
  /** YYYY-MM-DD, in India. */
  today: string;
  name: string | null;
}

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

/** The words on the picture, and the same words read out for it. */
export function pictureWords({ counts, streak, today, name }: PictureFacts) {
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${today}T00:00:00Z`));
  const top = name?.replace(/\s+/g, ' ').trim().slice(0, 60) || null;
  const title =
    counts.offer > 0
      ? `${plural(counts.applied, 'pitch', 'pitches')}, ${plural(counts.offer, 'offer', 'offers')}`
      : `${plural(counts.applied, 'pitch', 'pitches')} sent`;
  const run = streak >= 2 ? `${streak} weeks in a row` : null;
  return {
    top: top ? `${top}’s job search` : 'My job search',
    title,
    run,
    day,
    steps: STEPS.map((step) => ({ label: STEP_LABEL[step], count: counts[step] })),
    alt: [
      `${top ? `${top}’s job search` : 'My job search'}, ${day}:`,
      STEPS.map((step) => `${STEP_LABEL[step]} ${counts[step]}`).join(', '),
      run ? `. ${run}` : '',
      '. Rolish.',
    ]
      .join(' ')
      .replace(/ \./g, '.'),
  };
}

/** Widest at what they sent, by their own counts alone: nothing on it to fall short of. */
export const pictureShape = (counts: Counts): number[] =>
  fillOf(counts, {
    applied: Math.max(1, counts.applied),
    interview: 1,
    toInterview: 0,
    toOffer: 0,
    isOwnRate: true,
    perInterview: 1,
    basis: '',
  });

const COLOR = {
  ground: '#12142b',
  glow: '#20238a',
  band: '#c9cbf5',
  ink: '#ffffff',
  from: '#6d71f0',
  to: '#3b3fd8',
  spark: '#ffb020',
} as const;
const PAD = 88;

/** Draw it. `family` is the app's own typeface, already loaded by the page. */
export function drawPicture(
  ctx: CanvasRenderingContext2D,
  facts: PictureFacts,
  family: string,
): void {
  const { width, height } = PICTURE_SIZE;
  const words = pictureWords(facts);
  const inner = width - PAD * 2;
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;
  const text = (value: string, x: number, y: number, look: string, color: string) => {
    ctx.font = look;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  };
  /** The largest size at which the words fit their line. */
  const fit = (value: string, weight: number, size: number, room: number) => {
    let at = size;
    ctx.font = font(weight, at);
    while (at > 28 && ctx.measureText(value).width > room) {
      at -= 2;
      ctx.font = font(weight, at);
    }
    return font(weight, at);
  };

  ctx.clearRect(0, 0, width, height);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLOR.ground;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(width, 0, 0, width, 0, width);
  glow.addColorStop(0, COLOR.glow);
  glow.addColorStop(1, COLOR.ground);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  text(words.top, PAD, 142, fit(words.top, 500, 38, inner), COLOR.band);
  text(words.title, PAD, 262, fit(words.title, 700, 104, inner), COLOR.ink);

  // The funnel, on its own four columns.
  const box = { width: inner, height: 440 };
  const topOf = 356;
  const column = inner / words.steps.length;
  ctx.save();
  ctx.translate(PAD, topOf);
  const fill = ctx.createLinearGradient(0, 0, inner, 0);
  fill.addColorStop(0, COLOR.to);
  fill.addColorStop(1, COLOR.from);
  ctx.fillStyle = fill;
  ctx.fill(new Path2D(funnelPath(pictureShape(facts.counts), box)));
  ctx.restore();

  words.steps.forEach(({ label, count }, index) => {
    const x = PAD + index * column;
    ctx.fillStyle = index > 0 && count > 0 ? COLOR.spark : COLOR.band;
    ctx.fillRect(x, 848, 40, 6);
    text(count.toLocaleString('en-IN'), x, 932, font(700, 72), COLOR.ink);
    text(label, x, 978, font(500, 32), COLOR.band);
  });

  text([words.day, words.run].filter(Boolean).join('  ·  '), PAD, 1112, font(500, 30), COLOR.band);
  // The name of the app and its mark, at the right.
  ctx.textAlign = 'right';
  text('Rolish', width - PAD, 1112, font(700, 40), COLOR.ink);
  const mark = { size: 44, x: width - PAD - ctx.measureText('Rolish').width - 58, y: 1076 };
  ctx.fillStyle = COLOR.spark;
  ctx.beginPath();
  ctx.roundRect(mark.x, mark.y, mark.size, mark.size, 11);
  ctx.fill();
  ctx.fillStyle = COLOR.ground;
  ctx.beginPath();
  ctx.arc(mark.x + mark.size / 2, mark.y + mark.size / 2, 8, 0, Math.PI * 2);
  ctx.fill();
}
