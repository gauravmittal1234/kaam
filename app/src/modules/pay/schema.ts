import { integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { PayPeriod } from './types';

/** Drizzle definition for pay notes. The SQL in `drizzle/` is the source of truth. */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const candidatePayNotes = pgTable('candidate_pay_notes', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  userId: integer('user_id').notNull(),
  roleId: integer('role_id').notNull(),
  amountMin: integer('amount_min').notNull(),
  amountMax: integer('amount_max').notNull(),
  payPeriod: varchar('pay_period', { length: 10 }).$type<PayPeriod>().notNull(),
  source: varchar('source', { length: 200 }).notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});
