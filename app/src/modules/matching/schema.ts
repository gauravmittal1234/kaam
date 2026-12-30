import {
  boolean,
  char,
  integer,
  jsonb,
  pgTable,
  smallint,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

/** Drizzle definitions for matches. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const MATCH_STATES = ['new', 'saved', 'dismissed'] as const;
export type MatchState = (typeof MATCH_STATES)[number];

export const roleMatches = pgTable('role_matches', {
  id: id(),
  userId: integer('user_id').notNull(),
  roleId: integer('role_id').notNull(),
  score: smallint('score').notNull(),
  rankScore: smallint('rank_score').notNull(),
  isOutsidePreferences: boolean('is_outside_preferences').notNull(),
  /** Worked out without the private minimum pay. Null until the first recompute since they were added. */
  scoreWithoutPay: smallint('score_for_assistants'),
  isOutsideWithoutPay: boolean('is_outside_for_assistants'),
  state: varchar('state', { length: 12 }).$type<MatchState>().notNull().default('new'),
  stateChangedAt: ts('state_changed_at'),
  /** Always read through `matchReasonsSchema`. */
  reasons: jsonb('reasons').$type<unknown>().notNull(),
  aiNote: varchar('ai_note', { length: 600 }),
  aiAdjustment: smallint('ai_adjustment').notNull().default(0),
  aiKey: char('ai_key', { length: 64 }),
  /** When this match last changed. A recompute that finds it unchanged leaves the row alone. */
  computedAt: ts('computed_at').notNull(),
  /** False once the candidate's latest recompute no longer considered this role. */
  isCurrent: boolean('is_current').notNull().default(true),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const candidateMatchSummaries = pgTable('candidate_match_summaries', {
  id: id(),
  userId: integer('user_id').notNull(),
  computedAt: ts('computed_at').notNull(),
  consideredCount: integer('considered_count').notNull(),
  /** See `LastScoring`. Null: every job is scored next time. */
  scoredBy: char('scored_by', { length: 64 }),
  scoredAt: ts('scored_at'),
  allScoredAt: ts('all_scored_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
