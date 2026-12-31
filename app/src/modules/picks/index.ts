/**
 * Morning picks: up to three new jobs that fit, by email each weekday morning and at the top
 * of Jobs, for a candidate who asked for them. Fixed rules on the matches as they stand: no
 * AI. Other modules and routes import from here only.
 */
import { randomBytes } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import {
  getMatchForRole,
  listMatchesByRole,
  listNewFits,
  topReasons,
  type MatchListItem,
} from '@/modules/matching';
import { whereText } from '@/modules/matching/format';
import { listAppliedRoleIds } from '@/modules/outreach';
import { listPitchedJobs } from '@/modules/pitch';
import { listPitchRoutes, waitText } from '@/modules/pitch-routes';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import {
  claimEmail,
  listDue,
  listUnsent,
  loadByStopToken,
  loadDay,
  loadPickedJobs,
  loadSettings,
  releaseEmail,
  saveDay,
  saveSettings,
  turnOffByToken,
  type Pick,
} from './queries';
import { firstMorning, morningAt } from './when';

export const MORNING_PICKS_JOB = 'picks.morning';
export const PICKS_A_DAY = 3;
/** "Good fit" or better, as the list calls it. */
const MIN_SCORE = 60;
/** What counts as new: it covers a weekend and a few days away. */
const NEW_DAYS = 7;
/** How many of the best are looked through for ones not seen before. */
const LOOK_THROUGH = 200;
const PEOPLE_AT_ONCE = 500;
const STOP_TOKEN = /^[\w-]{43}$/;

export interface PicksChoice {
  isOn: boolean;
  /** They have answered, yes or no, so they are not asked again. */
  isAnswered: boolean;
  /** "Thu 31 Dec 2026": the first morning an email can come. Null once that has passed. */
  startsOn: string | null;
}

