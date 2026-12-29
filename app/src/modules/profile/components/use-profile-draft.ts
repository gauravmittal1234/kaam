'use client';

import { useId, useRef, useState } from 'react';
import { LIMITS, type ProfileInput } from '../types';
import { FIELD, listMissing, type Sources } from './review';

/** What is being written in a profile before it is saved. Every screen that edits one uses it. */

export interface Line {
  uid: string;
  ref: string | null;
  text: string;
}
export interface Job {
  uid: string;
  ref: string | null;
  company: string;
  title: string;
  location: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  isCurrent: boolean;
  highlights: Line[];
}
export interface School {
  uid: string;
  ref: string | null;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
}
export interface Skill {
  uid: string;
  ref: string | null;
  name: string;
}
export interface About {
  fullName: string;
  headline: string;
  location: string;
  summary: string;
}

const str = (value: string | number | null | undefined) => (value == null ? '' : String(value));

const isYear = (value: string) => value === '' || /^\d{4}$/.test(value);
const number = (value: string) => (value ? Number(value) : null);

const EMPTY_JOB = {
  ref: null,
  company: '',
  title: '',
  location: '',
  startMonth: '',
  startYear: '',
  endMonth: '',
  endYear: '',
  isCurrent: false,
};
const EMPTY_SCHOOL = {
  ref: null,
  institution: '',
  degree: '',
  fieldOfStudy: '',
  startYear: '',
  endYear: '',
};

/** Nothing has been typed in it. */
export const isBlankJob = (job: Job) =>
  ![job.company, job.title, job.location, job.startYear, job.endYear].some((it) => it.trim()) &&
  job.highlights.every((line) => !line.text.trim());
export const isBlankSchool = (school: School) =>
  ![school.institution, school.degree, school.fieldOfStudy, school.startYear, school.endYear].some(
    (it) => it.trim(),
  );

/** What stops it from being saved, and the control that settles it. */
export interface Trouble {
  text: string;
  target: string;
  /** The job or school it is in. */
  entry?: string;
}

/** The first thing that must be put right, or null. */
export function troubleIn(about: About, jobs: Job[], schools: School[]): Trouble | null {
  if (!about.fullName.trim()) return { text: 'Your name is needed.', target: FIELD.name };
  for (const job of jobs) {
    const badYear = !isYear(job.startYear) ? 'start' : !isYear(job.endYear) ? 'end' : null;
    if (badYear) {
      return {
        text: 'Four digits, like 2021.',
        target: FIELD.of(job.uid, badYear),
        entry: job.uid,
      };
    }
    if (!job.company.trim() || !job.title.trim()) {
      return {
        text: job.company.trim() ? 'Job title is needed.' : 'Company is needed.',
        target: FIELD.of(job.uid, job.company.trim() ? 'title' : 'first'),
        entry: job.uid,
      };
    }
  }
  for (const school of schools) {
    const badYear = !isYear(school.startYear) ? 'start' : !isYear(school.endYear) ? 'end' : null;
    if (badYear || !school.institution.trim()) {
      return {
        text: badYear ? 'Four digits, like 2021.' : 'School or college is needed.',
        target: FIELD.of(school.uid, badYear ?? 'first'),
        entry: school.uid,
      };
    }
  }
  return null;
}

export type ProfileDraft = ReturnType<typeof useProfileDraft>;

