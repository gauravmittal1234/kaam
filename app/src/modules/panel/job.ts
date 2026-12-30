import { errors } from '@/lib/errors';
import { getShownRate, rateText } from '@/modules/answers';
import { getCompanyStanding } from '@/modules/hiring';
import { getCatalogue, plainTitle } from '@/modules/job-search';
import {
  getMatchForRole,
  getMatchOrScore,
  setMatchState,
  type MatchReason,
} from '@/modules/matching';
import { markApplied, undoApplied } from '@/modules/outreach';
import {
  getAppliedForRoles,
  getPitchIdsForRoles,
  isDoNotContact,
  listPitches,
} from '@/modules/pitch';
import { STATUS_LABEL } from '@/modules/pitch/format';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { addJob, CAUTION_TEXT, lookOver, readLink, readPay, weighJob } from '@/modules/reach';
import { findSharedRole, getRole } from '@/modules/roles';
import {
  closeJobPerson,
  findRoleSavedFrom,
  getJobSources,
  listPeopleOnJob,
  savedFromText,
  saveJobSource,
  savePersonOnJob,
} from '@/modules/saved-jobs';
import { LIMITS, type JobDraft, type JobView, type PersonDraft } from './contract';
import { knownAt, profileAddress } from './network';
import { jobOut, personOut } from './shape';

/**
 * A job beside the person's own profile. What the panel sends was read from a page: it is
 * text from outside, checked again here, and it is never given to an AI by anything below.
 */

const same = (one: string, other: string) => plainTitle(one) === plainTitle(other);

/** The words of the page and what stands beside them on it, as one text to match against. */
const textOf = (job: JobDraft) => {
  const stated = job.experience.trim();
  return stated && !job.description.toLowerCase().includes(stated.toLowerCase())
    ? `Experience: ${stated}\n\n${job.description}`
    : job.description;
};

/** Pay that Rolish cannot read stays in the text: it never stands in the way of saving. */
function toSave(job: JobDraft) {
  const isPayRead = job.pay !== '' && readPay(job.pay) !== null;
  const text = textOf(job);
  return {
    title: job.title,
    company: job.company,
    places: job.places,
    workMode: job.workMode,
    jobType: job.jobType,
    pay: isPayRead ? job.pay : '',
    description:
      job.pay && !isPayRead && !text.includes(job.pay) ? `Pay: ${job.pay}\n\n${text}` : text,
    link: linkOf(job.link) ?? linkOf(job.source.url) ?? '',
  };
}

/** A link that can be kept with a job, or null. */
function linkOf(text: string): string | null {
  if (!text) return null;
  const link = readLink(text);
  return link.kind === 'invalid' || link.kind === 'chat' ? null : link.url;
}

/** The job in Rolish that this page is, by where it was saved from or by its link. */
async function roleOf(userId: number, job: JobDraft): Promise<number | null> {
  const page = linkOf(job.source.url);
  if (page) {
    const saved = await findRoleSavedFrom(userId, page);
    if (saved !== null) return saved;
  }
  for (const text of [job.link, job.source.url]) {
    const link = text ? readLink(text) : null;
    if (!link || link.kind === 'invalid' || link.kind === 'chat') continue;
    const shared = await findSharedRole({
      applyUrl: link.url,
      ...(link.kind === 'board' && link.jobId
        ? { board: { provider: link.provider, token: link.token, externalId: link.jobId } }
        : {}),
    });
    if (shared !== null) return shared;
  }
  return null;
}

/** An open job on Rolish with this title at this company, when the link does not settle it. */
async function alikeOf(companyId: number | null, title: string): Promise<JobView['alike']> {
  if (companyId === null || !title) return null;
  const found = (await getCatalogue()).open.find(
    (job) => job.companyId === companyId && same(job.title, title),
  );
  return found
    ? jobOut({ roleId: found.id, title: found.title, companyName: found.companyName })
    : null;
}

async function companyOf(companyId: number | null): Promise<JobView['company']> {
  if (companyId === null) return null;
  const [catalogue, rate, standing] = await Promise.all([
    getCatalogue(),
    getShownRate(companyId),
    getCompanyStanding(companyId),
  ]);
  return {
    companyId: standing?.isReviewed ? companyId : null,
    openJobs: catalogue.open.filter((job) => job.companyId === companyId).length,
    answers: rate ? rateText(rate) : null,
  };
}

/** Outside for pay says something of the private minimum: only their own browser is told. */
const fitOut = (
  match: { score: number; isOutsidePreferences: boolean; reasons: MatchReason[] } | null,
): JobView['fit'] =>
  match && {
    score: Math.round(match.score),
    isOutside: match.isOutsidePreferences,
    reasons: match.reasons.slice(0, 12).map(({ kind, text }) => ({ kind, text })),
  };

async function noFitFor(userId: number): Promise<JobView['noFit']> {
  if (!(await getConfirmedProfile(userId))) return 'no_profile';
  return (await getPreferences(userId)).isSaved ? 'little_text' : 'no_preferences';
}

const warningsIn = (text: string): Pick<JobView, 'cautions' | 'closedLine'> => {
  const { cautions, closedLine } = lookOver(text);
  return {
    cautions: cautions.map(({ kind, quote }) => ({ ...CAUTION_TEXT[kind], quote })),
    closedLine,
  };
};

