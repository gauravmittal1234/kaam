/**
 * Offers. A hiring team records what it is offering for an application; the candidate
 * accepts or declines exactly those terms. A candidate can also keep a record of an
 * offer from elsewhere, which no company can see. Nothing here reads a candidate's own
 * pay or preferences. Other modules and routes import from here only.
 *
 * Both sides lock the application first and the offer second, so they take turns.
 */
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { askToNotify, notifyWithLeave } from '@/modules/application-notices';
import {
  callOffInterviews,
  hasOpenInterviews,
  moveStageForward,
  notifyHiringTeam,
  openReplies,
  withCompanyApplication,
  withOwnApplication,
  type HiringActor,
} from '@/modules/hiring';
import { followStage, listCurrentApplications, sameApplication } from '@/modules/outreach';
import { doubtsOf, postedTerms } from './doubts';
import { readChoices, readOffer, readOutsideOffer, type OfferChoices } from './input';
import {
  countOutside,
  insertOffer,
  inTransaction,
  loadApplicationIdOf,
  loadForApplication,
  loadOwn,
  loadOwnForPitch,
  loadOwnOne,
  loadOwnPitch,
  loadStanding,
  lockKey,
  lockOffer,
  updateOffer,
  loadOutsidePitchId,
  updateOutside,
} from './queries';
import {
  isSameOffer,
  MAX_OFFERS_PER_APPLICATION,
  OUTSIDE_PER_CANDIDATE,
  type OfferStatus,
  type OwnOffer,
  type TeamOffer,
} from './types';

export { breakdownOf, NOT_A_CONTRACT, offerMoney } from './types';
export { postedTerms, type PostedTerms } from './doubts';
export type { OfferChoices } from './input';
export type { Breakdown, Offer, OfferTerms, OwnOffer, TeamOffer } from './types';

interface Clock {
  now?: Date;
}
const NOT_FOUND = 'That offer was not found.';

/** Amounts are never written to the audit log. */
async function audit(tx: DbOrTx, actorUserId: number, action: string, offerId: number) {
  await recordAudit(
    { actorUserId, action: `offer.${action}`, subjectType: 'offer', subjectId: offerId },
    tx,
  );
}

// --- the hiring team -------------------------------------------------------------

/**
 * Record an offer. To change the terms of an open one, name it in `replaces`: the old
 * terms are kept as they were and can no longer be accepted.
 *
 * Two things are never decided for the team: figures that look like a slip (`doubtsOf`), and
 * interviews that are still to come. Each is refused until `choices` says what is meant.
 */
export async function makeOffer(
  actor: HiringActor,
  applicationId: number,
  input: unknown,
  {
    now = new Date(),
    replaces,
    choices,
  }: Clock & { replaces?: number; choices?: OfferChoices } = {},
): Promise<{ offerId: number }> {
  const terms = readOffer(input, now);
  const { meant, interviews } = readChoices(choices ?? {});
  const made = await withCompanyApplication(actor, applicationId, async (tx, application) => {
    if (application.stage === 'hired' || application.stage === 'not_moving_forward') {
      throw errors.conflict('This application is closed. Move it back to a stage first.');
    }
    const { total, live } = await loadStanding(tx, applicationId);
    if (live?.status === 'accepted') {
      throw errors.conflict('The candidate has accepted an offer. Talk to them in Messages.');
    }
    if ((live?.id ?? null) !== (replaces ?? null)) {
      throw errors.conflict('This offer has changed since you opened it. Reload and check it.');
    }
    if (total >= MAX_OFFERS_PER_APPLICATION) {
      throw errors.conflict('This application has as many offers as Rolish can hold.');
    }
    const current = live ? await lockOffer(tx, applicationId, live.id) : null;
    if (current && isSameOffer(current, terms)) {
      throw errors.validation('These are the terms they already have. Change something first.');
    }
    const doubt = doubtsOf(terms, { posted: postedTerms(application), current }).find(
      ({ key }) => !meant.includes(key),
    );
    if (doubt) throw errors.validation(`${doubt.text} Confirm that you mean it.`);
    if (interviews === null && (await hasOpenInterviews(tx, applicationId, now))) {
      throw errors.conflict(
        'An interview with them is still open. Choose whether to keep or cancel it.',
      );
    }
    if (live) await updateOffer(tx, live.id, { status: 'replaced' }, now);
    const offerId = await insertOffer(tx, {
      ...terms,
      source: 'rolish',
      applicationId,
      companyId: application.companyId,
      companyName: application.companyName,
      roleTitle: application.roleTitle,
      candidateUserId: application.candidateUserId,
      pitchId: application.pitchId,
      madeByUserId: actor.userId,
      createdAt: now,
      updatedAt: now,
    });
    await openReplies(tx, applicationId, now);
    await moveStageForward(tx, application, 'offer', actor.userId, now);
    await followStage(tx, application.candidateUserId, application.pitchId, 'offer', now);
    await audit(tx, actor.userId, live ? 'changed' : 'made', offerId);
    const off =
      interviews === 'cancel'
        ? await callOffInterviews(tx, applicationId, actor.userId, 'offer_made', now)
        : null;
    return {
      offerId,
      candidateUserId: application.candidateUserId,
      isChange: live !== null,
      off: off?.notice ?? '',
      leave: await askToNotify(tx, applicationId, { now, isTimeLost: off?.isBooked }),
    };
  });
  await notifyWithLeave(made.leave, made.candidateUserId, {
    subject: made.isChange ? 'a hiring team changed its offer' : 'a hiring team made you an offer',
    body: `${
      made.isChange
        ? 'A hiring team has changed the terms of its offer. The earlier terms no longer stand. Open it to read the new ones.'
        : 'A hiring team has recorded an offer for you. Open it to read the terms. It is not a signed contract.'
    } ${made.off}`.trim(),
    path: `/offers/${made.offerId}`,
  });
  return { offerId: made.offerId };
}

