'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { closePerson, putPerson } from '@/modules/panel/job';
import { asCandidate, type ActionResult } from './as-candidate';

/** People on the candidate's own jobs. The session says who is acting; the module checks the job. */

const id = z.number().int().positive().max(2_147_483_647);
const text = z.string().max(600);
const personSchema = z.object({
  relation: z.enum(['hiring_manager', 'recruiter', 'founder', 'word_in']),
  name: text,
  title: text,
  profileUrl: text,
  email: text,
  note: text,
  remindOn: text,
});

const refresh = (roleId?: number) => {
  revalidatePath(roleId ? `/matches/${roleId}` : '/matches', roleId ? 'page' : 'layout');
  revalidatePath('/home');
};

export async function saveJobPersonAction(roleId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('saved_jobs.person_failed', async (user) => {
    const role = id.safeParse(roleId);
    const person = personSchema.safeParse(input);
    if (!role.success) throw errors.notFound('That job was not found.');
    if (!person.success) throw errors.validation('Check what you typed.');
    await putPerson(user.id, role.data, { ...person.data, company: '', isEmailFromPost: false });
    refresh(role.data);
    return {};
  });
}

export async function closeJobPersonAction(personId: unknown, how: unknown): Promise<ActionResult> {
  return asCandidate('saved_jobs.close_person_failed', async (user) => {
    const person = id.safeParse(personId);
    if (!person.success || (how !== 'done' && how !== 'removed')) {
      throw errors.notFound('That person was not found.');
    }
    await closePerson(user.id, { personId: person.data, how });
    refresh();
    return {};
  });
}