/** One of the caller's jobs, or any open job on Rolish. Anyone else's is the same as none. */
export async function openJob(userId: number, roleId: number): Promise<JobView> {
  const role = await getRole(roleId, userId);
  const isListed = role?.isPrivate || (await getCatalogue()).byId.has(roleId);
  const match = role ? await getMatchOrScore(userId, roleId) : null;
  if (!role || (!isListed && !match)) throw errors.notFound('That job is no longer in Rolish.');
  const [sources, applied, pitchIds, people, known, company] = await Promise.all([
    getJobSources(userId, [roleId]),
    getAppliedForRoles(userId, [roleId]),
    getPitchIdsForRoles(userId, [roleId]),
    listPeopleOnJob(userId, roleId),
    knownAt(userId, role.isPrivate ? null : role.companyId, role.companyName),
    companyOf(role.companyId),
  ]);
  const source = sources.get(roleId);
  const own = applied.get(roleId);
  const pitchId = pitchIds.get(roleId);
  const pitch =
    pitchId === undefined ? null : (await listPitches(userId)).find(({ id }) => id === pitchId);
  const hasGone = Boolean(pitch?.sentAt || pitch?.selfSent);
  return {
    job: {
      roleId,
      title: role.title,
      company: role.companyName,
      state: match?.state ?? 'new',
      isOwn: role.isPrivate,
      isOpen: role.isOpen,
      savedFrom: source ? savedFromText(source) : null,
      applied: own ? { on: own.on, site: own.site } : null,
      pitch: pitch
        ? { id: pitch.id, label: hasGone ? 'Sent' : STATUS_LABEL[pitch.status], hasGone }
        : null,
      people: people.map(personOut),
    },
    alike: null,
    fit: fitOut(match),
    noFit: match ? null : await noFitFor(userId),
    known,
    company,
    // Rolish reads the boards of companies it has reviewed: only a job they found is looked over.
    ...(role.isPrivate ? warningsIn(role.descriptionText) : { cautions: [], closedLine: null }),
  };
}

/** What Rolish knows of a job on a page before anything is saved. Nothing is kept. */
export async function lookAtJob(userId: number, job: JobDraft): Promise<JobView> {
  const known = await roleOf(userId, job);
  if (known !== null) return openJob(userId, known);
  const text = toSave(job);
  const isEnough =
    text.description.length >= LIMITS.minJobText &&
    text.title.trim().length >= 2 &&
    text.company.trim().length >= 2;
  const weighed = isEnough ? await weighJob(userId, text) : { match: null, companyId: null };
  return {
    job: null,
    alike: await alikeOf(weighed.companyId, text.title),
    fit: fitOut(weighed.match),
    noFit: weighed.match ? null : await noFitFor(userId),
    known: await knownAt(userId, weighed.companyId, text.company),
    company: await companyOf(weighed.companyId),
    ...warningsIn(text.description),
  };
}

/**
 * Keep a job from a page, among their saved ones and with where it came from. A job that is on
 * Rolish already is saved as that one: it never becomes a second.
 */
export async function saveJob(
  userId: number,
  { job, poster }: { job: JobDraft; poster: PersonDraft | null },
): Promise<JobView> {
  // Before anything is written: a wrong name must not leave a job half saved.
  if (poster) await checkPerson(poster);
  const known = await roleOf(userId, job);
  const roleId = known ?? (await addJob(userId, toSave(job))).roleId;
  const before = await getMatchForRole(userId, roleId);
  if (before?.state !== 'saved') await setMatchState(userId, roleId, 'saved');
  await saveJobSource(userId, roleId, { ...job.source, url: linkOf(job.source.url) });
  if (poster) await putPerson(userId, roleId, poster);
  return openJob(userId, roleId);
}

export async function setState(
  userId: number,
  roleId: number,
  state: 'saved' | 'dismissed' | 'new',
): Promise<JobView> {
  await setMatchState(userId, roleId, state);
  return openJob(userId, roleId);
}

/** They applied on the site itself. `on` null: they did not after all. */
export async function setApplied(
  userId: number,
  { roleId, on, site }: { roleId: number; on: string | null; site: string },
): Promise<JobView> {
  await openJob(userId, roleId);
  if (on === null) {
    const applied = (await getAppliedForRoles(userId, [roleId])).get(roleId);
    if (!applied) throw errors.notFound('That application was not found.');
    await undoApplied(userId, applied.pitchId);
  } else {
    const role = await getRole(roleId, userId);
    if (!role) throw errors.notFound('That job is no longer in Rolish.');
    await markApplied(userId, { id: role.id, companyId: role.companyId }, { on, site });
  }
  return openJob(userId, roleId);
}

/** What a person's profile and address have to pass, wherever they were read. */
async function checkPerson(person: PersonDraft): Promise<{ profileUrl: string | null }> {
  if (person.email && (await isDoNotContact(person.email))) {
    throw errors.validation('This address asked not to be written to. Save the person without it.');
  }
  return { profileUrl: person.profileUrl ? profileAddress(person.profileUrl) : null };
}

export async function putPerson(
  userId: number,
  roleId: number,
  person: PersonDraft,
): Promise<JobView> {
  await openJob(userId, roleId);
  const { profileUrl } = await checkPerson(person);
  await savePersonOnJob(userId, roleId, { ...person, profileUrl });
  return openJob(userId, roleId);
}

export async function closePerson(
  userId: number,
  { personId, how }: { personId: number; how: 'done' | 'removed' },
): Promise<{ done: true }> {
  await closeJobPerson(userId, personId, how);
  return { done: true };
}