export async function withdrawOffer(
  actor: HiringActor,
  offerId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const applicationId = await loadApplicationIdOf(offerId, { companyId: actor.companyId });
  if (applicationId === null) throw errors.notFound(NOT_FOUND);
  const withdrawn = await withCompanyApplication(actor, applicationId, async (tx, found) => {
    const offer = await lockOffer(tx, applicationId, offerId);
    if (!offer) throw errors.notFound(NOT_FOUND);
    if (offer.status !== 'open') throw errors.conflict(CLOSED_FOR_TEAM[offer.status]);
    await updateOffer(tx, offerId, { status: 'withdrawn' }, now);
    await audit(tx, actor.userId, 'withdrawn', offerId);
    return {
      candidateUserId: found.candidateUserId,
      leave: await askToNotify(tx, applicationId, { now }),
    };
  });
  await notifyWithLeave(withdrawn.leave, withdrawn.candidateUserId, {
    subject: 'a hiring team withdrew an offer',
    body: 'A hiring team has withdrawn an offer. Open Rolish to see which one.',
    path: `/offers/${offerId}`,
  });
}
const CLOSED_FOR_TEAM: Record<Exclude<OfferStatus, 'open'>, string> = {
  accepted: 'The candidate has accepted this offer. Talk to them in Messages.',
  declined: 'The candidate has already declined this offer.',
  withdrawn: 'This offer was already withdrawn.',
  replaced: 'These terms were already replaced by newer ones.',
};

/** Every offer made for one application, the live one first. Empty for another company's. */
export async function listOffersForApplication(
  actor: HiringActor,
  applicationId: number,
  { now = new Date() }: Clock = {},
): Promise<TeamOffer[]> {
  return loadForApplication(actor.companyId, applicationId, now);
}

// --- the candidate ---------------------------------------------------------------

/**
 * Accept or decline one offer: exactly the terms with this id. Accepting tells the
 * company; it signs nothing and does not mark anyone as hired.
 */
export async function answerOffer(
  userId: number,
  offerId: number,
  answer: 'accepted' | 'declined',
  { now = new Date() }: Clock = {},
): Promise<void> {
  const applicationId = await loadApplicationIdOf(offerId, { candidateUserId: userId });
  if (applicationId === null) throw errors.notFound(NOT_FOUND);
  const answered = await withOwnApplication(userId, applicationId, async (tx, application) => {
    const offer = await lockOffer(tx, applicationId, offerId);
    if (!offer) throw errors.notFound(NOT_FOUND);
    // A second press on the same button.
    if (offer.status === answer) return null;
    if (offer.status !== 'open') throw errors.conflict(CLOSED_FOR_CANDIDATE[offer.status]);
    if (answer === 'accepted') {
      if (!application.isCompanyReviewed) {
        throw errors.conflict(
          'This offer is on hold while Rolish checks the company’s details. You can still decline it.',
        );
      }
      if (application.stage === 'not_moving_forward') {
        throw errors.conflict('The hiring team has closed this application. Ask them about it.');
      }
      if (offer.answerBy !== null && offer.answerBy < indiaDate(now)) {
        throw errors.conflict('The answer-by date has passed. Ask the hiring team to renew it.');
      }
    }
    await updateOffer(tx, offerId, { status: answer, answeredAt: now }, now);
    await audit(tx, userId, answer, offerId);
    return offer;
  });
  if (!answered) return;
  const isTold = await notifyHiringTeam(
    { companyId: answered.companyId as number, userId: answered.madeByUserId as number },
    {
      subject: `a candidate ${answer} your offer`,
      body:
        answer === 'accepted'
          ? 'A candidate has accepted your offer on Rolish. Nothing is signed yet: send them your letter or contract.'
          : 'A candidate has declined your offer on Rolish. Open the application to see which one.',
      path: `/hiring/applications/${applicationId}`,
    },
  );
  // The answer stands either way. The offer page says so when it reached nobody.
  if (isTold) await inTransaction((tx) => updateOffer(tx, offerId, { teamToldAt: now }, now));
}