export function useProfileDraft(initial: ProfileInput, sources: Sources) {
  const formId = useId();
  const counter = useRef(0);
  const uid = () => `${formId}-${(counter.current += 1)}`;

  const [about, setAbout] = useState<About>({
    fullName: initial.fullName,
    headline: str(initial.headline),
    location: str(initial.location),
    summary: str(initial.summary),
  });
  const [jobs, setJobs] = useState<Job[]>(() =>
    (initial.experience ?? []).map((entry, index) => ({
      uid: `${formId}-e${index}`,
      ref: entry.ref ?? null,
      company: entry.company,
      title: entry.title,
      location: str(entry.location),
      startMonth: str(entry.startMonth),
      startYear: str(entry.startYear),
      endMonth: str(entry.endMonth),
      endYear: str(entry.endYear),
      isCurrent: entry.isCurrent ?? false,
      highlights: (entry.highlights ?? []).map((highlight, at) => ({
        uid: `${formId}-e${index}h${at}`,
        ref: highlight.ref ?? null,
        text: highlight.text,
      })),
    })),
  );
  const [schools, setSchools] = useState<School[]>(() =>
    (initial.education ?? []).map((entry, index) => ({
      uid: `${formId}-d${index}`,
      ref: entry.ref ?? null,
      institution: entry.institution,
      degree: str(entry.degree),
      fieldOfStudy: str(entry.fieldOfStudy),
      startYear: str(entry.startYear),
      endYear: str(entry.endYear),
    })),
  );
  const [skills, setSkills] = useState<Skill[]>(() =>
    (initial.skills ?? []).map((skill, index) => ({
      uid: `${formId}-s${index}`,
      ref: skill.ref ?? null,
      name: skill.name,
    })),
  );
  /** A skill that is typed and not added yet. */
  const [typedSkill, typeSkill] = useState('');
  /** Lines the person has said are right. Kept here only: it shortens the list to check. */
  const [agreed, setAgreed] = useState<ReadonlySet<string>>(new Set());
  const [asked, setAsked] = useState<string | null>(null);
  const trouble = troubleIn(about, jobs, schools);

  const editLines = (job: string, change: (lines: Line[]) => Line[]) =>
    setJobs((list) =>
      list.map((it) => (it.uid === job ? { ...it, highlights: change(it.highlights) } : it)),
    );

  /** Several at once when they are typed with commas. One that is there already is left out. */
  const withSkills = (typed: string): Skill[] => {
    const next = [...skills];
    for (const name of typed.split(',').map((it) => it.trim().slice(0, 80))) {
      const isThere = next.some((it) => it.name.toLowerCase() === name.toLowerCase());
      if (name && !isThere && next.length < LIMITS.skills)
        next.push({ uid: uid(), ref: null, name });
    }
    return next;
  };

  return {
    about,
    jobs,
    schools,
    skills,
    sources,
    agreed,
    agree: (...refs: (string | null)[]) =>
      setAgreed((list) => new Set([...list, ...refs.filter((ref) => ref !== null)])),
    isUnsure: (ref: string | null) => ref !== null && sources[ref] === null && !agreed.has(ref),
    listMissing: () => listMissing({ ...about, experience: jobs, education: schools, skills }),

    patchAbout: (patch: Partial<About>) => setAbout((it) => ({ ...it, ...patch })),
    patchJob: (target: string, patch: Partial<Job>) =>
      setJobs((list) => list.map((it) => (it.uid === target ? { ...it, ...patch } : it))),
    addJob: () => {
      const added = uid();
      setJobs((list) => [...list, { ...EMPTY_JOB, uid: added, highlights: [] }]);
      return added;
    },
    removeJob: (target: string) => setJobs((list) => list.filter((it) => it.uid !== target)),
    addLine: (job: string) => {
      const added = uid();
      editLines(job, (lines) => [...lines, { uid: added, ref: null, text: '' }]);
      return added;
    },
    patchLine: (job: string, target: string, text: string) =>
      editLines(job, (lines) => lines.map((it) => (it.uid === target ? { ...it, text } : it))),
    removeLine: (job: string, target: string) =>
      editLines(job, (lines) => lines.filter((it) => it.uid !== target)),
    patchSchool: (target: string, patch: Partial<School>) =>
      setSchools((list) => list.map((it) => (it.uid === target ? { ...it, ...patch } : it))),
    addSchool: () => {
      const added = uid();
      setSchools((list) => [...list, { ...EMPTY_SCHOOL, uid: added }]);
      return added;
    },
    removeSchool: (target: string) => setSchools((list) => list.filter((it) => it.uid !== target)),
    typedSkill,
    typeSkill,
    /** What stands in the box becomes a skill like the others. */
    addTypedSkill: () => {
      setSkills(withSkills(typedSkill));
      typeSkill('');
    },
    removeSkill: (target: string) => setSkills((list) => list.filter((it) => it.uid !== target)),

    /** The first thing that must be put right, or null. From then on its field says so. */
    findTrouble: (): Trouble | null => {
      setAsked(trouble?.target ?? null);
      return trouble;
    },
    /** What to say beside a control: only once they asked to go on, and until it is right. */
    errorAt: (id: string) => (asked === id && trouble?.target === id ? trouble.text : undefined),
    /** `isDone`: it is being saved, so a skill still in its box is taken along. */
    build: (isDone = false): ProfileInput => ({
      ...about,
      experience: jobs.map((job) => ({
        ref: job.ref,
        company: job.company,
        title: job.title,
        location: job.location,
        startYear: number(job.startYear),
        startMonth: job.startYear ? number(job.startMonth) : null,
        endYear: job.isCurrent ? null : number(job.endYear),
        endMonth: job.isCurrent || !job.endYear ? null : number(job.endMonth),
        isCurrent: job.isCurrent,
        highlights: job.highlights
          .filter((line) => line.text.trim() !== '')
          .map((line) => ({ ref: line.ref, text: line.text })),
      })),
      education: schools.map((school) => ({
        ref: school.ref,
        institution: school.institution,
        degree: school.degree,
        fieldOfStudy: school.fieldOfStudy,
        startYear: number(school.startYear),
        endYear: number(school.endYear),
      })),
      skills: (isDone ? withSkills(typedSkill) : skills).map((skill) => ({
        ref: skill.ref,
        name: skill.name,
      })),
    }),
  };
}

/** Put the cursor on a control, in the middle of the screen. */
export function goToField(id: string) {
  requestAnimationFrame(() => {
    const field = document.getElementById(id);
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  });
}
