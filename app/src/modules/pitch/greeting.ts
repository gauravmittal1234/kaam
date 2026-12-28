import type { DbOrTx } from '@/lib/db';
import { greetingLine, withGreeting } from './context';
import { currentVersions, loadRecipients, loadVersions, updateVersionBody } from './queries';
import { planRecipients, sizeThatDoesNotMatter } from './recipients';
import type { SizeTier } from './schema';

/**
 * Keep the program's greeting in step with who the first email goes to. Called wherever
 * that can change, which also voids the approval. An opening the candidate wrote stays.
 */
export async function regreet(
  tx: DbOrTx,
  pitchId: number,
  { sizeTier, isDirect }: { sizeTier: SizeTier | null; isDirect: boolean },
  now: Date,
): Promise<void> {
  const email = currentVersions(await loadVersions(pitchId, tx)).email;
  if (!email) return;
  const recipients = await loadRecipients(pitchId, tx);
  const size = sizeTier ?? sizeThatDoesNotMatter(recipients, isDirect);
  const to = size ? planRecipients(size, recipients, isDirect).to : null;
  const body = withGreeting(email.body, greetingLine(to?.fullName));
  if (body !== null && body !== email.body) await updateVersionBody(tx, email.id, body, now);
}