/** Where an offer stands inside a caller's transaction that has locked its application. */
export async function loadOfferStatus(
  tx: DbOrTx,
  applicationId: number,
  offerId: number,
): Promise<OwnOffer['status']> {
  const offer = await lockOffer(tx, applicationId, offerId);
  if (!offer) throw errors.notFound('That offer was not found.');
  return offer.status;
}
const CLOSED_FOR_CANDIDATE: Record<Exclude<OfferStatus, 'open'>, string> = {
  accepted: 'You have already accepted this offer. Write to the hiring team if that has changed.',
  declined: 'You have already declined this offer. Write to the hiring team if that has changed.',
  withdrawn: 'The hiring team has withdrawn this offer.',
  replaced: 'These terms were replaced by a newer offer. Read that one first.',
};

/** Every offer of the caller, made here or typed in. The live ones first. */
export async function listOwnOffers(
  userId: number,
  { now = new Date(), pitchId }: Clock & { pitchId?: number } = {},
): Promise<OwnOffer[]> {
  return pitchId === undefined ? loadOwn(userId, now) : loadOwnForPitch(userId, pitchId, now);
}

/** One of the caller's own offers. Null for anyone else's and for none. */
export async function getOwnOffer(
  userId: number,
  offerId: number,
  { now = new Date() }: Clock = {},
): Promise<OwnOffer | null> {
  return loadOwnOne(userId, offerId, now);
}

// --- offers from outside Rolish --------------------------------------------------

async function outsideValues(tx: DbOrTx, userId: number, input: unknown) {
  const { pitchId: chosen, ...typed } = readOutsideOffer(input);
  // Never a second row for an application that is here: the same company and role is it.
  const same =
    chosen === undefined ? sameApplication(await listCurrentApplications(userId), typed) : null;
  const pitchId = chosen ?? same?.pitchId;
  const pitch = pitchId === undefined ? null : await loadOwnPitch(tx, userId, pitchId);
  if (pitchId !== undefined && !pitch) throw errors.notFound('That pitch was not found.');
  return { ...typed, ...pitch, pitchId: pitchId ?? null };
}

/** The application it was put with, chosen or found. */
type Joined = { pitchId: number; companyName: string };
const joinedOf = (values: { pitchId: number | null; companyName: string }): Joined | null =>
  values.pitchId === null ? null : { pitchId: values.pitchId, companyName: values.companyName };

/** Keep a record of an offer from elsewhere. Only the candidate ever sees it. */
export async function addOutsideOffer(
  userId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ offerId: number; joined: Joined | null }> {
  return inTransaction(async (tx) => {
    await lockKey(tx, `outside-offers:${userId}`);
    if ((await countOutside(tx, userId)) >= OUTSIDE_PER_CANDIDATE) {
      throw errors.conflict(`You can keep ${OUTSIDE_PER_CANDIDATE} of these. Remove one first.`);
    }
    const values = await outsideValues(tx, userId, input);
    const offerId = await insertOffer(tx, {
      ...values,
      source: 'outside',
      candidateUserId: userId,
      createdAt: now,
      updatedAt: now,
    });
    if (values.pitchId) await followStage(tx, userId, values.pitchId, 'offer', now);
    await audit(tx, userId, 'added', offerId);
    return { offerId, joined: joinedOf(values) };
  });
}

export async function updateOutsideOffer(
  userId: number,
  offerId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ joined: Joined | null }> {
  return inTransaction(async (tx) => {
    const before = await loadOutsidePitchId(tx, userId, offerId);
    const values = await outsideValues(tx, userId, input);
    if (!(await updateOutside(tx, userId, offerId, values, now))) throw errors.notFound(NOT_FOUND);
    // Only when it is put there now: a stage they set back themselves stays.
    if (values.pitchId && values.pitchId !== before) {
      await followStage(tx, userId, values.pitchId, 'offer', now);
    }
    return { joined: joinedOf(values) };
  });
}

/** One that stood alone belongs to this application after all. What was typed stays as it is. */
export async function joinOutsideOffer(
  userId: number,
  offerId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    if (!(await loadOwnPitch(tx, userId, pitchId))) throw errors.notFound(NOT_FOUND);
    if (!(await updateOutside(tx, userId, offerId, { pitchId }, now))) {
      throw errors.notFound(NOT_FOUND);
    }
    await followStage(tx, userId, pitchId, 'offer', now);
  });
}

export async function removeOutsideOffer(userId: number, offerId: number): Promise<void> {
  const now = new Date();
  await inTransaction(async (tx) => {
    if (!(await updateOutside(tx, userId, offerId, { deletedAt: now }, now))) {
      throw errors.notFound(NOT_FOUND);
    }
    await audit(tx, userId, 'removed', offerId);
  });
}