export async function getPicksChoice(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<PicksChoice> {
  const settings = await loadSettings(userId);
  if (!settings) return { isOn: false, isAnswered: false, startsOn: null };
  const { isOn, turnedOnAt } = settings;
  const hasBegun = !turnedOnAt || firstMorning(turnedOnAt) !== firstMorning(now);
  return {
    isOn,
    isAnswered: true,
    startsOn: isOn && turnedOnAt && !hasBegun ? firstMorning(turnedOnAt) : null,
  };
}

/** Turn the morning email on or off. "No thanks" is off, and is remembered. */
export async function setPicksOn(
  userId: number,
  isOn: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<PicksChoice> {
  if (typeof isOn !== 'boolean') throw errors.validation('Choose on or off.');
  await saveSettings(userId, isOn, randomBytes(32).toString('base64url'), now);
  return getPicksChoice(userId, { now });
}

export interface ShownPick {
  item: MatchListItem;
  /** From the match as it is now, like the list below it. */
  reason: string;
}

/**
 * Today's picks as they stand: one that closed, was put aside, has an application by now or no
 * longer fits what they asked for is gone. The page and the email both read this.
 */
export async function getTodaysPicks(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<ShownPick[]> {
  return standing(userId, await loadDay(userId, indiaDate(now)));
}

async function standing(userId: number, picks: Pick[]): Promise<ShownPick[]> {
  const [items, applied] = await Promise.all([
    listMatchesByRole(
      userId,
      picks.map((pick) => pick.roleId),
    ),
    listAppliedRoleIds(userId),
  ]);
  const shown = await Promise.all(
    picks.map(async ({ roleId }) => {
      const item = items.find((each) => each.roleId === roleId);
      if (applied.includes(roleId)) return [];
      if (!item || item.isOutsidePreferences || item.score < MIN_SCORE) return [];
      // The one kept with the pick is what was true that morning: the profile may have changed.
      const reason = await strongestReason(userId, roleId);
      return reason ? [{ item, reason }] : [];
    }),
  );
  return shown.flat();
}

/** What the link in an email leads to. Opening it changes nothing: mail scanners open links. */
export async function readStopLink(token: string): Promise<'on' | 'off' | 'dead'> {
  const found = STOP_TOKEN.test(token) ? await loadByStopToken(token) : null;
  if (!found) return 'dead';
  return found.isOn ? 'on' : 'off';
}

/** The button there. True when the email is off now, by this press or an earlier one. */
export async function stopByLink(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  return STOP_TOKEN.test(token) && (await turnOffByToken(token, now));
}

// --- the morning run -----------------------------------------------------------------

/**
 * The recurring run. Each person's day is written down before anything is sent, and each email
 * is taken before it is handed over, so running again, or twice at once, sends nothing twice.
 */
export async function runMorningPicks({ now = new Date() }: { now?: Date } = {}): Promise<{
  picked: number;
  sent: number;
}> {
  const morning = morningAt(now);
  if (!morning) return { picked: 0, sent: 0 };
  let picked = 0;
  for (const userId of await listDue(morning.day, morning.start, PEOPLE_AT_ONCE)) {
    try {
      const picks = await choose(userId, now);
      if ((await saveDay(userId, morning.day, picks, now)) && picks.length > 0) picked += 1;
    } catch (error) {
      getLogger().warn('picks.not_chosen', { userId, err: error });
    }
  }
  let sent = 0;
  for (const userId of await listUnsent(morning.day, PEOPLE_AT_ONCE)) {
    if (await sendPicks(userId, morning.day, now)) sent += 1;
  }
  if (sent > 0) getLogger().info('picks.sent', { sent });
  return { picked, sent };
}

/** One job, however many times it is posted. */
const jobKey = (companyId: number, title: string) =>
  `${companyId}:${title.toLowerCase().replace(/\s+/g, ' ').trim()}`;

async function choose(userId: number, now: Date): Promise<Pick[]> {
  const [fits, picked, pitched] = await Promise.all([
    listNewFits(userId, {
      since: new Date(now.getTime() - NEW_DAYS * 86_400_000),
      minScore: MIN_SCORE,
      limit: LOOK_THROUGH,
    }),
    loadPickedJobs(userId),
    listPitchedJobs(userId),
  ]);
  const roles = new Set<number>();
  const jobs = new Set<string>();
  for (const { roleId, companyId, title } of [...picked, ...pitched]) {
    roles.add(roleId);
    jobs.add(jobKey(companyId, title));
  }
  const chosen: Pick[] = [];
  const routes = await listPitchRoutes(
    userId,
    fits.map((item) => item.roleId),
    { now },
  );
  // Best fits first, like Home and the Jobs page. One whose email has to wait keeps its place,
  // and says from when. A company that cannot be written to at all is left for another morning.
  for (const item of fits) {
    if (routes.get(item.roleId)?.kind === 'closed') continue;
    const key = jobKey(item.companyId, item.title);
    if (roles.has(item.roleId) || jobs.has(key)) continue;
    const reason = await strongestReason(userId, item.roleId);
    if (!reason) continue;
    jobs.add(key);
    chosen.push({ roleId: item.roleId, reason });
    if (chosen.length === PICKS_A_DAY) break;
  }
  return chosen;
}

/** Their minimum pay is private: no email says how a job compares with it. */
async function strongestReason(userId: number, roleId: number): Promise<string | null> {
  const reasons = (await getMatchForRole(userId, roleId))?.reasons ?? [];
  const [top] = topReasons(
    reasons.filter(({ kind, dimension }) => kind === 'fit' && dimension !== 'pay'),
    false,
  );
  return top?.text ?? null;
}

const oneLine = (text: string, most = 120) => {
  const line = text.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line;
};

async function sendPicks(userId: number, day: string, now: Date): Promise<boolean> {
  const picks = await standing(userId, await loadDay(userId, day));
  // All of them closed or were put aside between the pick and the email.
  if (picks.length === 0) return false;
  const person = await claimEmail(userId, day, now);
  if (!person) return false;
  const { appName, appUrl } = getConfig();
  const routes = await listPitchRoutes(
    userId,
    picks.map(({ item }) => item.roleId),
    { now },
  );
  const count = picks.length === 1 ? '1 new job' : `${picks.length} new jobs`;
  try {
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject: `${appName}: ${count} for you this morning`,
      body: [
        picks.length === 1
          ? 'This new job fits what you asked for.'
          : 'These new jobs fit what you asked for.',
        ...picks.map(({ item, reason }) =>
          [
            `${oneLine(item.title)}, ${oneLine(item.companyName)}`,
            whereText(item.cities, item.remote, item.isInIndia),
            `Why: ${reason}`,
            waitText(routes.get(item.roleId)),
            `${appUrl}/matches/${item.roleId}`,
          ]
            .filter(Boolean)
            .join('\n'),
        ),
        'You get this on weekday mornings when something new fits, because you asked for it.',
        `Stop these emails: ${appUrl}/stop-picks/${person.stopToken}`,
      ].join('\n\n'),
    });
    return true;
  } catch (error) {
    // In doubt means it may have gone out: then once is enough. Otherwise the next run tries.
    if (!(error instanceof NoticeInDoubt)) await releaseEmail(userId, day);
    getLogger().warn('picks.not_sent', { err: error });
    return false;
  }
}
