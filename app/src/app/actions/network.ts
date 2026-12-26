'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  deleteAllConnections,
  deleteConnection,
  listConnections,
  recordLinkedInOpened,
  setConnectionCompany,
  setConnectionRoleGroup,
  sortRoleGroupsWithAi,
  type ConnectionList,
  type RoleGroup,
} from '@/modules/network';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for a candidate's own connections. The session decides whose rows are
 * touched; someone else's connection, a missing one and a malformed id get one answer.
 * The list is read through an action, not a page address, so a name typed into the
 * search box never appears in a URL.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That connection was not found.');
  return id.data;
}
const refresh = () => revalidatePath('/network');

export async function listConnectionsAction(
  filter: unknown,
): Promise<ActionResult<{ list: ConnectionList }>> {
  return asCandidate('network.list_failed', async (user) => ({
    list: await listConnections(user.id, filter),
  }));
}

export async function setConnectionCompanyAction(
  ids: unknown,
  companyName: unknown,
): Promise<ActionResult<{ updated: number }>> {
  return asCandidate('network.company_failed', async (user) => {
    const result = await setConnectionCompany(user.id, ids, companyName);
    refresh();
    return result;
  });
}

export async function setConnectionRoleGroupAction(
  id: unknown,
  group: unknown,
): Promise<ActionResult> {
  return asCandidate('network.group_failed', async (user) => {
    await setConnectionRoleGroup(user.id, idOf(id), group as RoleGroup);
    refresh();
    return {};
  });
}

export async function deleteConnectionAction(id: unknown): Promise<ActionResult> {
  return asCandidate('network.delete_failed', async (user) => {
    await deleteConnection(user.id, idOf(id));
    refresh();
    return {};
  });
}

export async function deleteAllConnectionsAction(): Promise<ActionResult<{ deleted: number }>> {
  return asCandidate('network.delete_all_failed', async (user) => {
    const result = await deleteAllConnections(user.id);
    refresh();
    return result;
  });
}

/** The candidate pressed "Copy message and open LinkedIn". Rolish sent nothing. */
export async function recordLinkedInOpenedAction(id: unknown): Promise<ActionResult> {
  return asCandidate('network.opened_failed', async (user) => {
    await recordLinkedInOpened(user.id, idOf(id));
    return {};
  });
}

export async function sortRoleGroupsWithAiAction(): Promise<ActionResult<{ sorted: number }>> {
  return asCandidate('network.sort_failed', async (user) => {
    const result = await sortRoleGroupsWithAi(user.id);
    refresh();
    return result;
  });
}
