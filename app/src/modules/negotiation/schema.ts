import { boolean, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Drizzle definition for counters. The SQL in `drizzle/` is the source of truth. */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const offerCounters = pgTable('offer_counters', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  offerId: integer('offer_id').notNull(),
  userId: integer('user_id').notNull(),
  body: varchar('body', { length: 4000 }).notNull().default(''),
  isAiDraft: boolean('is_ai_draft').notNull(),
  sentAt: ts('sent_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
