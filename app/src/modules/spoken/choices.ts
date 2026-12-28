import { isSameCompany, isSameLine, matchJob, type KnownJob } from './merge';
import { MOST, type Confirmed, type Said, type SpokenDraft, type SpokenLine } from './types';

/**
 * What the person has decided about each line so far. Pure, so that the screen only draws it.
 * Nothing is kept until they say so, and what they did not decide on is not added.
 */

/** null: not decided. */
export type Verdict = boolean | null;

export interface LineChoice {
  id: string;
  text: string;
  said: Said;
  isOwnWords: boolean;
  verdict: Verdict;
}
export interface JobChoice {
  id: string;
  /** The job on the profile the lines go under; null for a new job. */
  into: number | null;
  company: string;
  title: string;
  location: string | null;
  startYear: string;
  startMonth: number | null;
  endYear: string;
  endMonth: number | null;
  isCurrent: boolean;
  /** Null: a place for lines whose job was not said. */
  said: Said | null;
  verdict: Verdict;
  lines: LineChoice[];
}
export interface LooseChoice extends LineChoice {
  /** The id of a `JobChoice`, or "exp-12" for a job on the profile. Empty: not chosen. */
  goes: string;
}
export interface StudyChoice {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
  said: Said;
  verdict: Verdict;
}
export interface SkillChoice {
  id: string;
  name: string;
  said: Said;
  verdict: Verdict;
}
export type AboutId = 'headline' | 'location' | 'next';
export interface AboutChoice {
  id: AboutId;
  text: string;
  said: Said;
  verdict: Verdict;
}
export interface Choices {
  fullName: string;
  about: AboutChoice[];
  jobs: JobChoice[];
  loose: LooseChoice[];
  studies: StudyChoice[];
  skills: SkillChoice[];
}

/** What is on the profile now, as far as this screen compares with it. */
export interface Known {
  /** Sent back with the choices, so that a profile changed meanwhile is noticed. */
  seenAt: string;
  headline: string | null;
  location: string | null;
  jobs: KnownJob[];
  schools: string[];
  skills: string[];
}

export const intoId = (id: number) => `exp-${id}`;
const typedYear = (value: number | null) => (value === null ? '' : String(value));

/**
 * Lines the profile says already start as left out: they can still be kept.
 */
export function startChoices(draft: SpokenDraft, known: Known | null, fullName: string): Choices {
  const line = (id: string, { text, said, isOwnWords }: SpokenLine): LineChoice => ({
    id,
    text,
    said,
    isOwnWords,
    verdict: null,
  });
  const jobs: JobChoice[] = draft.jobs.map((job, at) => {
    const into = matchJob(job, known?.jobs ?? [])?.id ?? null;
    return {
      id: `job-${at}`,
      into,
      company: job.company ?? '',
      title: job.title ?? '',
      location: job.location,
      startYear: typedYear(job.startYear),
      startMonth: job.startMonth,
      endYear: typedYear(job.endYear),
      endMonth: job.endMonth,
      isCurrent: job.isCurrent,
      said: job.said,
      verdict: null,
      lines: job.lines.map((it, index) => ({
        ...line(`job-${at}-${index}`, it),
        verdict: sameThere(it.text, into, known) ? false : null,
      })),
    };
  });
  let loose: LooseChoice[] = draft.loose.map((it, at) => ({
    ...line(`loose-${at}`, it),
    goes: '',
  }));
  const places = jobs.length + (known?.jobs.length ?? 0);
  if (loose.length > 0 && places === 0) {
    // No job was named anywhere: the lines need one, so the screen asks for it.
    jobs.push({
      id: 'job-new',
      into: null,
      company: '',
      title: '',
      location: null,
      startYear: '',
      startMonth: null,
      endYear: '',
      endMonth: null,
      isCurrent: false,
      said: null,
      verdict: null,
      lines: loose.map(({ goes: _goes, ...it }) => it),
    });
    loose = [];
  }
  const about: AboutChoice[] = [];
  // A headline or a place that is on the profile stays, so there is nothing to ask.
  if (draft.headline && !known?.headline) {
    about.push({ id: 'headline', ...draft.headline, verdict: null });
  }
  if (draft.location && !known?.location) {
    about.push({ id: 'location', ...draft.location, verdict: null });
  }
  if (draft.next) about.push({ id: 'next', ...draft.next, verdict: null });
  return {
    fullName,
    about,
    jobs,
    loose,
    studies: draft.studies
      .filter(
        ({ institution }) =>
          !institution || !known?.schools.some((school) => isSameCompany(school, institution)),
      )
      .map((study, at) => ({
        id: `study-${at}`,
        institution: study.institution ?? '',
        degree: study.degree ?? '',
        fieldOfStudy: study.fieldOfStudy ?? '',
        startYear: typedYear(study.startYear),
        endYear: typedYear(study.endYear),
        said: study.said,
        verdict: null,
      })),
    skills: draft.skills
      .filter(({ name }) => !isKnownSkill(name, known))
      .map((skill, at) => ({ id: `skill-${at}`, ...skill, verdict: null })),
  };
}

