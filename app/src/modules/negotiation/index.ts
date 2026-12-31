/**
 * Help with an offer, for the candidate only: how it stands against what postings state
 * and against their own minimum, what to ask about, and a counter to edit and send. No
 * hiring-side code may import this module. Other modules import from here only.
 */
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { HOME_CURRENCY } from '@/lib/currencies';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { readInput, typedText } from '@/lib/typed-text';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { sendCandidateMessage } from '@/modules/hiring';
import { getOwnOffer, loadOfferStatus, type OwnOffer } from '@/modules/offers';
import { getPayView, type PayView } from '@/modules/pay';
import { compareWithOwnMinimum, getConfirmedProfile } from '@/modules/profile';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { isSameWork, payForOffer, postedTimes } from './compare';
import { writeAsk } from './draft';
import {
  countDraftsSince,
  insertCounter,
  inTransaction,
  loadCounter,
  loadRoleOfPitch,
  lockCounters,
  updateCounter,
} from './queries';
import {
  COUNTER_LIMIT,
  DRAFTS_PER_DAY,
  ESOP_QUESTIONS,
  REASONS_LIMIT,
  TERMS_QUESTIONS,
  type AgainstRange,
  type OfferHelp,
  type OfferQuestion,
} from './types';
import { composeCounter, payFactsFor } from './words';

export type { AgainstGoal, AgainstRange, Counter, OfferHelp, OfferQuestion } from './types';

interface Clock {
  now?: Date;
}
const NOT_FOUND = 'That offer was not found.';
const DAY_MS = 86_400_000;

async function ownOffer(userId: number, offerId: number, now: Date): Promise<OwnOffer> {
  const offer = await getOwnOffer(userId, offerId, { now });
  if (!offer) throw errors.notFound(NOT_FOUND);
  return offer;
}
function assertOpen(offer: Pick<OwnOffer, 'status'>): void {
  if (offer.status === 'open') return;
  throw errors.conflict(
    offer.status === 'replaced'
      ? 'The hiring team has changed these terms. Read the newer offer first.'
      : 'This offer is no longer open. You can still write to the hiring team in Messages.',
  );
}

async function payFor(userId: number, offer: OwnOffer, now: Date): Promise<PayView | null> {
  // Postings are compared in rupees, and nothing here is converted.
  if (offer.currency !== HOME_CURRENCY) return null;
  const roleId = offer.pitchId === null ? null : await loadRoleOfPitch(userId, offer.pitchId);
  const pay = roleId === null ? null : await getPayView(userId, roleId, { now });
  return pay && payForOffer(offer, pay);
}

const questionsFor = (offer: OwnOffer): OfferQuestion[] => [
  ...(offer.esopText ? ESOP_QUESTIONS : []),
  ...TERMS_QUESTIONS[offer.engagement === 'full_time' ? 'full_time' : 'rate'],
];

function against(amount: number, low: number | null, high: number | null): AgainstRange | null {
  if (low !== null && amount < low) return 'below';
  if (high !== null && amount > high) return 'above';
  // "Up to" and "From" say where one end is, not that this is inside.
  return low === null || high === null ? null : 'within';
}

