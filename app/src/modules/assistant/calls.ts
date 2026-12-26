import { createHash } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { first, inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import type { CallOutcome } from './constants';
import type { Access } from './oauth';
import { withoutAddresses } from './outside-text';
import { TOOLS, type ToolAnswer } from './tools';

/**
 * Every tool call goes through here: the limits, the permission the person gave, the tool,
 * and one row saying which tool touched which records. Rows hold no content.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export interface CallResult {
  text: string;
  isError: boolean;
}

/** Count the call and record that it started, or say why it may not. */
async function begin(
  access: Access,
  tool: string,
  now: Date,
): Promise<{ callId: number } | { refusal: string }> {
  const { callsPerMinute, callsPerDay } = getConfig().mcp;
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `assistant-calls:${access.userId}`);
    const used = first(
      await tx.query<{ minute: number; day: number; noted: number }>(
        `SELECT (count(*) FILTER (WHERE outcome <> 'limited' AND created_at > $2))::int AS minute,
                (count(*) FILTER (WHERE outcome <> 'limited'))::int AS day,
                (count(*) FILTER (WHERE outcome = 'limited' AND created_at > $2))::int AS noted
           FROM assistant_calls WHERE user_id = $1 AND created_at > $3`,
        [access.userId, new Date(now.getTime() - MINUTE_MS), new Date(now.getTime() - DAY_MS)],
      ),
    ) ?? { minute: 0, day: 0, noted: 0 };
    const insert = (outcome: CallOutcome) =>
      tx.query<{ id: number }>(
        `INSERT INTO assistant_calls (user_id, oauth_grant_id, tool, outcome, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
        [access.userId, access.grantId, tool, outcome, now],
      );
    const refusal =
      used.day >= callsPerDay
        ? `Your assistants have used all ${callsPerDay} Rolish calls for 24 hours. Try again later.`
        : used.minute >= callsPerMinute
          ? `Your assistants can make ${callsPerMinute} Rolish calls a minute. Wait a minute and try again.`
          : null;
    if (refusal) {
      // Noted once a minute, so a loop cannot fill the table.
      if (used.noted === 0) await insert('limited');
      return { refusal };
    }
    return { callId: (first(await insert('started')) as { id: number }).id };
  });
}

async function finish(
  callId: number,
  outcome: CallOutcome,
  records?: ToolAnswer['records'],
): Promise<void> {
  await sqlPool().query(
    `UPDATE assistant_calls SET outcome = $2, record_type = $3, record_ids = $4, updated_at = now()
      WHERE id = $1`,
    [callId, outcome, records?.type ?? null, records?.ids.slice(0, 50) ?? []],
  );
}

const hashOf = (body: string) => createHash('sha256').update(body).digest('hex');

async function markDraft(access: Access, wrote: NonNullable<ToolAnswer['wrote']>): Promise<void> {
  await sqlPool().query(
    `INSERT INTO assistant_drafts (outreach_message_id, oauth_grant_id, body_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (outreach_message_id) DO UPDATE
       SET oauth_grant_id = EXCLUDED.oauth_grant_id, body_hash = EXCLUDED.body_hash, updated_at = now()`,
    [wrote.messageId, access.grantId, hashOf(wrote.body)],
  );
}

/** Run one tool for the person behind an access token. Never throws. */
export async function runTool(
  access: Access,
  name: string,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<CallResult> {
  const tool = TOOLS.find((one) => one.name === name);
  if (!tool) return { text: 'Rolish has no tool with that name.', isError: true };
  let callId: number | null = null;
  try {
    const begun = await begin(access, tool.name, now);
    if ('refusal' in begun) return { text: begun.refusal, isError: true };
    callId = begun.callId;
    if (tool.level === 'draft' && !access.canDraft) {
      await finish(callId, 'refused');
      return {
        text: 'This connection is not allowed to prepare drafts. The person can connect again and allow it.',
        isError: true,
      };
    }
    const answer = await tool.run(input, { userId: access.userId, now });
    if (answer.wrote) await markDraft(access, answer.wrote);
    await finish(callId, 'ok', answer.records);
    return { text: JSON.stringify(answer.data), isError: false };
  } catch (error) {
    const isRefusal = isAppError(error) && error.code !== 'internal';
    if (!isRefusal) getLogger().error('assistant.tool_failed', { tool: tool.name, err: error });
    if (callId !== null) {
      await finish(callId, isRefusal ? 'refused' : 'failed').catch((err: unknown) =>
        getLogger().error('assistant.call_not_recorded', { err }),
      );
    }
    return { text: withoutAddresses(toPublicError(error).message), isError: true };
  }
}

/**
 * Which of these messages still say exactly what an assistant saved, and which app it was.
 * Only the caller's own messages are looked at.
 */
export async function listAssistantDrafts(
  userId: number,
  messages: { id: number; body: string | null }[],
): Promise<Record<number, string>> {
  const written = messages.filter((message) => message.body !== null);
  if (written.length === 0) return {};
  const { rows } = await sqlPool().query<{ id: number; body_hash: string; name: string }>(
    `SELECT d.outreach_message_id AS id, d.body_hash, a.name
       FROM assistant_drafts d
       JOIN outreach_messages m ON m.id = d.outreach_message_id
       JOIN oauth_grants g ON g.id = d.oauth_grant_id
       JOIN oauth_clients a ON a.id = g.oauth_client_id
      WHERE m.user_id = $1 AND d.outreach_message_id = ANY($2)`,
    [userId, written.map((message) => message.id)],
  );
  return Object.fromEntries(
    rows
      .filter((row) =>
        written.some(
          (message) => message.id === row.id && hashOf(message.body as string) === row.body_hash,
        ),
      )
      .map((row) => [row.id, row.name]),
  );
}
