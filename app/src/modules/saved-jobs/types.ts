import { z } from 'zod';

/** Shapes and limits for where a job was saved from and the people on it. Safe in client components. */

export const PEOPLE_PER_JOB = 10;
export const PERSON_NOTE = 500;

export const RELATIONS = ['hiring_manager', 'recruiter', 'founder', 'word_in'] as const;
export type Relation = (typeof RELATIONS)[number];
export const RELATION_LABEL: Record<Relation, string> = {
  hiring_manager: 'Hiring manager',
  recruiter: 'Recruiter',
  founder: 'Founder',
  word_in: 'Can put in a word',
};
export const relationSchema = z.enum(RELATIONS, { error: 'Choose who they are for this job.' });

/** Where the candidate found a job. All of it is untrusted text. */
export interface JobSource {
  /** "Naukri", or the address of a site without a known name. */
  site: string;
  url: string | null;
  /** Saved from somebody's hiring post, not from a job page. */
  isPost: boolean;
  /** How the post says to apply, in its own words. */
  howToApply: string | null;
}

export interface JobPerson {
  id: number;
  roleId: number;
  relation: Relation;
  name: string;
  title: string | null;
  company: string | null;
  profileUrl: string | null;
  email: string | null;
  note: string | null;
  /** YYYY-MM-DD, a day in India. */
  remindOn: string | null;
  isDone: boolean;
}

export interface DuePerson extends JobPerson {
  roleTitle: string;
  companyName: string;
}

/** "Naukri" is saved from; a hiring post is a post on a site. */
export const savedFromText = (source: Pick<JobSource, 'site' | 'isPost'>): string =>
  source.isPost ? `Saved from a post on ${source.site}` : `Saved from ${source.site}`;
