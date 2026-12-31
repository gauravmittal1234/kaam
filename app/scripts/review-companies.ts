import { closeDb } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  HOLD_REASONS,
  holdCompany,
  liftCompanyHold,
  listCompaniesOnHold,
} from '@/modules/companies';
import {
  getCompanyStanding,
  HELD_DECISIONS,
  listCompaniesToReview,
  listDoubtfulDomains,
  markCompanyReviewed,
  resolveHeldCompany,
  type HeldDecision,
} from '@/modules/hiring';

/**
 * `npm run review:companies`: the place where a person at Rolish reviews companies that
 * hiring users added, without the staff desk (/staff). Every change leaves an audit record.
 *
 *   npm run review:companies                             what is waiting
 *   npm run review:companies -- approve <company id> <name> [website]
 *                                                        this company is who it says it is
 *   npm run review:companies -- hold <company id> <reason>  stop any company, whoever added it
 *   npm run review:companies -- lift <company id>        end the hold
 *   npm run review:companies -- held <held id> attached  the same company as the one here
 *   npm run review:companies -- held <held id> created   another company of the same name
 *   npm run review:companies -- held <held id> refused   neither
 *   npm run review:companies -- domains                  stored domains today's rule refuses
 *
 * Whoever can run this has the database's address and password: that is the permission.
 */

const USAGE = `Usage:
  npm run review:companies
  npm run review:companies -- approve <company id> <name as listed> [website as listed]
  npm run review:companies -- lift <company id>
  npm run review:companies -- hold <company id> ${HOLD_REASONS.join('|')}
  npm run review:companies -- held <held id> ${HELD_DECISIONS.join('|')}
  npm run review:companies -- domains`;

const say = (line = '') => process.stdout.write(`${line}\n`);
/** Names are typed by strangers: no control characters may reach the terminal. */
const safe = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, '?');
const day = (date: Date) => date.toISOString().slice(0, 10);

function idFrom(text: string | undefined): number | null {
  return text && /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
}

async function list(): Promise<void> {
  const { companies, held } = await listCompaniesToReview();
  say(`Companies waiting for review: ${companies.length}`);
  for (const item of companies) {
    say(
      `  ${item.id}  ${safe(item.name)}  domain ${item.emailDomain ?? 'none'}  website ${item.websiteDomain ?? 'none'}${item.isSecondReview ? `  SECOND REVIEW, was ${safe(item.wasName ?? '')}, website ${item.wasWebsite ?? 'none'}` : ''}  added ${day(item.createdAt)}  checked people ${item.verifiedPeople}  open roles ${item.openRoles}`,
    );
  }
  say(`Names held because they are already on Rolish: ${held.length}`);
  for (const item of held) {
    say(
      `  ${item.id}  ${safe(item.name)}  domain ${item.emailDomain}  asked ${day(item.createdAt)}  same name as company ${item.matchedCompanyId} ${safe(item.matchedCompanyName)} (${item.matchedCompanyDomain ?? 'no domain'})`,
    );
  }
  const onHold = await listCompaniesOnHold();
  say(`Companies on hold: ${onHold.length}`);
  for (const item of onHold) {
    say(
      `  ${item.id}  ${safe(item.name)}  ${item.reason}  since ${item.heldAt ? day(item.heldAt) : ''}  by ${safe(item.by ?? '')}`,
    );
  }
}

async function run(args: string[]): Promise<boolean> {
  const [command, first, second, third] = args;
  if (!command) {
    await list();
    return true;
  }
  if (command === 'domains') {
    const doubtful = await listDoubtfulDomains();
    say(`Stored company domains to look at: ${doubtful.length}. Nothing was changed.`);
    for (const item of doubtful) {
      say(`  ${item.companyId}  ${safe(item.name)}  ${item.domain}: ${item.problem}`);
    }
    return true;
  }
  const id = idFrom(first);
  if (id && command === 'approve' && second) {
    const seen = { name: second, website: third ?? null };
    const isChanged = await markCompanyReviewed(id, true, { seen });
    say(`Company ${id} ${isChanged ? 'now' : 'already'} counts as reviewed.`);
    return true;
  }
  if (id && command === 'hold' && second) {
    await holdCompany(id, { reason: second, by: 'command line' });
    say(`Company ${id} is on hold.`);
    return true;
  }
  if (id && command === 'lift') {
    await liftCompanyHold(id, { by: 'command line' });
    const isReviewed = (await getCompanyStanding(id))?.isReviewed === true;
    say(`The hold on company ${id} is lifted.${isReviewed ? '' : ' It still waits for review.'}`);
    return true;
  }
  if (id && command === 'held' && (HELD_DECISIONS as readonly string[]).includes(second ?? '')) {
    const { companyId } = await resolveHeldCompany(id, second as HeldDecision);
    say(`Held company ${id}: ${second}. Company ${companyId}.`);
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
