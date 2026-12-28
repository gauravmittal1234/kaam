/**
 * How often a company answers, and how fast: arithmetic only. A case is one pitch or
 * application to one company. What counts as what is written in `HOW_IT_IS_COUNTED`, which
 * the company reads word for word, so change the two together.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Nobody is counted as unanswered before a company has had this long. */
export const GRACE_DAYS = 14;
/** Older than this says little about the company now. */
export const WINDOW_DAYS = 365;
/** Candidates are shown nothing about a company below this many different people. */
export const PEOPLE_NEEDED = 10;

/** What the records say of one pitch or application, before any judgement. */
export interface CaseRecord {
  companyId: number;
  userId: number;
  /** The first email of it that did not bounce. */
  emailedAt: Date | null;
  /** When the team had it on Rolish. */
  appliedAt: Date | null;
  /** The first reply a person wrote. Automatic replies and bounces are never here. */
  repliedAt: Date | null;
  /** The first time the team moved it, wrote, proposed an interview or made an offer. */
  teamActedAt: Date | null;
  /** The candidate marked an interview, an offer or a no. There was an answer, at an unknown time. */
  isAnsweredByWord: boolean;
  /** When the candidate withdrew or closed it, if that is where it stands. */
  endedAt: Date | null;
  /** Until when Rolish looked for replies in the mailbox it went from. Null: it could not. */
  watchedUntil: Date | null;
}

export interface CountedCase {
  userId: number;
  startedAt: Date;
  isAnswered: boolean;
  /** Null when there was no answer, or when its time is not known. */
  waitMs: number | null;
}

const earliest = (...dates: (Date | null)[]): Date | null =>
  dates.reduce<Date | null>((a, b) => (a && b ? (a <= b ? a : b) : (a ?? b)), null);

/** The case as it counts, or null when it says nothing fair about the company. */
export function countCase(record: CaseRecord, now: Date): CountedCase | null {
  const startedAt = earliest(record.emailedAt, record.appliedAt);
  // Every email bounced and nothing was on Rolish: the company never had it.
  if (!startedAt) return null;
  const age = now.getTime() - startedAt.getTime();
  // A quick answer to a new pitch waits as well: counting only those would flatter.
  if (age < GRACE_DAYS * DAY_MS || age > WINDOW_DAYS * DAY_MS) return null;

  const answeredAt = earliest(record.repliedAt, record.teamActedAt);
  if (answeredAt) {
    const waitMs = Math.max(0, answeredAt.getTime() - startedAt.getTime());
    return { userId: record.userId, startedAt, isAnswered: true, waitMs };
  }
  if (record.isAnsweredByWord) {
    return { userId: record.userId, startedAt, isAnswered: true, waitMs: null };
  }
  const fairAfter = startedAt.getTime() + GRACE_DAYS * DAY_MS;
  // Taken back before the company had its time.
  if (record.endedAt && record.endedAt.getTime() < fairAfter) return null;
  // An answer by email could have come without Rolish seeing it.
  if (record.emailedAt && (record.watchedUntil?.getTime() ?? 0) < fairAfter) return null;
  return { userId: record.userId, startedAt, isAnswered: false, waitMs: null };
}

export interface AnswerRate {
  /** Different people, each once however often they wrote. */
  people: number;
  answered: number;
  /** More than half of the answers came within this many days. Null when no time is known. */
  usualDays: number | null;
  /** When the first and the last of the counted cases were sent. */
  from: Date;
  to: Date;
}

/** One company's rate over its cases. Null when none of them counts. */
export function rateOf(records: CaseRecord[], now: Date): AnswerRate | null {
  const cases = records
    .flatMap((record) => countCase(record, now) ?? [])
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const first = cases[0];
  const last = cases.at(-1);
  if (!first || !last) return null;
  const people = new Map<number, CountedCase>();
  for (const item of cases) {
    // A person was answered if any of theirs was; how fast is taken from the first that was.
    const held = people.get(item.userId);
    if (!held || (!held.isAnswered && item.isAnswered)) people.set(item.userId, item);
  }
  const answered = [...people.values()].filter((item) => item.isAnswered);
  const waits = answered
    .flatMap((item) => (item.waitMs === null ? [] : [item.waitMs]))
    .sort((a, b) => a - b);
  // The upper middle one, so "usually" is always more than half of them.
  const middle = waits[Math.floor(waits.length / 2)];
  return {
    people: people.size,
    answered: answered.length,
    usualDays: middle === undefined ? null : Math.max(1, Math.ceil(middle / DAY_MS)),
    from: first.startedAt,
    to: last.startedAt,
  };
}

/** Whether a candidate may be shown it: enough people for it to be about the company. */
export const isEnough = (rate: AnswerRate | null): rate is AnswerRate =>
  rate !== null && rate.people >= PEOPLE_NEEDED;
