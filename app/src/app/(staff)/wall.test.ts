import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The staff desk is apart from everything else: each page, action and route in it checks for
 * staff by itself, nothing outside it uses what only staff may, and nothing on the web can
 * make someone staff.
 */

const SRC = path.resolve(process.cwd(), 'src');
const DESK = path.join(SRC, 'app/(staff)');
function files(target: string): string[] {
  if (statSync(target).isDirectory()) {
    return readdirSync(target).flatMap((name) => files(path.join(target, name)));
  }
  return /\.tsx?$/.test(target) && !/\.test\.tsx?$/.test(target) ? [target] : [];
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');
const text = (file: string) => readFileSync(file, 'utf8');

describe('the staff desk', () => {
  it('checks for staff first in every page, layout and route', () => {
    const entries = files(DESK).filter((file) => /(page|layout|route)\.tsx?$/.test(file));
    expect(entries.length).toBeGreaterThan(6);
    for (const file of entries) {
      const body = /export (default )?async function \w+\([^]*?\) *(: [^{]+)?\{\n([^]*)/.exec(
        text(file),
      )?.[3];
      expect(body?.trimStart(), relative(file)).toMatch(
        /^(const staff = )?await requireStaff\(\);/,
      );
    }
  });

  it('has no loading state, so that a refusal is a real 404', () => {
    const special = files(DESK).filter((file) => /(loading|not-found|error)\.tsx$/.test(file));
    expect(special.map(relative)).toEqual([]);
  });

  it('is the only screen or action that uses the company review functions', () => {
    const calls =
      /\b(listCompaniesToReview|markCompanyReviewed|resolveHeldCompany|listDoubtfulDomains|holdCompany|liftCompanyHold|listCompaniesOnHold|findCompaniesByName|listCompanyPeople|listRolesForStaff|listPassesForStaff|answerRefund|refundChoices|listStoppedBoards|tryBoardAgain|removeCompanyPerson|letPersonBack)\b/;
    const users = files(path.join(SRC, 'app')).filter((file) => calls.test(text(file)));
    expect(users.length).toBeGreaterThan(0);
    expect(users.map(relative).filter((name) => !name.startsWith('app/(staff)/'))).toEqual([]);
  });

  it('cannot give anyone staff access: only the command line can', () => {
    const calls = /\b(addStaff|removeStaff)\(|staff_members/;
    const named = files(SRC)
      .filter((file) => calls.test(text(file)))
      .map(relative);
    expect(named.sort()).toEqual([
      'lib/auth/staff.ts',
      'modules/staff/queries.ts',
      'test/tables.ts',
    ]);
  });

  it('reads nothing a decision does not need', () => {
    const PRIVATE =
      /@\/modules\/(profile|matching|outreach|pitch|network|roles)|minimum_?pay|resume/i;
    expect(
      files(DESK)
        .filter((file) => PRIVATE.test(text(file)))
        .map(relative),
    ).toEqual([]);
  });
});
