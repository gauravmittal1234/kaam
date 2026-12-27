import { integer, pgTable, smallint, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { RoleType } from './rates';

/** Drizzle definition for the funnel's settings. The SQL in `drizzle/` is the source of truth. */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const funnelGoals = pgTable('funnel_goals', {
  userId: integer('user_id').primaryKey(),
  /** Null: not chosen, so it is guessed from the titles they want. */
  roleType: varchar('role_type', { length: 20 }).$type<RoleType>(),
  weeklyGoal: smallint('weekly_goal'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
