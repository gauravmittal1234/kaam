import { and, desc, eq, gte, like, sql } from 'drizzle-orm';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { aiSpend } from '@/lib/db/schema';
import { sqlPool } from '@/lib/db/tx';
import { indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { LlmError } from '@/ports/llm';
import { costMicros, type AiUse } from './prices';

export { UNITS_PER_SOUND_SECOND, type AiUse } from './prices';

/** What the adapters need: ask before a paid call, and say afterwards what it used. */
export interface SpendMeter {
  /** Rejects with LlmError "over_budget" once today's limit for this kind of work is reached. */
  allow(task: string): Promise<void>;
  record(use: AiUse): Promise<void>;
}

const MICROS = 1_000_000;
/** Interview preparation costs the most, so it may not use up what CVs and pitches need. */
const PREP_SHARE = 0.6;
const isPrep = (task: string) => task.startsWith('prep.');

async function spentOn(day: string, prepOnly = false): Promise<number> {
  const [row] = await getDb()
    .select({ micros: sql<string>`coalesce(sum(${aiSpend.costMicros}), 0)` })
    .from(aiSpend)
    .where(and(eq(aiSpend.day, day), prepOnly ? like(aiSpend.task, 'prep.%') : undefined));
  return Number(row?.micros ?? 0) / MICROS;
}

/**
 * Everybody's paid AI use together, against one limit a day (in India). Calls already under
 * way when the limit is reached still finish, so a day can end slightly above it.
 */
export class DailyBudget implements SpendMeter {
  constructor(
    private readonly dollarsPerDay: number,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async allow(task: string): Promise<void> {
    if (await this.hasRoom(task)) return;
    getLogger().warn('ai.over_budget', { task, dollarsPerDay: this.dollarsPerDay });
    throw new LlmError('over_budget', 'The AI limit for today has been reached.');
  }

  async hasRoom(task: string): Promise<boolean> {
    const day = indiaDate(this.clock());
    if ((await spentOn(day)) >= this.dollarsPerDay) return false;
    return !isPrep(task) || (await spentOn(day, true)) < this.dollarsPerDay * PREP_SHARE;
  }

  /** Never fails the call it describes: that answer is already paid for. */
  async record(use: AiUse): Promise<void> {
    const values = {
      day: indiaDate(this.clock()),
      task: use.task.slice(0, 60),
      model: use.model.slice(0, 100),
      calls: 1,
      inputUnits: use.inputUnits,
      outputUnits: use.outputUnits,
      searches: use.searches ?? 0,
      costMicros: costMicros(use),
    };
    try {
      await getDb()
        .insert(aiSpend)
        .values(values)
        .onConflictDoUpdate({
          target: [aiSpend.day, aiSpend.task, aiSpend.model],
          set: {
            calls: sql`${aiSpend.calls} + 1`,
            inputUnits: sql`${aiSpend.inputUnits} + ${values.inputUnits}`,
            outputUnits: sql`${aiSpend.outputUnits} + ${values.outputUnits}`,
            searches: sql`${aiSpend.searches} + ${values.searches}`,
            costMicros: sql`${aiSpend.costMicros} + ${values.costMicros}`,
            updatedAt: new Date(),
          },
        });
    } catch (error) {
      getLogger().error('ai.spend_not_recorded', { task: use.task, err: error });
    }
  }
}

/** Asked before a request is counted against anybody, so that a spent day costs them nothing. */
export async function hasAiBudgetFor(task: string): Promise<boolean> {
  const { adapters, aiDollarsPerDay } = getConfig();
  return adapters.llm !== 'claude' || new DailyBudget(aiDollarsPerDay).hasRoom(task);
}

/**
 * For a paid call that no metered adapter made: writing down spoken answers with Gemini, whose
 * use is worked out from the length of the sound. It counts towards the same daily limit.
 */
export async function recordAiUse(use: AiUse): Promise<void> {
  const { adapters, aiDollarsPerDay } = getConfig();
  if (adapters.llm === 'claude') await new DailyBudget(aiDollarsPerDay).record(use);
}

export interface SpendSummary {
  today: number;
  month: number;
  /** This month, the dearest first. */
  tasks: { task: string; calls: number; dollars: number }[];
}

/** For the staff desk, in US dollars. */
export async function summariseSpend(now = new Date()): Promise<SpendSummary> {
  const day = indiaDate(now);
  const cost = sql<string>`sum(${aiSpend.costMicros})`;
  const [today, rows] = await Promise.all([
    spentOn(day),
    getDb()
      .select({ task: aiSpend.task, calls: sql<string>`sum(${aiSpend.calls})`, micros: cost })
      .from(aiSpend)
      .where(gte(aiSpend.day, `${day.slice(0, 7)}-01`))
      .groupBy(aiSpend.task)
      .orderBy(desc(cost)),
  ]);
  const tasks = rows.map((row) => ({
    task: row.task,
    calls: Number(row.calls),
    dollars: Number(row.micros) / MICROS,
  }));
  return { today, month: tasks.reduce((sum, row) => sum + row.dollars, 0), tasks };
}

/** For the staff desk: what paid AI cost on each day up to today in India, oldest first. */
export async function listDailySpend(
  now: Date,
  days = 14,
): Promise<{ day: string; dollars: number }[]> {
  const { rows } = await sqlPool().query<{ day: string; dollars: number }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       coalesce(sum(s.cost_micros), 0)::float8 / 1000000 AS dollars
     FROM generate_series($1::date - ($2::int - 1), $1::date, interval '1 day') AS d (day)
     LEFT JOIN ai_spend s ON s.day = d.day::date
     GROUP BY d.day ORDER BY d.day`,
    [indiaDate(now), days],
  );
  return rows;
}
