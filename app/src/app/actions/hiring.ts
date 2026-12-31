'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { clientAddress, readApplicantSearch, setApplicantSearch } from '@/lib/auth';
import { errors } from '@/lib/errors';
import {
  addCompanyWebsite,
  addNote,
  changeNote,
  APPLICATION_STAGES,
  confirmBySignIn,
  confirmWorkEmailCode,
  findForCompany,
  leaveCompany,
  letColleagueBack,
  removeColleague,
  countApplicantsThat,
  markHiringThreadSeen,
  moveStage,
  byName,
  narrowingFrom,
  postRole,
  requestWorkEmailCode,
  saveCompanyFacts,
  saveHiringProfile,
  searchWords,
  sendHiringMessage,
  setAlertsOn,
  setRoleOpen,
  undoStageMove,
  updatePostedRole,
  type StageMove,
} from '@/modules/hiring';
import type { FoundItem } from '@/components/shell/find-places';
import type { ActionResult } from './as-candidate';
import { findInvited } from '@/modules/people';
import { joinFromPitch } from '@/modules/growth';
import { asHiringUser, asVerifiedHiring } from './as-hiring';

/**
 * Server actions for the hiring side. The session decides who is acting and for which
 * company; an id from the browser only picks one of that company's records. Another
 * company's record, a missing one and a malformed id all get the same answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);

function idOf(value: unknown, message: string): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
const roleIdOf = (value: unknown) => idOf(value, 'That role was not found.');
const applicationIdOf = (value: unknown) => idOf(value, 'That application was not found.');

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw errors.validation(parsed.error.issues[0]?.message ?? message);
  return parsed.data;
}

const joinInput = z.object({
  fullName: z.string().max(200),
  jobTitle: z.string().max(200),
  companyName: z.string().max(200).optional(),
});
const requestInput = z.object({
  fullName: z.string().max(200),
  jobTitle: z.string().max(200),
  email: z.string().max(320),
  companyName: z.string().max(200).optional(),
});

function refresh(paths: string[] = []): void {
  for (const path of ['/hiring', '/hiring/roles', '/hiring/team', ...paths]) revalidatePath(path);
}

// --- account and work email --------------------------------------------------

export async function saveHiringProfileAction(input: unknown): Promise<ActionResult> {
  return asHiringUser('hiring.profile_failed', async (user) => {
    await saveHiringProfile(user, input);
    refresh(['/hiring/verify']);
    return {};
  });
}

/** Email a one-time code to a work address. The code only ever goes to that address. */
export async function requestWorkEmailCodeAction(
  input: unknown,
): Promise<
  ActionResult<{ status: 'sent'; email: string } | { status: 'needs_company'; domain: string }>
> {
  return asHiringUser('hiring.code_request_failed', async (user) =>
    requestWorkEmailCode(user, parse(requestInput, input, 'Check the form.'), {
      ip: await clientAddress(),
    }),
  );
}

/** Where to go next: the pitch they came with, when it was sent to the company they are now at. */
interface Confirmed {
  companyName: string;
  held: boolean;
  next: string | null;
}

export async function confirmWorkEmailCodeAction(code: unknown): Promise<ActionResult<Confirmed>> {
  return asHiringUser('hiring.code_confirm_failed', async (user) => {
    const text = parse(z.string().max(40), code, 'Enter the 8-digit code.');
    const result = await confirmWorkEmailCode(user, text);
    refresh(['/hiring/verify']);
    return confirmed(user.id, result);
  });
}

async function confirmed(
  userId: number,
  result: { companyName: string } | { companyName: string; held: true },
): Promise<Confirmed> {
  const held = 'held' in result;
  return {
    companyName: result.companyName,
    held,
    next: held ? null : await joinFromPitch(userId),
  };
}

/** For somebody who signed in with a code to their work address: only the rest is asked. */
export async function confirmBySignInAction(input: unknown): Promise<ActionResult<Confirmed>> {
  return asHiringUser('hiring.sign_in_confirm_failed', async (user) => {
    const result = await confirmBySignIn(user, parse(joinInput, input, 'Check the form.'));
    refresh(['/hiring/verify']);
    return confirmed(user.id, result);
  });
}

/** The website is the domain on record for their company: nothing comes from the browser. */
export async function addCompanyWebsiteAction(): Promise<ActionResult> {
  return asVerifiedHiring('hiring.website_failed', async (actor) => {
    await addCompanyWebsite(actor);
    refresh(['/hiring/verify']);
    return {};
  });
}

export async function saveCompanyFactsAction(
  input: unknown,
): Promise<ActionResult<{ isBackInReview: boolean }>> {
  return asVerifiedHiring('hiring.company_facts_failed', async (actor) => {
    const saved = await saveCompanyFacts(actor, input);
    refresh(['/hiring/verify']);
    return saved;
  });
}

export async function removeColleagueAction(userId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.colleague_failed', async (actor) => {
    await removeColleague(actor, idOf(userId, 'That person is not on your team any more.'));
    refresh(['/hiring/team']);
    return {};
  });
}

export async function letColleagueBackAction(userId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.colleague_failed', async (actor) => {
    await letColleagueBack(actor, idOf(userId, 'That person was not taken off by your team.'));
    refresh(['/hiring/team']);
    return {};
  });
}

/** The emails about waiting applicants and messages, for the one who asks. */
export async function setAlertsOnAction(isOn: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.alerts_failed', async (actor) => {
    await setAlertsOn(actor.userId, isOn === true);
    refresh(['/hiring/account']);
    return {};
  });
}

