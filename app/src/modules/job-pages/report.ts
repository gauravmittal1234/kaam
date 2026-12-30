import { desc, eq } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { countBy, factsOf, type Count } from './facts';
import { isoDay } from './html';
import { kindOfSlug } from './kinds';
import { hiringReports } from './schema';
import type { Snapshot } from './snapshot';

/**
 * The monthly report: what the open jobs add up to on the day it is counted, kept as it was. A
 * number somebody quoted stays on its page, whatever is open later.
 */

export interface ReportFacts {
  readFrom: number;
  readTo: number;
  jobs: number;
  /** Of these, opened in the 30 days before. */
  openedIn30Days: number;
  companies: Count[];
  kinds: (Count & { slug: string; openedIn30Days: number; skills: string[] })[];
  /** Jobs that are in none of the kinds. */
  otherKinds: number;
  cities: Count[];
  years: { bands: Count[]; said: number; median: number | null };
  skills: { top: Count[]; named: number };
  payStated: number;
  remote: number;
  openFor: number | null;
}
export interface HiringReport {
  /** "2026-12". */
  month: string;
  countedAt: Date;
  facts: ReportFacts;
}

/** Fewer, and "India's product companies" would be a big word for it. */
export const LEAST_REPORT = { jobs: 300, companies: 20 };

export function reportFactsOf(snapshot: Snapshot, now: Date): ReportFacts | null {
  const { open } = snapshot;
  const at = now.getTime();
  const all = factsOf(open, [], at);
  // Before the postings are read, "no posting names a skill" would only mean that nobody looked.
  const read = open.filter((job) => job.skills.length > 0 || job.yearsMin !== null).length;
  if (all.jobs < LEAST_REPORT.jobs || all.companies.length < LEAST_REPORT.companies) return null;
  if (read * 2 < all.jobs || snapshot.readFrom === null || snapshot.readTo === null) return null;
  const isNew = (openedAt: number) => at - openedAt < 30 * 86_400_000;
  return {
    readFrom: snapshot.readFrom,
    readTo: snapshot.readTo,
    jobs: all.jobs,
    openedIn30Days: open.filter((job) => isNew(job.openedAt)).length,
    companies: all.companies.map(({ name, count }) => ({ name, count })),
    kinds: all.kinds.map(({ name: slug, count }) => {
      const own = open.filter((job) => job.kind === slug);
      return {
        slug,
        name: kindOfSlug(slug)!.name,
        count,
        openedIn30Days: own.filter((job) => isNew(job.openedAt)).length,
        skills: countBy(own.flatMap((job) => job.skills))
          // One company's standing line about itself is not what the work asks for.
          .filter((skill) => skill.count >= Math.max(3, count * 0.2))
          .slice(0, 3)
          .map((skill) => skill.name),
      };
    }),
    otherKinds: open.filter((job) => job.kind === null).length,
    cities: all.cities,
    years: all.years,
    skills: { top: all.skills.top.slice(0, 20), named: all.skills.named },
    payStated: all.payStated,
    remote: all.remote,
    openFor: all.openFor,
  };
}

/** Counts this month's report when there is none. Never touches one that is there. */
export async function makeReport(snapshot: Snapshot, now: Date): Promise<boolean> {
  const month = `${isoDay(now.getTime()).slice(0, 7)}-01`;
  const facts = reportFactsOf(snapshot, now);
  if (!facts) return false;
  const made = await getDb()
    .insert(hiringReports)
    .values({ month, countedAt: now, facts })
    .onConflictDoNothing()
    .returning({ month: hiringReports.month });
  return made.length > 0;
}

export async function listReports(): Promise<{ month: string; countedAt: Date }[]> {
  const rows = await getDb()
    .select({ month: hiringReports.month, countedAt: hiringReports.countedAt })
    .from(hiringReports)
    .orderBy(desc(hiringReports.month));
  return rows.map((row) => ({ ...row, month: row.month.slice(0, 7) }));
}

export async function getReport(month: string): Promise<HiringReport | null> {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [row] = await getDb()
    .select()
    .from(hiringReports)
    .where(eq(hiringReports.month, `${month}-01`));
  return row ? { month, countedAt: row.countedAt, facts: row.facts } : null;
}

/** All of its numbers as a table, for whoever wants to check them or draw their own. */
export function reportCsv({ month, countedAt, facts }: HiringReport): string {
  const day = isoDay(countedAt.getTime());
  const rows: [string, string, number][] = [
    ['All', 'Open jobs', facts.jobs],
    ['All', 'Opened in the last 30 days', facts.openedIn30Days],
    ['All', 'Postings that state pay', facts.payStated],
    ['All', 'Can be done remotely from India', facts.remote],
    ['All', 'Postings that give years of experience', facts.years.said],
    ['All', 'Postings that name a skill', facts.skills.named],
    ...facts.kinds.map((row): [string, string, number] => ['Kind of work', row.name, row.count]),
    ['Kind of work', 'Other work', facts.otherKinds],
    ...facts.cities.map((row): [string, string, number] => ['City', row.name, row.count]),
    ...facts.years.bands.map((row): [string, string, number] => [
      'Experience',
      row.name,
      row.count,
    ]),
    ...facts.skills.top.map((row): [string, string, number] => ['Skill', row.name, row.count]),
    ...facts.companies.map((row): [string, string, number] => ['Company', row.name, row.count]),
  ];
  // A cell a spreadsheet would run as a formula is only text.
  const cell = (words: string) =>
    `"${(/^[=+\-@\t]/.test(words) ? `'${words}` : words).replace(/"/g, '""')}"`;
  return [
    'Month,Counted on,Table,Name,Jobs',
    ...rows.map(([table, name, jobs]) => [month, day, cell(table), cell(name), jobs].join(',')),
    '',
  ].join('\r\n');
}
