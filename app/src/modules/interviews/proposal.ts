import { fromIndiaClock, indiaDate } from '@/lib/india-time';
import { readInvite, timesIn, type InviteFacts } from './invite';

/** What a reply proposes, once the day and the time are certain. */
export type ProposedTime = InviteFacts & { startsAt: string };

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const NTH = '\\d{1,2}(?:st|nd|rd|th)?';
const DAY = new RegExp(
  `\\b(?:20\\d{2}-\\d{2}-\\d{2}|\\d{1,2}[/.]\\d{1,2}[/.]20\\d{2}|${NTH}\\s+(?:of\\s+)?${MONTH}|${MONTH}\\.?\\s+${NTH})\\b`,
  'gi',
);
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\b\.?/gi;

/** Another day or time stands right before it: "5 or 6 January", "11 to 11:30 am". */
const CHOICE_BEFORE =
  /\d\s*(?:st|nd|rd|th)?\s*(?:or|and|to|till|until|[-–/&,])\s*(?:[a-z]{3,9},?\s*)?$/i;
/** "after 3 pm", "by 5 January": an edge, not a time to meet. */
const EDGE_BEFORE =
  /\b(?:after|before|by|until|till|from|past|around|about|approx|latest|earliest)\s*(?:the\s*)?(?:[a-z]{3,9},?\s*)?$/i;
const OPEN_AFTER = /^\s*(?:onwards?|or\b|and\s+later|\/\s*\d|till\b|until\b)/i;
const NOT_SO =
  /\b(?:not|no longer|cannot|can't|unable|unavailable|busy|cancel\w*|moved?|instead|except|reschedul\w*|postpon\w*|deadline|due|submit|between|was|were|tomorrow|today)\b|n[’']t\b/i;
/** They are asking to talk. A date alone may be about anything. */
const MEETING =
  /\b(?:call|interview|meet|meeting|speak|talk|chat|discuss\w*|connect|free|available|slot|invite|zoom|round|catch up|join)\b/i;
/** The form keeps India time. Any other clock is for the candidate to work out. */
const OTHER_CLOCK =
  /\b(?:[PECM][SD]T|[PE]T|GMT|UTC|BST|CET|CEST|SGT|GST|AEST|AEDT|JST)\b|\b(?!india\b|indian\b|the\b|this\b|same\b|that\b|any\b|what\b)[a-z]+\s+time\b(?=\s*[.?!,)]|\s*$)/i;
/** Further off than this, it was the date of something past that has no year. */
const FURTHEST_DAYS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Their own words, without what they quote. */
function ownWords(text: string): string {
  const lines = text.split(/\r?\n/);
  const quoted = lines.findIndex((line) => /^\s*(?:On\b.*\bwrote:|-{2,}\s*Original)/i.test(line));
  return (quoted < 0 ? lines : lines.slice(0, quoted))
    .filter((line) => !/^\s*>/.test(line))
    .join('\n');
}

/**
 * The time somebody proposes in a reply, when there is one day and one time and no doubt about
 * either. Reads the text only, with no AI, and says nothing where it could be wrong: the
 * candidate then adds it by hand.
 */
export function proposedTime(
  text: string,
  { receivedAt, now }: { receivedAt: Date; now: Date },
): ProposedTime | null {
  const own = ownWords(text);
  const days = [...own.matchAll(DAY)];
  const [day] = days;
  if (!day || days.length > 1) return null;
  // The sentence it stands in: the day of one and the time of another are not one proposal.
  const starts = [...own.slice(0, day.index).matchAll(/[.!?]\s+(?=[A-Z])|\n\s*\n/g)].at(-1);
  const from = starts ? starts.index + starts[0].length : 0;
  const rest = own.slice(day.index).search(/[.!?]\s+(?=[A-Z])|\n\s*\n/);
  const said = own.slice(from, rest < 0 ? undefined : day.index + rest + 1);
  const before = own.slice(from, day.index);
  if (NOT_SO.test(said) || OTHER_CLOCK.test(said) || !MEETING.test(said)) return null;
  if (CHOICE_BEFORE.test(before) || EDGE_BEFORE.test(before)) return null;

  const times = timesIn(said);
  const [time, end] = times;
  if (!time || times.length > 2 || timesIn(own).length !== times.length) return null;
  if (end && !/^\s*(?:-|–|to)\s*$/i.test(said.slice(time.end, end.start))) return null;
  const lead = said.slice(0, time.start);
  // The day itself ends in a figure: "January 5, 4 pm" is not "5 or 4 pm".
  const sinceDay = lead.slice(Math.max(0, day.index - from + day[0].length));
  if (CHOICE_BEFORE.test(sinceDay) || EDGE_BEFORE.test(lead)) return null;
  if (OPEN_AFTER.test(said.slice((end ?? time).end))) return null;

  const facts = readInvite(own, indiaDate(receivedAt));
  const { startsAt } = facts;
  const at = startsAt ? fromIndiaClock(startsAt) : null;
  if (!startsAt || facts.zone || !at || at <= now) return null;
  if (at.getTime() - receivedAt.getTime() > FURTHEST_DAYS * DAY_MS) return null;
  const weekday = WEEKDAYS[new Date(`${startsAt.slice(0, 10)}T00:00:00Z`).getUTCDay()];
  const named = [...own.matchAll(WEEKDAY)].map((match) => match[1]!.toLowerCase());
  if (named.some((name) => name !== weekday)) return null;

  const format =
    facts.format ??
    (/\bvideo\b/i.test(said) ? 'video' : /\bphone\b/i.test(said) ? 'phone' : undefined);
  return { ...facts, startsAt, ...(format ? { format } : {}) };
}