const isKnownSkill = (name: string, known: Known | null) =>
  known?.skills.some((skill) => skill.trim().toLowerCase() === name.toLowerCase()) ?? false;

/** What was said and is on the profile already, to name in one line. */
export const knownAlready = (draft: SpokenDraft, known: Known | null): string[] => [
  ...draft.studies.flatMap(({ institution }) =>
    institution && known?.schools.some((school) => isSameCompany(school, institution))
      ? [institution]
      : [],
  ),
  ...draft.skills.filter(({ name }) => isKnownSkill(name, known)).map(({ name }) => name),
];

/** The line on the profile that says this already, or null. */
export const sameThere = (text: string, into: number | null, known: Known | null): string | null =>
  known?.jobs.find((job) => job.id === into)?.lines.find((line) => isSameLine(line, text)) ?? null;

const isJobKept = (choices: Choices, job: JobChoice) =>
  job.into === null &&
  (job.verdict === true ||
    job.lines.some((line) => line.verdict) ||
    choices.loose.some((line) => line.verdict && line.goes === job.id));

/** What will be added, and what still waits for a decision. */
export function countChoices(choices: Choices): {
  kept: number;
  open: number;
  /** Of the open ones, those that need a job chosen before they can be kept. */
  homeless: number;
} {
  const all = [
    ...choices.about,
    ...choices.jobs.flatMap((job) => job.lines),
    ...choices.loose,
    ...choices.studies,
    ...choices.skills,
  ];
  const newJobs = choices.jobs.filter((job) => job.into === null);
  return {
    homeless: choices.loose.filter((line) => line.verdict === null && !line.goes).length,
    kept:
      all.filter((it) => it.verdict).length +
      newJobs.filter((job) => isJobKept(choices, job)).length,
    open:
      all.filter((it) => it.verdict === null).length +
      newJobs.filter((job) => job.verdict === null && !isJobKept(choices, job)).length,
  };
}

/** Keep everything not decided on. Lines that need a job first stay open. */
export function keepRest(choices: Choices): Choices {
  const keep = <T extends { verdict: Verdict }>(it: T): T => ({
    ...it,
    verdict: it.verdict ?? true,
  });
  return {
    ...choices,
    about: choices.about.map(keep),
    jobs: choices.jobs.map((job) => ({ ...keep(job), lines: job.lines.map(keep) })),
    loose: choices.loose.map((line) => (line.goes ? keep(line) : line)),
    studies: choices.studies.map(keep),
    skills: choices.skills.map(keep),
  };
}

const LATEST_YEAR = 2100;
const yearOf = (typed: string): number | null | undefined => {
  if (!typed.trim()) return null;
  const year = Number(typed);
  return Number.isInteger(year) && year >= 1950 && year <= LATEST_YEAR ? year : undefined;
};

export type Outcome =
  | { ok: true; confirmed: Confirmed }
  /** `target`: the id of the control that settles it. */
  | { ok: false; error: string; target: string };

