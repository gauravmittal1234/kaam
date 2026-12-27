import { getConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { creditsLeft } from '@/modules/finder-credits';
import { coverageText, measureCoverage, planCoverage, readArguments } from './people-coverage';

/**
 * `npm run people:test -- --limit 50 --yes`: how often the email finder names a hiring manager,
 * a recruiter or a founder for real open roles in India. Without --yes it only says what it
 * would cost. What it finds is stored and shared like any other search, so running it again
 * within 60 days costs almost nothing. Prints titles, never names or addresses.
 */
async function main(): Promise<void> {
  const say = (text: string) => process.stdout.write(`${text}\n`);
  try {
    const { limit, mayAsk } = readArguments(process.argv.slice(2));
    const { adapters, emailFinderCreditsPerMonth } = getConfig();
    if (adapters.emailFinder === 'off') throw new Error('EMAIL_FINDER_ADAPTER is off.');
    const { roles, mostCredits } = await planCoverage(limit, {
      isReal: adapters.emailFinder !== 'fake',
    });
    const left = await creditsLeft(emailFinderCreditsPerMonth);
    say(`Finder: ${adapters.emailFinder}. Companies: ${roles.length}.`);
    say(`It uses at most ${mostCredits} credits. Left this month: ${left}.`);
    if (!mayAsk) {
      say('Nothing was asked. Add --yes to go on and spend the credits.');
      return;
    }
    say(`\n${coverageText(await measureCoverage(roles))}`);
    say(`\nCredits left this month: ${await creditsLeft(emailFinderCreditsPerMonth)}.`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'It did not work.'}\n`);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
