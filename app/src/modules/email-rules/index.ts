import { inSqlTransaction, lockKey, sqlPool } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getConfirmedProfile } from '@/modules/profile';
import {
  MAX_RULE_CHARS,
  MAX_RULES,
  signOffAsked,
  signOffChoices,
  signOffFor,
  wordsNeverToUse,
} from './rules';

/**
 * Up to ten short standing rules the candidate writes for their pitch emails, follow-ups and
 * replies. They go along with the AI calls that are made anyway, and what the program can
 * check by itself is checked each time a draft is shown.
 */

export { brokenRules, MAX_RULE_CHARS, MAX_RULES, rulesPrompt, signOffFor } from './rules';
export type { BrokenRule } from './rules';

export interface EmailRule {
  id: number;
  body: string;
  /** Words Rolish itself looks for in each draft. */
  neverWords: string[];
  /** The name it makes emails end with. Null for any other rule, and when it is not theirs. */
  signsAs: string | null;
}

async function loadRows(userId: number): Promise<{ id: number; body: string }[]> {
  const { rows } = await sqlPool().query<{ id: number; body: string }>(
    'SELECT id, body FROM email_rules WHERE user_id = $1 ORDER BY id',
    [userId],
  );
  return rows;
}

/** The rules as text, oldest first. */
export async function getEmailRules(userId: number): Promise<string[]> {
  return (await loadRows(userId)).map((row) => row.body);
}

export async function listEmailRules(userId: number): Promise<EmailRule[]> {
  const rows = await loadRows(userId);
  const profile = rows.length > 0 ? await getConfirmedProfile(userId) : null;
  return rows.map(({ id, body }) => {
    const asked = signOffAsked(body);
    const name = asked && profile ? signOffFor(profile.fullName, [body]) : null;
    return {
      id,
      body,
      neverWords: wordsNeverToUse(body),
      signsAs: name && name.toLowerCase() === asked?.toLowerCase() ? name : null,
    };
  });
}

export async function addEmailRule(userId: number, input: unknown): Promise<EmailRule[]> {
  const body =
    typeof input === 'string'
      ? input
          .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : '';
  if (!body) throw errors.validation('Write the rule first.');
  if (body.length > MAX_RULE_CHARS)
    throw errors.validation(`Keep a rule under ${MAX_RULE_CHARS} characters.`);
  if (signOffAsked(body) !== null) {
    const profile = await getConfirmedProfile(userId);
    const names = profile ? signOffChoices(profile.fullName) : [];
    if (!names.some((name) => name.toLowerCase() === signOffAsked(body)?.toLowerCase()))
      throw errors.validation(
        `Your emails end with your name and nothing else. Write “Sign off as ${names.join('” or “Sign off as ')}”.`,
      );
  }
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `email-rules:${userId}`);
    const { rows } = await tx.query<{ body: string }>(
      'SELECT body FROM email_rules WHERE user_id = $1',
      [userId],
    );
    if (rows.some((row) => row.body.toLowerCase() === body.toLowerCase()))
      throw errors.conflict('You have that rule already.');
    if (signOffAsked(body) !== null && rows.some((row) => signOffAsked(row.body) !== null))
      throw errors.conflict('You have a rule for how to sign off. Remove it first.');
    if (rows.length >= MAX_RULES)
      throw errors.conflict(`You have ${MAX_RULES} rules, which is the most. Remove one first.`);
    await tx.query('INSERT INTO email_rules (user_id, body) VALUES ($1, $2)', [userId, body]);
  });
  return listEmailRules(userId);
}

/** Removing one that is gone already is fine. */
export async function removeEmailRule(userId: number, id: unknown): Promise<EmailRule[]> {
  if (!Number.isSafeInteger(id) || Number(id) < 1 || Number(id) > 2_147_483_647)
    throw errors.notFound('That rule was not found.');
  await sqlPool().query('DELETE FROM email_rules WHERE id = $1 AND user_id = $2', [id, userId]);
  return listEmailRules(userId);
}