/** Everything the offer page shows beyond the offer itself. Null for anyone else's offer. */
export async function getOfferHelp(
  userId: number,
  offerId: number,
  { now = new Date() }: Clock = {},
): Promise<OfferHelp | null> {
  const offer = await getOwnOffer(userId, offerId, { now });
  if (!offer) return null;
  const [pay, counter, profile] = await Promise.all([
    payFor(userId, offer, now),
    loadCounter(userId, offerId),
    getConfirmedProfile(userId),
  ]);
  // A rate is only ever set against the same kind of rate, and a year's pay against a year's.
  const isFullTime = offer.engagement === 'full_time';
  const amount = isFullTime ? offer.fixedYearly : offer.rate;
  const period = isFullTime ? 'year' : offer.ratePeriod;
  const posted = pay?.posted;
  const times = postedTimes(offer, pay);
  const scaled = (figure: number | null) => (figure === null ? null : figure * (times ?? 1));
  const similar = pay?.range?.period === period ? pay.range : null;
  return {
    offer,
    pay,
    isSameWork: pay === null || isSameWork(offer, pay),
    againstPosting:
      amount !== null && posted && times !== null
        ? against(amount, scaled(posted.min), scaled(posted.max))
        : null,
    againstSimilar:
      amount !== null && pay?.range?.period === period && pay.range
        ? against(amount, pay.range.lowInr, pay.range.highInr)
        : null,
    goal:
      isFullTime && offer.fixedYearly !== null && offer.currency === HOME_CURRENCY
        ? await compareWithOwnMinimum(userId, offer.fixedYearly)
        : null,
    postedRange:
      posted && times !== null ? { low: scaled(posted.min), high: scaled(posted.max) } : null,
    similarRange: similar ? { low: similar.lowInr, high: similar.highInr } : null,
    payFacts: payFactsFor(offer, pay),
    name: profile?.fullName ?? null,
    questions: questionsFor(offer),
    counter: counter && {
      body: counter.body,
      isAiDraft: counter.isAiDraft,
      savedAt: counter.updatedAt,
      sentAt: counter.sentAt,
    },
    sendsTo: offer.source === 'rolish' ? 'thread' : null,
  };
}

const ask = (what: string) =>
  z
    .number({ message: `Enter ${what} in whole rupees.` })
    .int(`Enter ${what} in whole rupees.`)
    .positive(`Enter ${what} in whole rupees.`)
    .max(1_000_000_000, `Check ${what}: it is over ₹100 crore.`)
    .nullable();
const askSchema = z.strictObject(
  {
    fixedYearly: ask('the fixed pay you want'),
    joiningBonus: ask('the joining bonus you want'),
    rate: ask('the rate you want'),
    reasons: typedText(REASONS_LIMIT, 'your reasons'),
    questions: z.array(z.string()).max(20),
  },
  { message: 'Check what you typed and try again.' },
);

const spentForToday = () =>
  errors.conflict(
    'Rolish has reached its limit of AI work for today. Write the message yourself, or come back after midnight.',
  );

/**
 * Draft a counter from what the candidate chose. Nothing is sent. When the AI is away or
 * its answer cannot be read, this says so and any earlier draft stays.
 */
