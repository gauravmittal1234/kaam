import { addStaff, listStaff, removeStaff } from '@/lib/auth/staff';
import { closeDb } from '@/lib/db';

/**
 * `npm run staff`: who may open the staff desk (/staff). This is the only way to give or take
 * that access. Whoever can run it has the database's address and password: that is the
 * permission.
 *
 *   npm run staff -- list
 *   npm run staff -- add <email> <name>
 *   npm run staff -- remove <email>
 *
 * They then sign in at /sign-in with that address, like everyone else.
 */

const USAGE = `Usage:
  npm run staff -- list
  npm run staff -- add <email> <name>
  npm run staff -- remove <email>`;

const say = (line: string) => process.stdout.write(`${line}\n`);

async function run([command, email, ...name]: string[]): Promise<boolean> {
  if (command === 'list') {
    const people = await listStaff();
    say(`Staff: ${people.length}`);
    for (const person of people) say(`  ${person.id}  ${person.name}  ${person.email}`);
    return true;
  }
  if (command === 'add' && email) {
    // Without a name, the part before the @ stands in for one.
    const member = await addStaff(email, name.join(' ') || (email.split('@')[0] ?? ''));
    say(`${member.name} is staff (${member.id}). They sign in at /sign-in with that address.`);
    return true;
  }
  if (command === 'remove' && email && name.length === 0) {
    await removeStaff(email);
    say('Removed. Their next request to the staff desk is refused.');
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
    process.stderr.write(`${error instanceof Error ? error.message : 'It failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
