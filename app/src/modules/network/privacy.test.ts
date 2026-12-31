import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { deleteAllConnections, importConnections, listConnections } from './index';

/**
 * Connections are other people's personal data. They are for the candidate who uploaded
 * them and nobody else: not hiring users, not other candidates, not group members, not
 * the public pitch page, not logs. These checks fail when code that serves any of those
 * starts to reach for them.
 */

const SRC = path.resolve(process.cwd(), 'src');

function sourceFiles(root: string): string[] {
  const files: string[] = [];
  const walk = (target: string) => {
    let stat;
    try {
      stat = statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) for (const name of readdirSync(target)) walk(path.join(target, name));
    else if (/\.(ts|tsx)$/.test(target) && !/\.test\.tsx?$/.test(target)) files.push(target);
  };
  walk(root);
  return files;
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');

/** The only places outside the module that may use it: the candidate's own screens and actions. */
const MAY_IMPORT = [
  'app/(candidate)/network/',
  'app/(candidate)/matches/RoleDetail.tsx',
  'app/(candidate)/matches/WordIn.tsx',
  // The pages of companies: who the candidate knows at each, and how many.
  'app/(candidate)/companies/',
  // Who a pitch can go to, before it is written: only how many people they know there.
  'app/(candidate)/pitches/new/page.tsx',
  'app/(candidate-records)/pitches/[pitchId]/page.tsx',
  // An application that went to a shared inbox: who they know there, to write to next.
  'app/(candidate-records)/tracker/[pitchId]/page.tsx',
  // What Rolish holds about you: a count of the caller's own connections, on their own account.
  'app/(candidate)/account/holds.ts',
  'app/actions/network.ts',
  'app/api/network/',
  // The side panel beside LinkedIn: the candidate's own browser, connected by the candidate.
  'modules/panel/network.ts',
  // A job from an email beside the same one on Rolish: only whether two company names are one.
  'modules/apply/finds.ts',
];

/** The worker loads one file of the module, which erases a deleted account's rows and hands out nothing. */
const ERASE_IMPORT = "import '@/modules/network/account';\n";
const source = (file: string) => {
  const text = readFileSync(file, 'utf8');
  return relative(file) === 'worker/handlers.ts' ? text.replace(ERASE_IMPORT, '') : text;
};

describe('who can reach the network module', () => {
  const outside = sourceFiles(SRC).filter((file) => !relative(file).startsWith('modules/network/'));

  it('is imported only by the candidate’s own screens and actions', () => {
    const importers = outside
      .filter((file) => /@\/modules\/network|modules\/network\//.test(source(file)))
      .map(relative);
    expect(importers.length).toBeGreaterThanOrEqual(4);
    const strangers = importers.filter(
      (name) => !MAY_IMPORT.some((allowed) => name.startsWith(allowed)),
    );
    expect(strangers).toEqual([]);
  });

  it('is never imported by hiring-side, group, public or worker code', () => {
    const walls = [
      'modules/hiring/',
      'modules/groups/',
      'modules/outreach/',
      'app/(hiring)/',
      'app/(hiring-records)/',
      'app/(public)/',
      'app/api/hiring/',
      'app/actions/hiring.ts',
      'app/actions/groups.ts',
      'worker/',
    ];
    const behindWalls = outside.filter((file) =>
      walls.some((wall) => relative(file).startsWith(wall)),
    );
    expect(behindWalls.length).toBeGreaterThan(20);
    const offenders = behindWalls
      .filter((file) =>
        /modules\/network|listConnections|ConnectionView|KnownPeople/.test(source(file)),
      )
      .map(relative);
    expect(offenders).toEqual([]);
  });

  it('gives the worker nothing but the erasing', () => {
    const text = readFileSync(path.join(SRC, 'modules/network/account.ts'), 'utf8');
    expect(text).not.toMatch(/\bexport\b|\bload|\blist|SELECT/);
  });

  it('keeps the connections tables to its own queries file', () => {
    const sql =
      /\b(FROM|INTO|UPDATE|JOIN|TABLE)\s+(connections|connection_imports|connection_sort_runs|connection_usage)\b/;
    const offenders = outside
      .filter((file) => !/^test\//.test(relative(file)))
      .filter((file) => {
        const text = readFileSync(file, 'utf8');
        return sql.test(text) || /pgTable\(\s*'connection/.test(text);
      })
      .map(relative);
    expect(offenders).toEqual([]);
    const inside = sourceFiles(path.join(SRC, 'modules/network')).filter((file) =>
      sql.test(readFileSync(file, 'utf8')),
    );
    expect(inside.map(relative)).toEqual(['modules/network/queries.ts']);
  });

  it('every statement on the connections table is tied to one user', () => {
    const text = readFileSync(path.join(SRC, 'modules/network/queries.ts'), 'utf8');
    // One piece per database call; each piece that touches the table must name the user.
    const statements = text
      .split(/\.query(?:<[^(]*>)?\(/)
      .slice(1)
      .filter((piece) => /\b(FROM|INTO|UPDATE)\s+connections\b/.test(piece));
    expect(statements.length).toBeGreaterThanOrEqual(12);
    for (const statement of statements) {
      expect(statement, statement).toMatch(/user_id = \$1|\(user_id,|\$\{condition\}/);
    }
  });
});

describe('nothing about a connection is written to the logs', () => {
  beforeEach(async () => {
    await resetDatabase();
    useTestPorts();
  });
  afterEach(() => {
    resetPorts();
    vi.restoreAllMocks();
  });
  afterAll(() => closeDb());

  it('logs counts only', async () => {
    const written: string[] = [];
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      });
    }
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        written.push(args.map(String).join(' '));
      });
    }
    const asha = await createTestUser('asha');
    const bytes = new Uint8Array(
      readFileSync(path.resolve(process.cwd(), 'src/test/fixtures/connections-old-format.csv')),
    );
    await importConnections(asha, bytes);
    await listConnections(asha, { q: 'Farah' });
    await deleteAllConnections(asha);
    vi.restoreAllMocks();
    const all = written.join('\n');
    expect(all).not.toMatch(
      /Farah|Qureshi|Malhotra|Tidewater|Harbourline|linkedin\.com|Recruiter/i,
    );
  });
});
