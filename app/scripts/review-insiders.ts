import { closeDb } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  adjustSession,
  liftSuspension,
  listInsiderReports,
  listWaitingSessions,
  releaseHoldByStaff,
  resolveInsiderReport,
  settleSessionByStaff,
  suspendInsider,
} from '@/modules/insiders';
import { formatPaise } from '@/modules/insiders/constants';

/**
 * `npm run review:insiders`: where a person at Rolish handles reports about insider
 * sessions, and refunds, without the staff desk (/staff). Every change leaves an audit record
 * under the name in ROLISH_STAFF.
 *
 *   npm run review:insiders                                      open reports, and sessions waiting for a decision
 *   npm run review:insiders -- all                               closed ones too
 *   npm run review:insiders -- settle <session id> <what happened>
 *   npm run review:insiders -- release <session id>              let go of a time whose payment cannot be checked
 *   npm run review:insiders -- adjust <session id> <refund ₹> <payout ₹>   the new totals
 *   npm run review:insiders -- close <report id> no_action|action_taken
 *   npm run review:insiders -- suspend <insider id> <reason>
 *   npm run review:insiders -- unsuspend <insider id>
 *
 * Whoever can run this has the database's address and password: that is the permission.
 */

const CAUSES = ['completed', 'candidate_no_show', 'insider_no_show', 'rolish_cancelled'] as const;
const RESOLUTIONS = ['no_action', 'action_taken'] as const;

const USAGE = `Usage:
  npm run review:insiders [-- all]
  npm run review:insiders -- settle <session id> ${CAUSES.join('|')}
  npm run review:insiders -- release <session id>
  npm run review:insiders -- adjust <session id> <refund in rupees> <payout in rupees>
  npm run review:insiders -- close <report id> ${RESOLUTIONS.join('|')}
  npm run review:insiders -- suspend <insider id> <reason>
  npm run review:insiders -- unsuspend <insider id>
Set ROLISH_STAFF to your name before any change.`;

const say = (line = '') => process.stdout.write(`${line}\n`);
/** Reports are typed by strangers: no control characters may reach the terminal. */
const safe = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, ' ');
const whole = (text: string | undefined): number | null =>
  text && /^\d{1,9}$/.test(text) ? Number(text) : null;

const line = (row: object): string =>
  Object.entries(row)
    .filter(([, value]) => value !== null && value !== '')
    .map(([name, value]) => {
      const text = value instanceof Date ? value.toISOString() : String(value);
      return `${name} ${safe(text)}`;
    })
    .join('  ');

async function list(includeResolved: boolean): Promise<void> {
  const reports = await listInsiderReports({ includeResolved });
  say(`${includeResolved ? 'Reports' : 'Open reports'}: ${reports.length}`);
  for (const report of reports) say(`  ${line(report)}`);
  const waiting = await listWaitingSessions();
  say(`Sessions waiting for a decision: ${waiting.length}`);
  for (const session of waiting) say(`  ${line(session)}`);
}

async function run(args: string[]): Promise<boolean> {
  const [command, first, second, third] = args;
  if (!command || command === 'all') {
    await list(command === 'all');
    return true;
  }
  const id = whole(first);
  if (!id) return false;
  const by = process.env.ROLISH_STAFF ?? '';
  if (command === 'settle') {
    const cause = CAUSES.find((value) => value === second);
    if (!cause) return false;
    const { refundPaise, payoutPaise } = await settleSessionByStaff(id, cause, { by });
    say(
      `Session ${id}: ${cause}. Refund ${formatPaise(refundPaise)}, payout ${formatPaise(payoutPaise)}. Test entries: no money moved.`,
    );
    return true;
  }
  if (command === 'release') {
    await releaseHoldByStaff(id, { by });
    say(`Session ${id} is let go. A payment found later goes back in full.`);
    return true;
  }
  if (command === 'adjust') {
    const refund = whole(second);
    const payout = whole(third);
    if (refund === null || payout === null) return false;
    await adjustSession(id, { refundPaise: refund * 100, payoutPaise: payout * 100 }, { by });
    say(`Session ${id}: refund ₹${refund} and payout ₹${payout} in total. No money moved.`);
    return true;
  }
  if (command === 'close') {
    const resolution = RESOLUTIONS.find((value) => value === second);
    if (!resolution) return false;
    await resolveInsiderReport(id, { by, resolution });
    say(`Report ${id} is closed: ${resolution}.`);
    return true;
  }
  if (command === 'suspend') {
    const { cancelled } = await suspendInsider(id, { by, reason: args.slice(2).join(' ') });
    say(`Insider ${id} is suspended. Sessions cancelled with a full refund: ${cancelled}.`);
    return true;
  }
  if (command === 'unsuspend') {
    await liftSuspension(id, { by });
    say(`Insider ${id} is no longer suspended.`);
    return true;
  }
  return false;
}

run(process.argv.slice(2))
  .then((understood) => {
    if (understood) return;
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 1;
  })
  .catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof AppError || error instanceof Error ? error.message : 'It failed.'}\n`,
    );
    process.exitCode = 1;
  })
  .finally(() => closeDb());