/** What the server is sent: only what was kept. */
export function toConfirmed(choices: Choices, known: Known | null): Outcome {
  const wrong = (error: string, target: string): Outcome => ({ ok: false, error, target });
  if (!known && !choices.fullName.trim()) return wrong('Add your name.', 'tell-name');
  const about = (id: AboutId) => {
    const choice = choices.about.find((it) => it.id === id);
    return choice?.verdict ? choice.text.trim() || null : null;
  };
  const emptied = [...choices.about, ...choices.jobs.flatMap((job) => job.lines), ...choices.loose]
    .filter((it) => it.verdict)
    .find((it) => !it.text.trim());
  if (emptied) return wrong('A line you kept is empty. Write it, or leave it out.', emptied.id);

  const jobs: Confirmed['jobs'] = [];
  for (const job of choices.jobs) {
    const lines = [...job.lines, ...choices.loose.filter((line) => line.goes === job.id)].flatMap(
      (line) => (line.verdict ? [line.text.trim()] : []),
    );
    if (job.into === null ? !isJobKept(choices, job) : lines.length === 0) continue;
    const [startYear, endYear] = [yearOf(job.startYear), yearOf(job.endYear)];
    if (job.into === null) {
      if (!job.title.trim()) return wrong('Add the job title.', `${job.id}-title`);
      if (!job.company.trim()) return wrong('Add the company.', `${job.id}-company`);
      if (startYear === undefined) return wrong('Check the start year.', `${job.id}-start`);
      if (endYear === undefined) return wrong('Check the end year.', `${job.id}-end`);
      if (!job.isCurrent && startYear && endYear && endYear < startYear) {
        return wrong('This job ends before it starts. Check the years.', `${job.id}-end`);
      }
    }
    jobs.push({
      into: job.into,
      company: job.company.trim(),
      title: job.title.trim(),
      location: job.location,
      startYear: startYear ?? null,
      startMonth: startYear ? job.startMonth : null,
      endYear: job.isCurrent ? null : (endYear ?? null),
      endMonth: job.isCurrent || !endYear ? null : job.endMonth,
      isCurrent: job.isCurrent,
      lines: lines.slice(0, MOST.lines + MOST.loose),
    });
  }
  for (const line of choices.loose) {
    if (!line.verdict || choices.jobs.some((job) => job.id === line.goes)) continue;
    const there = known?.jobs.find((job) => intoId(job.id) === line.goes);
    if (!there) return wrong('Choose the job this line belongs to.', `${line.id}-goes`);
    const same = jobs.find((job) => job.into === there.id);
    if (same) same.lines.push(line.text.trim());
    else {
      jobs.push({
        into: there.id,
        company: there.company,
        title: there.title,
        location: null,
        startYear: null,
        startMonth: null,
        endYear: null,
        endMonth: null,
        isCurrent: there.isCurrent,
        lines: [line.text.trim()],
      });
    }
  }

  const studies: Confirmed['studies'] = [];
  for (const study of choices.studies) {
    if (!study.verdict) continue;
    const [startYear, endYear] = [yearOf(study.startYear), yearOf(study.endYear)];
    if (!study.institution.trim()) {
      return wrong('Add the school or college.', `${study.id}-institution`);
    }
    if (startYear === undefined || endYear === undefined) {
      return wrong('Check the years.', `${study.id}-end`);
    }
    studies.push({
      institution: study.institution.trim(),
      degree: study.degree.trim() || null,
      fieldOfStudy: study.fieldOfStudy.trim() || null,
      startYear,
      endYear,
    });
  }
  return {
    ok: true,
    confirmed: {
      seenAt: known?.seenAt ?? null,
      fullName: choices.fullName.trim(),
      headline: about('headline'),
      location: about('location'),
      next: about('next'),
      jobs,
      studies,
      skills: choices.skills.flatMap((skill) => (skill.verdict ? [skill.name] : [])),
    },
  };
}
