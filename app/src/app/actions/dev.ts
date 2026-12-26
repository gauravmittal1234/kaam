'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { DEV_REPLY_KINDS, simulateDevReply } from '@/adapters/mail/dev-mailbox';
import { getConfig } from '@/lib/config';
import { queueReplyCheckForThread } from '@/modules/outreach';
import type { ActionResult } from './as-candidate';

/**
 * Development only: pretend the person a message went to has replied. It exists only
 * where DEV_TOOLS=1 and the mailbox is the development one; anywhere else it answers as
 * if it were not there. It writes to the development mailbox table and nothing else, so
 * the reply then arrives the way a real one would: through the mail port.
 */

const input = z.object({
  kind: z.enum(DEV_REPLY_KINDS),
  body: z.string().trim().min(1).max(4000),
});
const idSchema = z.number().int().positive().max(2_147_483_647);
const GONE: ActionResult = { ok: false, error: 'Not found.' };

export async function simulateReplyAction(sentId: unknown, value: unknown): Promise<ActionResult> {
  const config = getConfig();
  if (!config.devToolsEnabled || config.adapters.mail !== 'dev') return GONE;
  const id = idSchema.safeParse(sentId);
  const parsed = input.safeParse(value);
  if (!id.success) return GONE;
  if (!parsed.success) return { ok: false, error: 'Write the reply first.' };
  try {
    const { accountUserId, threadId } = await simulateDevReply(id.data, parsed.data);
    await queueReplyCheckForThread(accountUserId, threadId);
  } catch {
    return { ok: false, error: 'That sent message was not found.' };
  }
  revalidatePath('/dev/mailbox');
  return { ok: true };
}
