/**
 * What a candidate keeps with a job they found themselves: the site or the hiring post it came
 * from, and the people on it (who hires for it, who may put in a word). It is theirs alone: no
 * hiring team, group or connected assistant reads it. Other modules import from here only.
 */
import { z } from 'zod';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { indiaDate, isDay } from '@/lib/india-time';
import { readInput, typedText } from '@/lib/typed-text';
import { isPlainHttpsLink } from '@/lib/web-link';
import {
  closePerson,
  countPeople,
  findSamePerson,
  insertPerson,
  loadDuePeople,
  loadPeople,
  mergePerson,
  putSource,
} from './queries';
import {
  PEOPLE_PER_JOB,
  PERSON_NOTE,
  relationSchema,
  type DuePerson,
  type JobPerson,
} from './types';

export {
  findRoleSavedFrom,
  loadPeopleAt as listPeopleWithProfile,
  loadPeopleToWriteTo as listPeopleToWriteTo,
  loadSources as getJobSources,
} from './queries';
export {
  RELATION_LABEL,
  RELATIONS,
  savedFromText,
  type DuePerson,
  type JobPerson,
  type JobSource,
  type Relation,
} from './types';

const line = (max: number, what: string) =>
  typedText(max, what).transform((text) => text.replace(/\s+/g, ' ') || null);

const sourceSchema = z.object({
  site: line(60, 'the name of the site').pipe(z.string('Say which site it is from.')),
  url: z
    .string()
    .max(1000)
    .nullable()
    .transform((url) => (url && isPlainHttpsLink(url) ? url : null)),
  isPost: z.boolean(),
  howToApply: typedText(600, 'how to apply').transform((text) => text || null),
});

/** Keep where a job was found. The caller has checked that the job is theirs to see. */
export async function saveJobSource(
  userId: number,
  roleId: number,
  input: z.input<typeof sourceSchema>,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await putSource(userId, roleId, readInput(sourceSchema, input), now);
}

/** Letters in any script, as a pitch's own list of people wants them. */
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const EMAIL =
  /^[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

const personSchema = z.object({
  relation: relationSchema,
  name: typedText(120, 'the name')
    .transform((text) => text.replace(/\s+/g, ' '))
    .pipe(z.string().min(2, 'Add their name.').regex(NAME, 'Enter the name using letters only.')),
  title: line(200, 'the job title').nullish(),
  company: line(200, 'the company').nullish(),
  profileUrl: z.string().max(400).nullish(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(255)
    .refine((text) => text === '' || EMAIL.test(text), 'Check the email address.')
    .nullish(),
  isEmailFromPost: z.boolean().default(false),
  note: typedText(PERSON_NOTE, 'the note')
    .transform((text) => text || null)
    .nullish(),
  remindOn: z
    .string()
    .refine((text) => text === '' || isDay(text), 'Check the day of the reminder.')
    .nullish(),
});
export type PersonInput = z.input<typeof personSchema>;

/**
 * Put somebody on a job, or bring the one who is on it up to date. The caller has checked that
 * the job is theirs, the profile address, and that the email address may be written to.
 */
export async function savePersonOnJob(
  userId: number,
  roleId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ personId: number; isNew: boolean }> {
  const typed = readInput(personSchema, input);
  const remindOn = typed.remindOn || null;
  if (remindOn && remindOn < indiaDate(now)) {
    throw errors.validation('That day has passed. Choose today or later.');
  }
  const email = typed.email || null;
  const row = {
    relation: typed.relation,
    name: typed.name,
    title: typed.title ?? null,
    company: typed.company ?? null,
    profileUrl: typed.profileUrl || null,
    email,
    emailSource: email ? (typed.isEmailFromPost ? 'job_post' : 'candidate') : null,
    note: typed.note ?? null,
    remindOn,
  } as const;
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `job-people:${userId}:${roleId}`);
    const same = await findSamePerson(tx, userId, roleId, row);
    if (same !== null) {
      await mergePerson(tx, same, row, now);
      return { personId: same, isNew: false };
    }
    if ((await countPeople(tx, userId, roleId)) >= PEOPLE_PER_JOB) {
      throw errors.conflict(`A job can hold ${PEOPLE_PER_JOB} people. Remove one first.`);
    }
    return { personId: await insertPerson(tx, userId, roleId, row, now), isNew: true };
  });
}

export async function listPeopleOnJob(userId: number, roleId: number): Promise<JobPerson[]> {
  return loadPeople(userId, [roleId]);
}

/** The jobs among these that already have somebody who hires for them, or a founder, on them. */
export async function findJobsWithManager(
  userId: number,
  roleIds: number[],
): Promise<ReadonlySet<number>> {
  const people = await loadPeople(userId, roleIds);
  return new Set(
    people
      .filter(({ relation }) => relation === 'hiring_manager' || relation === 'founder')
      .map(({ roleId }) => roleId),
  );
}

/** Whose day has come, the oldest first. */
export async function listDuePeople(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<DuePerson[]> {
  return loadDuePeople(userId, indiaDate(now));
}

/** 'done': the reminder is over and they stay on the job. 'removed': they are off it. */
export async function closeJobPerson(
  userId: number,
  personId: number,
  how: 'done' | 'removed',
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (!(await closePerson(userId, personId, how, now))) {
    throw errors.notFound('That person was not found.');
  }
}