export async function leaveCompanyAction(): Promise<ActionResult> {
  return asVerifiedHiring('hiring.leave_failed', async (actor) => {
    await leaveCompany(actor);
    refresh(['/hiring/verify']);
    return {};
  });
}

const countSchema = z.object({
  roleId: z.number().int().positive().max(2_147_483_647).nullable(),
  stage: z.enum(APPLICATION_STAGES).nullable(),
  narrowing: z.array(z.tuple([z.string().max(20), z.string().max(80)])).max(20),
});

/** How many of the company's own applicants these filters would show, before they are applied. */
export async function countApplicantsAction(
  asked: unknown,
): Promise<ActionResult<{ total: number }>> {
  return asVerifiedHiring('hiring.count_failed', async (actor) => {
    const { roleId, stage, narrowing } = parse(countSchema, asked, 'Check the filters.');
    const total = await countApplicantsThat(actor, {
      roleId: roleId ?? undefined,
      stage: stage ?? undefined,
      narrowing: narrowingFrom(byName(narrowing), await readApplicantSearch()),
    });
    return { total };
  });
}

/** Kept for half an hour in this browser. What was typed is never put in an address. */
export async function searchApplicantsAction(typed: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.search_failed', async () => {
    await setApplicantSearch(searchWords(parse(z.string().max(200), typed, 'Type a name.')));
    return {};
  });
}

// --- the search in the bar -----------------------------------------------------

/** Their own applicants and roles by name. What was typed is never put in an address. */
export async function findInHiringAction(
  typed: unknown,
): Promise<ActionResult<{ found: FoundItem[] }>> {
  return asVerifiedHiring('hiring.find_failed', async (actor) => {
    const words = parse(z.string().max(100), typed, 'Type a name.');
    const [{ applicants, roles, colleagues }, invited] = await Promise.all([
      findForCompany(actor, words),
      findInvited(actor, words),
    ]);
    return {
      found: [
        ...applicants.map((item) => ({
          href: `/hiring/applications/${item.applicationId}`,
          label: item.name,
          hint: item.job ?? item.roleTitle,
          icon: 'user' as const,
        })),
        ...roles.map((role) => ({
          href: `/hiring/roles/${role.roleId}`,
          label: role.title,
          hint: `${role.isOpen ? 'Role' : 'Closed role'}${role.place ? `, ${role.place}` : ''}`,
          icon: 'briefcase' as const,
        })),
        ...invited.map((item) => ({
          href: `/hiring/people/invitations?open=${item.invitationId}`,
          label: item.name,
          hint: `Invited for ${item.roleTitle}`,
          icon: 'user' as const,
        })),
        ...colleagues.map((item) => ({
          href: '/hiring/team',
          label: item.name,
          hint: item.jobTitle ? `Your team, ${item.jobTitle}` : 'Your team',
          icon: 'people' as const,
        })),
      ],
    };
  });
}

// --- roles -------------------------------------------------------------------

export async function postRoleAction(input: unknown): Promise<ActionResult<{ roleId: number }>> {
  return asVerifiedHiring('hiring.role_post_failed', async (actor) => {
    const { roleId } = await postRole(actor, input);
    refresh();
    return { roleId };
  });
}

export async function updateRoleAction(roleId: unknown, input: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.role_edit_failed', async (actor) => {
    const id = roleIdOf(roleId);
    await updatePostedRole(actor, id, input);
    refresh([`/hiring/roles/${id}`]);
    return {};
  });
}

export async function setRoleOpenAction(roleId: unknown, isOpen: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.role_open_failed', async (actor) => {
    const id = roleIdOf(roleId);
    await setRoleOpen(actor, id, parse(z.boolean(), isOpen, 'Choose open or closed.'));
    refresh([`/hiring/roles/${id}`]);
    return {};
  });
}

// --- applications ------------------------------------------------------------

export async function moveStageAction(
  applicationId: unknown,
  stage: unknown,
  note?: unknown,
): Promise<ActionResult<{ move: StageMove }>> {
  return asVerifiedHiring('hiring.stage_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    const move = await moveStage(actor, id, stage, { isUndoable: true, note });
    refresh([`/hiring/applications/${id}`]);
    return { move };
  });
}

/** Take back a move the candidate has not been told of yet. */
export async function undoStageMoveAction(
  applicationId: unknown,
  from: unknown,
  to: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('hiring.stage_undo_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    await undoStageMove(actor, id, { from, to });
    refresh([`/hiring/applications/${id}`]);
    return {};
  });
}

export async function addNoteAction(applicationId: unknown, body: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.note_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    await addNote(actor, id, body);
    refresh([`/hiring/applications/${id}`]);
    return {};
  });
}

/** Null takes the note away. */
export async function changeNoteAction(
  applicationId: unknown,
  noteId: unknown,
  body: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('hiring.note_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    await changeNote(actor, id, idOf(noteId, 'That note was not found.'), body);
    refresh([`/hiring/applications/${id}`]);
    return {};
  });
}

export async function sendHiringMessageAction(
  applicationId: unknown,
  body: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('hiring.message_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    await sendHiringMessage(actor, id, body);
    refresh([`/hiring/applications/${id}`]);
    return {};
  });
}

export async function markHiringThreadSeenAction(applicationId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('hiring.seen_failed', async (actor) => {
    const id = applicationIdOf(applicationId);
    await markHiringThreadSeen(actor, id);
    refresh([`/hiring/applications/${id}`]);
    return {};
  });
}