export async function draftCounter(
  userId: number,
  offerId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const offer = await ownOffer(userId, offerId, now);
  const { questions: keys, ...asks } = readInput(askSchema, input);
  assertOpen(offer);
  if (offer.currency !== HOME_CURRENCY)
    throw errors.validation('Rolish writes this message for offers in rupees only.');
  const known = questionsFor(offer);
  const questions = known.filter((question) => keys.includes(question.key));
  if (questions.length !== new Set(keys).size) {
    throw errors.validation('Check the questions you chose and try again.');
  }
  if (offer.engagement === 'full_time' ? asks.rate : (asks.fixedYearly ?? asks.joiningBonus)) {
    throw errors.validation(
      offer.engagement === 'full_time'
        ? 'This is a full-time offer: ask for pay by the year.'
        : 'This offer has a rate: ask for a different rate.',
    );
  }
  for (const [wanted, offered] of [
    [asks.fixedYearly, offer.fixedYearly],
    [asks.joiningBonus, offer.joiningBonus],
    [asks.rate, offer.rate],
  ]) {
    if (wanted && offered && wanted <= offered) {
      throw errors.validation('Ask for more than what is already offered, or leave it empty.');
    }
  }
  const hasAsk = Boolean(asks.fixedYearly || asks.joiningBonus || asks.rate);
  if (!hasAsk && questions.length === 0) {
    throw errors.validation('Enter what you want to ask for, or choose a question.');
  }
  const profile = await getConfirmedProfile(userId);
  const name = profile?.fullName ?? null;

  if (!hasAsk) {
    await inTransaction((tx) =>
      insertCounter(tx, {
        userId,
        offerId,
        isAiDraft: false,
        body: composeCounter(null, questions, name),
        createdAt: now,
        updatedAt: now,
      }),
    );
    return;
  }
  if (!(await hasAiBudgetFor('offers.counter_draft'))) throw spentForToday();
  // Counted before the call, so that many presses at once cannot pass the limit.
  const counterId = await inTransaction(async (tx) => {
    await lockCounters(tx, userId);
    const today = await countDraftsSince(tx, userId, new Date(now.getTime() - DAY_MS));
    if (today >= DRAFTS_PER_DAY) {
      throw errors.rateLimited(
        `You can ask for ${DRAFTS_PER_DAY} drafts a day. Write the message yourself, or come back tomorrow.`,
      );
    }
    return insertCounter(tx, { userId, offerId, isAiDraft: true, createdAt: now, updatedAt: now });
  });
  let sentences: string;
  try {
    sentences = await writeAsk(getPorts().llm, offer, await payFor(userId, offer, now), asks);
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    getLogger().warn('offers.counter_not_drafted', { userId, offerId, kind: error.kind });
    if (error.kind === 'over_budget') throw spentForToday();
    throw errors.conflict(
      'The AI could not write a draft just now. Try again in a minute, or write it yourself.',
    );
  }
  const body = composeCounter(sentences, questions, name).slice(0, COUNTER_LIMIT);
  await inTransaction((tx) => updateCounter(tx, counterId, { body }, now));
}

const bodySchema = typedText(COUNTER_LIMIT, 'the message').pipe(
  z.string().min(1, 'Write the message first.'),
);

/** Keep what the candidate wrote. A counter already sent stays as it was: this starts another. */
export async function saveCounter(
  userId: number,
  offerId: number,
  text: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  await ownOffer(userId, offerId, now);
  const body = readInput(bodySchema, text);
  await inTransaction(async (tx) => {
    await lockCounters(tx, userId);
    const current = await loadCounter(userId, offerId, tx);
    if (current && !current.sentAt) await updateCounter(tx, current.id, { body }, now);
    else {
      await insertCounter(tx, {
        userId,
        offerId,
        body,
        isAiDraft: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  });
}

/** Send exactly this text to the hiring team, in the thread on Rolish. Only ever on the candidate's press. */
export async function sendCounter(
  userId: number,
  offerId: number,
  text: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const offer = await ownOffer(userId, offerId, now);
  const body = readInput(bodySchema, text);
  if (offer.applicationId === null) {
    throw errors.conflict(
      'This offer came from outside Rolish. Copy the message and send it yourself.',
    );
  }
  assertOpen(offer);
  // Marked as sent first: a second press finds it, and a failure below unmarks it.
  const counterId = await inTransaction(async (tx) => {
    await lockCounters(tx, userId);
    const current = await loadCounter(userId, offerId, tx);
    if (current?.sentAt && current.body === body) {
      throw errors.conflict('You have already sent this message.');
    }
    if (current && !current.sentAt) {
      await updateCounter(tx, current.id, { body, sentAt: now }, now);
      return current.id;
    }
    return insertCounter(tx, {
      userId,
      offerId,
      body,
      isAiDraft: false,
      sentAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });
  try {
    const { applicationId } = offer;
    await sendCandidateMessage(userId, applicationId, body, {
      now,
      // Asked again once the application is locked: the team may have changed the terms.
      check: async (tx) =>
        assertOpen({ status: await loadOfferStatus(tx, applicationId, offerId) }),
    });
  } catch (error) {
    await inTransaction((tx) => updateCounter(tx, counterId, { sentAt: null }, now));
    throw error;
  }
  await recordAudit({
    actorUserId: userId,
    action: 'offer.countered',
    subjectType: 'offer',
    subjectId: offerId,
  });
}
