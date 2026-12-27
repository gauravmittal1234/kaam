import { closeDb, getPool } from '@/lib/db';
import { checkStartup } from '@/lib/startup';

/**
 * Would the app start with these settings, and can it reach its database? The server runs this
 * on new settings before it uses them (see deploy/server/bin/rolish). Changes nothing.
 */
async function main(): Promise<void> {
  checkStartup();
  try {
    await getPool().query('SELECT 1');
    process.stdout.write('Settings are good, and the database answers.\n');
  } catch (error) {
    // The code only: a message can name the host and the user.
    const code = (error as { code?: unknown }).code;
    process.stderr.write(`The database did not answer (${String(code ?? 'no code')}).\n`);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
