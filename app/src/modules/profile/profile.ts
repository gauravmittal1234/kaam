import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { setDisplayName } from '@/modules/accounts';
import { getPorts } from '@/ports/registry';
import { isNeeded, uncheckedIn, withoutLines, type CheckAnswers } from './checks';
import {
  getOwnResumeFile,
  loadConfirmedCandidateIds,
  loadProfile,
  writeCheckProgress,
  writeProfile,
  type ProfileWrite,
} from './queries';
import type { ItemOrigin } from './schema';
import {
  checkProgressSchema,
  firstIssue,
  profileInputSchema,
  resumeDraftSchema,
  type ConfirmedProfile,
  type ProfileData,
  type ProfileInput,
  type Provenance,
  type ResumeDraft,
} from './types';

/**
 * The candidate's confirmed profile: confirming a draft, typing one in by hand,
 * editing, and reading it back.
 */

/** The confirmed profile, or null until the candidate has confirmed one. Never contains pay. */
export async function getConfirmedProfile(userId: number): Promise<ConfirmedProfile | null> {
  return loadProfile(userId);
}

/** Candidates who have a confirmed profile: the people matches are worked out for. */
export async function listConfirmedCandidateIds(): Promise<number[]> {
  return loadConfirmedCandidateIds();
}

/** The plain text of the resume behind the confirmed profile, if it came from one. */
export async function getConfirmedResumeText(userId: number): Promise<string | null> {
  const profile = await loadProfile(userId);
  if (!profile?.resumeFileId) return null;
  const file = await getOwnResumeFile(userId, profile.resumeFileId);
  if (!file?.confirmedAt || !file.textStorageKey) return null;
  const bytes = await getPorts().storage.get(file.textStorageKey);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

/** The draft as form input, each item pointing back at the draft item it came from. */
export function draftToInput(draft: ResumeDraft): ProfileInput {
  return {
    fullName: draft.fullName?.value ?? '',
    headline: draft.headline?.value ?? null,
    location: draft.location?.value ?? null,
    summary: draft.summary?.value ?? null,
    experience: draft.experience.map(({ key, source: _source, highlights, ...entry }) => ({
      ...entry,
      ref: key,
      highlights: highlights.map((highlight) => ({ ref: highlight.key, text: highlight.text })),
    })),
    education: draft.education.map(({ key, source: _source, ...entry }) => ({
      ...entry,
      ref: key,
    })),
    skills: draft.skills.map((skill) => ({ ref: skill.key, name: skill.name })),
  };
}

/**
 * Where each draft item came from, by item reference: the resume quote, or null when
 * the item was read from the resume but its place could not be found.
 */
export function draftSources(draft: ResumeDraft): Record<string, string | null> {
  const sources: Record<string, string | null> = {};
  for (const name of ['fullName', 'headline', 'location', 'summary'] as const) {
    const field = draft[name];
    if (field) sources[name] = field.source;
  }
  for (const entry of draft.experience) {
    sources[entry.key] = entry.source;
    for (const highlight of entry.highlights) sources[highlight.key] = highlight.source;
  }
  for (const entry of draft.education) sources[entry.key] = entry.source;
  for (const skill of draft.skills) sources[skill.key] = skill.source;
  return sources;
}

/** A confirmed profile as form input, each item pointing at its saved row, with its sources. */
export function profileToForm(profile: ConfirmedProfile): {
  input: ProfileInput;
  sources: Record<string, string | null>;
} {
  const sources: Record<string, string | null> = {};
  const note = (ref: string, item: { origin: ItemOrigin; sourceQuote: string | null }) => {
    // A line without its place was asked about before it was confirmed. It is not asked twice.
    if (item.origin === 'resume' && item.sourceQuote) sources[ref] = item.sourceQuote;
    return ref;
  };
  const input: ProfileInput = {
    fullName: profile.fullName,
    headline: profile.headline,
    location: profile.location,
    summary: profile.summary,
    experience: profile.experience.map((entry) => ({
      ref: note(`exp-${entry.id}`, entry),
      company: entry.company,
      title: entry.title,
      location: entry.location,
      startYear: entry.startYear,
      startMonth: entry.startMonth,
      endYear: entry.endYear,
      endMonth: entry.endMonth,
      isCurrent: entry.isCurrent,
      highlights: entry.highlights.map((highlight) => ({
        ref: note(`hl-${highlight.id}`, highlight),
        text: highlight.text,
      })),
    })),
    education: profile.education.map((entry) => ({
      ref: note(`edu-${entry.id}`, entry),
      institution: entry.institution,
      degree: entry.degree,
      fieldOfStudy: entry.fieldOfStudy,
      startYear: entry.startYear,
      endYear: entry.endYear,
    })),
    skills: profile.skills.map((skill) => ({
      ref: note(`skill-${skill.id}`, skill),
      name: skill.name,
    })),
  };
  return { input, sources };
}

/** What an item looked like before the candidate touched it. */
interface Baseline {
  signature: string;
  origin: ItemOrigin;
  sourceQuote: string | null;
}

const sign = (...parts: unknown[]) => JSON.stringify(parts);
const signExperience = (entry: {
  company: string;
  title: string;
  location: string | null;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
  isCurrent: boolean;
}) =>
  sign(
    'exp',
    entry.company,
    entry.title,
    entry.location,
    entry.startYear,
    entry.startMonth,
    entry.endYear,
    entry.endMonth,
    entry.isCurrent,
  );
const signEducation = (entry: {
  institution: string;
  degree: string | null;
  fieldOfStudy: string | null;
  startYear: number | null;
  endYear: number | null;
}) =>
  sign('edu', entry.institution, entry.degree, entry.fieldOfStudy, entry.startYear, entry.endYear);
const signHighlight = (text: string) => sign('hl', text);
const signSkill = (name: string) => sign('skill', name);

function baselineFromDraft(draft: ResumeDraft): Map<string, Baseline> {
  const map = new Map<string, Baseline>();
  const add = (key: string, signature: string, sourceQuote: string | null) =>
    map.set(key, { signature, origin: 'resume', sourceQuote });
  for (const entry of draft.experience) {
    add(entry.key, signExperience(entry), entry.source);
    for (const highlight of entry.highlights) {
      add(highlight.key, signHighlight(highlight.text), highlight.source);
    }
  }
  for (const entry of draft.education) add(entry.key, signEducation(entry), entry.source);
  for (const skill of draft.skills) add(skill.key, signSkill(skill.name), skill.source);
  return map;
}

function baselineFromProfile(profile: ConfirmedProfile): Map<string, Baseline> {
  const map = new Map<string, Baseline>();
  const add = (key: string, signature: string, item: Provenance) =>
    map.set(key, { signature, origin: item.origin, sourceQuote: item.sourceQuote });
  for (const entry of profile.experience) {
    add(`exp-${entry.id}`, signExperience(entry), entry);
    for (const highlight of entry.highlights) {
      add(`hl-${highlight.id}`, signHighlight(highlight.text), highlight);
    }
  }
  for (const entry of profile.education) add(`edu-${entry.id}`, signEducation(entry), entry);
  for (const skill of profile.skills) add(`skill-${skill.id}`, signSkill(skill.name), skill);
  return map;
}

/**
 * Decide each item's origin on the server. An item keeps its earlier origin only when
 * it points at a real earlier item of the same kind and is unchanged; a changed item
 * becomes the candidate's own but keeps the quote it started from; anything else is
 * the candidate's own with no quote. A reference can be used once.
 */
function withProvenance(data: ProfileData, baseline: Map<string, Baseline>): ProfileWrite {
  const used = new Set<string>();
  const resolve = (ref: string | null | undefined, signature: string): Provenance => {
    const known = ref ? baseline.get(ref) : undefined;
    const sameKind = known && known.signature.slice(0, 6) === signature.slice(0, 6);
    if (!ref || !known || !sameKind || used.has(ref)) {
      return { origin: 'candidate', sourceQuote: null };
    }
    used.add(ref);
    return known.signature === signature
      ? { origin: known.origin, sourceQuote: known.sourceQuote }
      : { origin: 'candidate', sourceQuote: known.sourceQuote };
  };

  const seenSkills = new Set<string>();
  return {
    header: {
      fullName: data.fullName,
      headline: data.headline,
      location: data.location,
      summary: data.summary,
    },
    fromResumeFileId: null,
    experience: data.experience.map(({ ref, highlights, ...entry }) => ({
      ...entry,
      ...resolve(ref, signExperience(entry)),
      highlights: highlights.map((highlight) => ({
        text: highlight.text,
        ...resolve(highlight.ref, signHighlight(highlight.text)),
      })),
    })),
    education: data.education.map(({ ref, ...entry }) => ({
      ...entry,
      ...resolve(ref, signEducation(entry)),
    })),
    skills: data.skills
      .filter((skill) => {
        const folded = skill.name.toLowerCase();
        if (seenSkills.has(folded)) return false;
        seenSkills.add(folded);
        return true;
      })
      .map((skill) => ({ name: skill.name, ...resolve(skill.ref, signSkill(skill.name)) })),
  };
}

/** Keep how far the person got with checking a draft, so that they can leave and come back. */
export async function saveCheckProgress(
  userId: number,
  resumeFileId: number,
  progress: unknown,
): Promise<void> {
  const parsed = checkProgressSchema.safeParse(progress);
  if (!parsed.success) throw errors.validation('That could not be kept.');
  if (!(await writeCheckProgress(userId, resumeFileId, parsed.data))) throw errors.notFound();
}

/**
 * The part of a draft that may become a profile: every line that was not found in the resume has
 * to have been checked, rewritten or left out. This is the check that counts; the screen only
 * makes it easy to pass.
 */
function settleDraft(
  data: ProfileData,
  draft: ResumeDraft,
  answers: CheckAnswers,
  isRestLeftOut: boolean,
): { data: ProfileData; leftOut: number } {
  const read = { input: draftToInput(draft), sources: draftSources(draft) };
  const open = uncheckedIn(data, read, answers);
  if (open.some(isNeeded)) throw errors.validation('Check your name first. It cannot be left out.');
  if (open.length > 0 && !isRestLeftOut) {
    throw errors.validation(
      open.length === 1
        ? 'One line is still to be checked.'
        : `${open.length} lines are still to be checked.`,
    );
  }
  const out = new Set([...open, ...Object.keys(answers).filter((ref) => answers[ref] === 'out')]);
  return { data: withoutLines(data, read, out), leftOut: out.size };
}

/**
 * Save the candidate's profile. With `fromResumeFileId` this confirms the draft read
 * from that resume (which must be the caller's own, read successfully and not yet
 * confirmed). Without it, this edits the existing profile, or creates one typed in by hand.
 * A line of the draft that was not found in the resume must have been answered in `check`, or
 * nothing is saved; `isRestLeftOut` is the person's word to leave out what they did not check.
 * With `onlyOver` nothing is saved if the profile was changed after that moment.
 */
export async function saveProfile(
  userId: number,
  input: unknown,
  options: {
    fromResumeFileId?: number;
    check?: { answers: CheckAnswers; isRestLeftOut?: boolean };
    onlyOver?: Date;
  },
): Promise<ConfirmedProfile> {
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) throw errors.validation(firstIssue(parsed.error));

  let { data } = parsed;
  let leftOut = 0;
  let baseline: Map<string, Baseline>;
  if (options.fromResumeFileId !== undefined) {
    const file = await getOwnResumeFile(userId, options.fromResumeFileId);
    const draft = resumeDraftSchema.safeParse(file?.parsedDraft);
    if (!file || file.confirmedAt || file.parseStatus !== 'parsed' || !draft.success) {
      throw errors.notFound();
    }
    baseline = baselineFromDraft(draft.data);
    ({ data, leftOut } = settleDraft(
      data,
      draft.data,
      options.check?.answers ?? {},
      options.check?.isRestLeftOut ?? false,
    ));
  } else {
    const existing = await loadProfile(userId);
    baseline = existing ? baselineFromProfile(existing) : new Map();
  }

  const write = withProvenance(data, baseline);
  write.fromResumeFileId = options.fromResumeFileId ?? null;
  const { created, discardedKeys } = await writeProfile(userId, write, undefined, options.onlyOver);
  await setDisplayName(userId, write.header.fullName);

  const { storage } = getPorts();
  for (const key of discardedKeys) {
    await storage.remove(key).catch((error: unknown) => {
      getLogger().warn('resume.file_not_removed', { err: error });
    });
  }
  await recordAudit({
    actorUserId: userId,
    action: created || write.fromResumeFileId !== null ? 'profile.confirmed' : 'profile.updated',
    subjectType: 'candidate_profile',
    detail: {
      fromResume: write.fromResumeFileId !== null,
      experience: write.experience.length,
      education: write.education.length,
      skills: write.skills.length,
      ...(leftOut > 0 ? { leftOut } : {}),
    },
  });

  const saved = await loadProfile(userId);
  if (!saved) throw errors.internal('Profile was not saved.');
  return saved;
}
