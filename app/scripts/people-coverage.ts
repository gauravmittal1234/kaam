import { getPool } from '@/lib/db';
import { getCompany, type CompanyRecord } from '@/modules/companies';
import {
  findPeopleForRole,
  RECIPIENT_LABELS,
  tierForSizeBand,
  typesToFind,
  type FoundType,
  type SizeTier,
} from '@/modules/pitch';
import { lookupsFor, readRole } from '@/modules/pitch/finder-rules';
import { getRole, type RoleDetail } from '@/modules/roles';

/** The work behind `npm run people:test`: how often the finder names the right people. */

export interface RoleToTry {
  role: RoleDetail;
  company: CompanyRecord;
  tier: SizeTier | null;
}

export function readArguments(args: string[]): { limit: number; mayAsk: boolean } {
  const usage = 'Usage: npm run people:test -- --limit 50 --yes (--limit is 1 to 200)';
  let limit = 50;
  let mayAsk = false;
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--yes') mayAsk = true;
    else if (args[index] === '--limit' && /^\d{1,3}$/.test(args[index + 1] ?? '')) {
      limit = Number(args[(index += 1)]);
    } else throw new Error(usage);
  }
  if (limit < 1 || limit > 200) throw new Error(usage);
  return { limit, mayAsk };
}

/** The newest open role in India at each of this many companies, and what trying them could cost. */
export async function planCoverage(
  limit: number,
  { isReal = false } = {},
): Promise<{ roles: RoleToTry[]; mostCredits: number }> {
  const { rows } = await getPool().query<{ id: number }>(
    `SELECT id FROM (
       SELECT DISTINCT ON (r.company_id) r.id, r.last_seen_at
       FROM roles r
       JOIN companies c ON c.id = r.company_id
       WHERE r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL
         AND r.india_fit IN ('india', 'remote_india')
         AND c.deleted_at IS NULL AND c.held_at IS NULL AND c.website_domain IS NOT NULL
         -- The real finder knows nothing about the made-up companies.
         AND NOT ($2 AND c.website_domain LIKE '%.example')
       ORDER BY r.company_id, r.posted_at DESC NULLS LAST, r.id DESC
     ) newest
     ORDER BY last_seen_at DESC, id
     LIMIT $1`,
    [limit, isReal],
  );
  const roles: RoleToTry[] = [];
  let mostCredits = 0;
  for (const { id } of rows) {
    const role = await getRole(id);
    const company = role ? await getCompany(role.companyId) : null;
    if (!role || !company) continue;
    const tier = tierForSizeBand(company.facts.sizeBand.value);
    roles.push({ role, company, tier });
    const reading = readRole(role);
    mostCredits += new Set(typesToFind(tier).flatMap((type) => lookupsFor(type, reading))).size;
  }
  return { roles, mostCredits };
}

interface Outcome {
  position: string;
  isVerified: boolean;
}

export interface Coverage {
  rows: {
    company: string;
    role: string;
    /** Null: looked for and not found. Missing: not looked for at a company this size. */
    found: Partial<Record<FoundType, Outcome | null>>;
  }[];
  isLimitReached: boolean;
  /** Companies the finder could not answer for. They are not counted as "not found". */
  unanswered: number;
}

export async function measureCoverage(roles: RoleToTry[]): Promise<Coverage> {
  const coverage: Coverage = { rows: [], isLimitReached: false, unanswered: 0 };
  for (const { role, company, tier } of roles) {
    const { status, choices } = await findPeopleForRole({ role, company, tier });
    if (status === 'limit_reached') {
      coverage.isLimitReached = true;
      break;
    }
    if (status !== 'ok') {
      coverage.unanswered += 1;
      continue;
    }
    const found: Coverage['rows'][number]['found'] = {};
    for (const type of typesToFind(tier)) {
      const best = choices[type]?.[0]?.person;
      found[type] = best ? { position: best.position, isVerified: best.isVerified } : null;
    }
    coverage.rows.push({ company: company.name, role: role.title, found });
  }
  return coverage;
}

const TYPES: FoundType[] = ['hiring_manager', 'recruiter', 'founder'];
const cell = (text: string, width: number) =>
  (text.length > width ? `${text.slice(0, width - 1)}…` : text).padEnd(width);

/** Titles only: no names and no addresses. */
export function coverageText({ rows, isLimitReached, unanswered }: Coverage): string {
  const line = (values: string[]) =>
    values
      .map((value) => cell(value, 30))
      .join(' ')
      .trimEnd();
  const lines = [line(['Company', 'Role', ...TYPES.map((type) => RECIPIENT_LABELS[type])])];
  for (const { company, role, found } of rows) {
    const cells = TYPES.map((type) =>
      found[type] === undefined ? 'not looked for' : (found[type]?.position ?? 'NOT FOUND'),
    );
    lines.push(line([company, role, ...cells]));
  }
  lines.push('');
  for (const type of TYPES) {
    const asked = rows.filter((row) => row.found[type] !== undefined);
    const hits = asked.flatMap((row) => row.found[type] ?? []);
    lines.push(
      `${RECIPIENT_LABELS[type]}: found ${hits.length} of ${asked.length} (${hits.filter((hit) => hit.isVerified).length} verified)`,
    );
  }
  if (unanswered > 0) lines.push(`No answer from the finder for ${unanswered} companies.`);
  if (isLimitReached) lines.push('Stopped early: this month’s credits are used up.');
  return lines.join('\n');
}
